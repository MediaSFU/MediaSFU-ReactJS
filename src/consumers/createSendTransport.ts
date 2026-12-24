import { deviceOf, isDemo, waitForDevice, wasSent } from './sendOutcome';
import { Device, Transport, DtlsParameters } from "mediasoup-client/lib/types";
import { alertThrough, attachTransportRecovery, clearFailedSendState } from './transportRecovery';
import { attachRelayFallback, showNetworkBlocked, transportOptionsWithRelay } from './relayFallback';
import { isOpen, pendingSendTransportCreation, trackSendTransportCreation } from './sendTransportGuard';
import { Socket } from "socket.io-client";
import {
  ConnectSendTransportParameters,
  ConnectSendTransportType,
} from "../@types/types";

export interface CreateSendTransportParameters extends ConnectSendTransportParameters {
  islevel: string;
  member: string;
  socket: Socket;
  localSocket?: Socket;
  device: Device | null;
  producerTransport: Transport | null;
  localProducerTransport?: Transport | null;
  transportCreated: boolean;
  localTransportCreated?: boolean;
  updateProducerTransport: (producerTransport: Transport | null) => void;
  updateLocalProducerTransport?: (localTransport: Transport | null) => void;
  updateTransportCreated: (transportCreated: boolean) => void;
  updateLocalTransportCreated?: (localTransportCreated: boolean) => void;

  // mediasfu functions
  connectSendTransport: ConnectSendTransportType;
  getUpdatedAllParams: () => CreateSendTransportParameters;
  [key: string]: any;
}

export interface CreateSendTransportOptions {
  option: "audio" | "video" | "screen" | "all";
  parameters: CreateSendTransportParameters;
}

// Export the type definition for the function
export type CreateSendTransportType = (options: CreateSendTransportOptions) => Promise<void>;

const createLocalSendTransport = async ({
  option,
  parameters,
}: CreateSendTransportOptions): Promise<void> => {
  try {
    let {
      islevel,
      member,
      socket,
      localSocket,
      device,
      localProducerTransport,
      localTransportCreated,
      updateLocalProducerTransport,
      updateLocalTransportCreated,

      connectSendTransport,
    } = parameters;


    if (!localSocket || !localSocket.id || socket.id === localSocket.id) {
      return;
    }

    localSocket.emit(
      "createWebRtcTransport",
      { consumer: false, islevel },
      async ({ params, ...relayOffer }: { params: any; [key: string]: any }) => {
        if (params && params.error) {
          console.error("Error in local createWebRtcTransport:", params.error);
          return;
        }

        // Same teardown race as the remote transport below: this callback can
        // arrive after the room has been left and `device` cleared.
        if (!device) return;

        // Create local send transport
        localProducerTransport = await device.createSendTransport(transportOptionsWithRelay(params, relayOffer, device));
        if (updateLocalProducerTransport) {
          updateLocalProducerTransport(localProducerTransport);
        }

        // Handle local transport events
        localProducerTransport.on(
          "connect",
          async ({ dtlsParameters }: { dtlsParameters: DtlsParameters }, callback: () => void, errback: (error: Error) => void) => {
            try {
              localSocket.emit("transport-connect", { dtlsParameters });
              callback();
            } catch (error) {
              errback(error as Error);
            }
          }
        );

        localProducerTransport.on(
          "produce",
          async (
            parameters: { kind: string; rtpParameters: any; appData: any },
            callback: (response: { id: string }) => void,
            errback: (error: Error) => void
          ) => {
            try {
              localSocket.emit(
                "transport-produce",
                {
                  kind: parameters.kind,
                  rtpParameters: parameters.rtpParameters,
                  appData: parameters.appData,
                  islevel,
                  name: member,
                },
                ({ id }: { id: string }) => callback({ id })
              );
            } catch (error) {
              errback(error as Error);
            }
          }
        );

        const recoveryTransport = localProducerTransport;
        attachTransportRecovery(recoveryTransport, localSocket, () =>
          clearFailedSendState(parameters, recoveryTransport, true), alertThrough(parameters));
        attachRelayFallback(recoveryTransport, localSocket, relayOffer, {
          direction: 'send', onBlocked: () => showNetworkBlocked(parameters, localSocket) });

        // Mark local transport as created
        localTransportCreated = true;
        updateLocalTransportCreated?.(localTransportCreated);

        // connect local transport
        await connectSendTransport({
          targetOption: "local",
          option,
          parameters: { ...parameters, localProducerTransport: localProducerTransport },
        });
      }
    );
  } catch (error) {
    console.error("Error creating local send transport:", error);
  }
};

/**
 * Creates a WebRTC send transport and sets up event handlers for the transport.
 *
 * Supports both primary and local transports with modular handling.
 *
 * @param {CreateSendTransportOptions} options - The options for creating the send transport.
 * @param {string} options.option - The type of transport to create.
 * @param {CreateSendTransportParameters} options.parameters - The parameters required for creating the transport.
 * @param {string} options.parameters.islevel - The level of the transport.
 * @param {string} options.parameters.member - The member name for the transport.
 * @param {Socket} options.parameters.socket - The primary socket instance.
 * @param {Device} options.parameters.device - The device instance.
 * @param {Transport | null} options.parameters.producerTransport - The primary producer transport object.
 * @param {boolean} options.parameters.transportCreated - The state of the primary transport creation.
 * @param {(transport: Transport | null) => void} options.parameters.updateProducerTransport - The function to update the primary transport object.
 * @param {(state: boolean) => void} options.parameters.updateTransportCreated - The function to update the primary transport creation state.
 * @param {Function} options.parameters.connectSendTransport - The function to connect the send transport.
 * @param {Function} options.parameters.getUpdatedAllParams - The function to get updated parameters.
 * @param {Socket} [options.parameters.localSocket] - The local socket instance.
 * @param {Transport | null} [options.parameters.localProducerTransport] - The local producer transport object.
 * @param {boolean} [options.parameters.localTransportCreated] - The state of the local transport creation.
 * @param {(localTransport: Transport | null) => void} [options.parameters.updateLocalProducerTransport] - The function to update the local transport object.
 * @param {(state: boolean) => void} [options.parameters.updateLocalTransportCreated] - The function to update the local transport creation state.
* @returns {Promise<void>} A promise that resolves when the send transport is created and configured.
 *
 * @throws Will throw an error if there is an issue creating the send transport.
 *
 * @example
 * const options = {
 *   option: 'video',
 *   parameters: {
 *     islevel: '1',
 *     member: 'John Doe',
 *     socket: socketInstance,
 *     localSocket: localSocketInstance,
 *     device: deviceInstance,
 *     producerTransport: null,
 *     localProducerTransport: null,
 *     transportCreated: false,
 *     localTransportCreated: false,
 *     updateProducerTransport: (transport) => console.log('Primary transport updated:', transport),
 *     updateLocalProducerTransport: (transport) => console.log('Local transport updated:', transport),
 *     updateTransportCreated: (state) => console.log('Primary transport created:', state),
 *     updateLocalTransportCreated: (state) => console.log('Local transport created:', state),
 *   },
 * };
 *
 * createSendTransport(options)
 *   .then(() => console.log('Send transport created successfully'))
 *   .catch((error) => console.error('Error creating send transport:', error));
 */

const createSendTransportNow = async ({
  option,
  parameters,
}: CreateSendTransportOptions): Promise<boolean> => {
  try {
    // Destructure parameters
    let {
      islevel,
      member,
      socket,
      device,
      producerTransport,
      transportCreated,
      updateProducerTransport,
      updateTransportCreated,
      connectSendTransport,
    } = parameters;

    // Get updated device and socket parameters
    const updatedParams = parameters.getUpdatedAllParams();
    device = updatedParams.device;
    socket = updatedParams.socket;

    try {
      // Handle local transport creation first
      await createLocalSendTransport({option, parameters});
    } catch (error) {
      console.log("Error creating local send transport:", error);
    }

    // Wait for the socket acknowledgement and for the first producer to be
    // attached before resolving. Previously this function returned as soon as
    // `socket.emit()` was called. A second media action could then observe
    // `transportCreated === true` while `producerTransport` was still null and
    // fail while trying to produce (most often when mic and camera were enabled
    // together from a custom UI).
    return await new Promise<boolean>((resolve, reject) => socket.emit(
      "createWebRtcTransport",
      { consumer: false, islevel: islevel },
      async ({ params, ...relayOffer }: { params: any; [key: string]: any }) => {
        try {
          // Check if there is an error in the response
          if (params && params.error) {
            console.error("Error in createWebRtcTransport:", params.error);
            reject(new Error(String(params.error)));
            return;
          }

        // The room can go away while this acknowledgement is in flight.
        //
        // `device` is cleared on teardown, and this callback runs whenever the
        // server answers — so leaving a room at the wrong moment threw
        // "Cannot read properties of null (reading 'createSendTransport')"
        // from inside a socket handler, where nothing can catch it. A closed
        // room has nothing to attach a transport to, so there is nothing to do
        // but stop.
          if (!device) {
            resolve(false);
            return;
          }

          // Create a WebRTC send transport
          // turn-relay-v1: TURN credentials, when the server offers them, come beside params.
          producerTransport = await device.createSendTransport(transportOptionsWithRelay(params, relayOffer, device));
          updateProducerTransport(producerTransport);

          // Handle 'connect' event
          producerTransport.on(
          "connect",
          async ({ dtlsParameters }: { dtlsParameters: DtlsParameters }, callback: () => void, errback: (error: Error) => void) => {
            try {
              socket.emit("transport-connect", { dtlsParameters });
              callback();
            } catch (error) {
              errback(error as Error);
            }
          }
        );

          // Handle 'produce' event
          producerTransport.on(
          "produce",
          async (
            parameters: { kind: string; rtpParameters: any; appData: any },
            callback: (response: { id: string }) => void,
            errback: (error: Error) => void
          ) => {
            try {
              socket.emit(
                "transport-produce",
                {
                  kind: parameters.kind,
                  rtpParameters: parameters.rtpParameters,
                  appData: parameters.appData,
                  islevel: islevel,
                  name: member,
                },
                async ({ id }: { id: string }) => {
                  callback({ id });
                }
              );
            } catch (error) {
              errback(error as Error);
            }
          }
        );

        attachTransportRecovery(producerTransport, socket, () => clearFailedSendState(parameters, producerTransport), alertThrough(parameters));
        attachRelayFallback(producerTransport, socket, relayOffer, {
          direction: 'send', onBlocked: () => showNetworkBlocked(parameters, socket) });
        // Update transport creation state
          transportCreated = true;
          parameters = parameters.getUpdatedAllParams();
          const sent = await wasSent(connectSendTransport({
            targetOption: "remote",
            option,
            parameters: {
              ...parameters,
              producerTransport,
            },
          }));
          updateTransportCreated(transportCreated);
          resolve(sent);
        } catch (error) {
          reject(error);
        }
      }
    ));

  } catch (error) {
    console.log("Error creating send transport:", error);
    return false;
  }
};

const producerFor = (params: any, option: CreateSendTransportOptions["option"]): boolean => {
  if (option === "audio") return isOpen(params.audioProducer);
  if (option === "video") return isOpen(params.videoProducer);
  if (option === "screen") return isOpen(params.screenProducer);
  return isOpen(params.audioProducer) && isOpen(params.videoProducer);
};

/**
 * Creates the send transport for this socket, or reuses the one that exists or is being created.
 *
 * The server keeps a single producer transport per socket, so a second creation while one is in flight (microphone
 * and camera started together, a rejoin during a toggle) would replace the first on the server and silence the
 * client's uplink. Later callers wait for the creation in flight and then produce their own media on that transport.
 */
const send = async ({
  option,
  parameters,
}: CreateSendTransportOptions): Promise<boolean> => {
  try {
    // Turned on before the join is finished: it is sent as soon as the room is ready.
    if (!deviceOf(parameters)) {
      if (isDemo(parameters)) return true;
      if (!(await waitForDevice(parameters, option))) return false;
    }

    const current = parameters.getUpdatedAllParams();
    const socket = current.socket;
    const pending = pendingSendTransportCreation(socket);

    // Checked and claimed synchronously, so two callers in the same tick cannot both create.
    if (!pending && !(current.transportCreated && isOpen(current.producerTransport))) {
      return await trackSendTransportCreation(socket, () => createSendTransportNow({ option, parameters }));
    }

    if (pending) await pending.catch(() => undefined);
    const latest = parameters.getUpdatedAllParams();
    if (!isOpen(latest.producerTransport)) {
      // The creation this caller waited for failed or the transport has closed: start again (still one at a time).
      return await send({ option, parameters });
    }
    if (producerFor(latest, option)) return true; // that media is already being sent

    const connectSendTransport = latest.connectSendTransport ?? parameters.connectSendTransport;
    return await wasSent(connectSendTransport({
      targetOption: "all",
      option,
      parameters: { ...latest, producerTransport: latest.producerTransport },
    }));
  } catch (error) {
    console.log("Error creating send transport:", error);
    return false;
  }
};

/** Resolves with `false` when nothing was sent. The declared type stays as it was, for functions that apps bring themselves. */
export const createSendTransport: CreateSendTransportType = (options) => send(options) as Promise<unknown> as Promise<void>;
