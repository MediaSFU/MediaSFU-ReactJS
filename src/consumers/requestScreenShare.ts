import { Socket } from "socket.io-client";
import { ShowAlert, StartShareScreenType, StartShareScreenParameters } from "../@types/types";

import { isPickerBoundToTap, startShareScreen as ownStartShareScreen } from "./startShareScreen";

/** The connections on which somebody is choosing a picture right now. */
const choosing = new WeakSet<object>();

/** What was true at the tap, and the two questions asked later: is the person still in this room, and may the picture be sent? */
const rememberTap = (parameters: RequestScreenShareParameters) => {
  const { socket, roomName, screenshareSetting, adminRestrictSetting, getUpdatedAllParams } = parameters;

  const hasLeft = () => {
    const now = getUpdatedAllParams();
    return socket.connected === false || now.socket !== socket || now.roomName !== roomName;
  };

  const ask = async (): Promise<string | null> => {
    if (hasLeft()) return "";
    const answer = await new Promise<boolean | null>((resolve) => {
      const done = (value: boolean | null) => {
        clearTimeout(timer);
        socket.off?.("disconnect", none);
        resolve(value);
      };
      const none = () => done(null);
      const timer = setTimeout(none, 15000);
      socket.once?.("disconnect", none);
      socket.emit("requestScreenShare", (reply?: { allowScreenShare?: boolean }) => done(reply?.allowScreenShare === true));
    });

    // What changed while the picker was open: the host's rules, a whiteboard, separate groups.
    const now = getUpdatedAllParams();
    const isHost = now.islevel === "2" || now.youAreCoHost;
    const isForbidden =
      (!isHost && now.screenshareSetting !== screenshareSetting && now.screenshareSetting !== "allow") ||
      (now.adminRestrictSetting && !adminRestrictSetting) ||
      (now.whiteboardStarted && !now.whiteboardEnded) ||
      (now.breakOutRoomStarted && !now.breakOutRoomEnded);
    if (answer === false || isForbidden) return "You are not allowed to share screen";
    return answer ? null : "Could not share screen, check and retry";
  };

  return { ask, hasLeft };
};

export interface RequestScreenShareParameters extends StartShareScreenParameters {
  socket: Socket;
  showAlert?: ShowAlert
  localUIMode: boolean;
  targetResolution?: string;
  targetResolutionHost?: string;
  

  // mediasfu functions
  startShareScreen: StartShareScreenType;
  getUpdatedAllParams : () => RequestScreenShareParameters;
  [key: string]: any;
}

export interface RequestScreenShareOptions {
  parameters: RequestScreenShareParameters;
}

// Export the type definition for the function
export type RequestScreenShareType = (options: RequestScreenShareOptions) => Promise<void>;

/**
 * Requests to start screen sharing.
 *
 * @param {RequestScreenShareOptions} options - The options for requesting screen share.
 * @param {Object} options.parameters - The parameters for the screen share request.
 * @param {Socket} options.parameters.socket - The socket instance to communicate with the server.
 * @param {Function} [options.parameters.showAlert] - Optional function to show alerts to the user.
 * @param {boolean} options.parameters.localUIMode - Indicates if the user is in local UI mode.
 * @param {string} [options.parameters.targetResolution] - The target resolution for screen sharing.
 * @param {string} [options.parameters.targetResolutionHost] - The target resolution for screen sharing for the host.
 * @param {Function} options.parameters.startShareScreen - Function to start screen sharing.
 *
 * @returns {Promise<void>} A promise that resolves when the screen share request is processed.
 *
 * @throws {Error} Throws an error if there is an issue during the screen share request process.
 *
 * @example
 * ```typescript
 * await requestScreenShare({
 *   parameters: {
 *     socket: socketInstance,
 *     localUIMode: false,
 *     targetResolution: 'fhd',
 *     startShareScreen: startShareScreenFunction,
 *     // other parameters...
 *   },
 * });
 * ```
 */

export async function requestScreenShare({ parameters }: RequestScreenShareOptions): Promise<void> {
  try {
    // Destructure parameters
    let {
      socket,
      showAlert,
      localUIMode,
      targetResolution = 'hd',
      targetResolutionHost = 'hd',

      //mediasfu functions
      startShareScreen,
    } = parameters;

    let targetWidth = 1280
    let targetHeight = 720

    if (targetResolution == 'qhd' || targetResolutionHost == 'qhd') {
      targetWidth = 2560
      targetHeight = 1440
    } else if (targetResolution == 'fhd' || targetResolutionHost == 'fhd') {
      targetWidth = 1920
      targetHeight = 1080
    } 

    // Check if the user is in local UI mode
    if (localUIMode === true) {
      await startShareScreen({ parameters });
      return;
    }

    // Where the picker opens only in a tap, it opens now, and the room is asked once a picture is chosen. The SDK's own start
    // waits for that; an app's own start function doesn't know it, so it is called after the yes.
    if (startShareScreen === ownStartShareScreen && isPickerBoundToTap()) {
      if (choosing.has(socket)) return; // the picker of the last tap is still open, or the room hasn't answered yet
      choosing.add(socket);
      const { ask, hasLeft } = rememberTap(parameters);
      const askOnce = async () => {
        const refusal = await ask();
        setTimeout(() => choosing.delete(socket), 15000); // even if sending never comes to an end
        return refusal;
      };
      try {
        await startShareScreen({ parameters: { ...parameters, targetWidth, targetHeight, fromTap: { ask: askOnce, hasLeft } } });
      } finally {
        choosing.delete(socket);
      }
      return;
    }

    socket.emit("requestScreenShare", async ({ allowScreenShare }: { allowScreenShare: boolean; }) => {
      if (!allowScreenShare) {
        // Send an alert to the user
        showAlert?.({
          message: "You are not allowed to share screen",
          type: "danger",
          duration: 3000,
        });
      } else {
        await startShareScreen({ parameters: { ...parameters, targetWidth, targetHeight } });
      }
    });
  } catch (error) {
    // Handle errors during the process of requesting screen share
    // throw new Error(`Error during requesting screen share: ${error.message}`);
    console.log("Error during requesting screen share: ", error);
  }
}
