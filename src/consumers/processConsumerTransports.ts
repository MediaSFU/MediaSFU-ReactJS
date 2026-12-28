import { Stream, Participant, Transport, SleepType } from "../@types/types";

/** Which look at the pictures drew this one last: an older look that is still waiting must not pause what a newer one draws. */
const drawnBy = new WeakMap<object, number>();
let looks = 0;

export interface ProcessConsumerTransportsParameters {
  remoteScreenStream: Stream[];
  oldAllStreams: (Stream | Participant)[];
  newLimitedStreams: (Stream | Participant)[];

  // mediasfu functions
  sleep: SleepType;
  getUpdatedAllParams: () => ProcessConsumerTransportsParameters;
  [key: string]: any;
}

export interface ProcessConsumerTransportsOptions {
  consumerTransports: Transport[];
  lStreams_: (Stream | Participant)[];
  parameters: ProcessConsumerTransportsParameters;
}

// Export the type definition for the function
export type ProcessConsumerTransportsType = (options: ProcessConsumerTransportsOptions) => Promise<void>;

/**
 * Processes consumer transports by pausing and resuming them based on certain conditions.
 *
 * @param {Object} options - The options for processing consumer transports.
 * @param {Array} options.consumerTransports - The list of consumer transports to process.
 * @param {Array} options.lStreams_ - The list of local streams.
 * @param {Object} options.parameters - The parameters object containing various stream arrays and utility functions.
 *
 * @returns {Promise<void>} - A promise that resolves when the processing is complete.
 *
 * @throws {Error} - Throws an error if there is an issue processing consumer transports.
 *
 * The function performs the following steps:
 * 1. Destructures and updates the parameters.
 * 2. Defines a helper function to check if a producerId is valid in given stream arrays.
 * 3. Filters consumer transports to resume based on certain conditions.
 * 4. Filters consumer transports to pause based on certain conditions.
 * 5. Pauses consumer transports after a short delay.
 * 6. Emits `consumer-pause` event for each filtered transport (not audio).
 * 7. Emits `consumer-resume` event for each filtered transport (not audio).
 *
 * @example
 * ```typescript
 * await processConsumerTransports({
 *   consumerTransports: [transport1, transport2],
 *   lStreams_: [stream1, stream2],
 *   parameters: {
 *     remoteScreenStream: [],
 *     oldAllStreams: [],
 *     newLimitedStreams: [],
 *     sleep: sleepFunction,
 *     getUpdatedAllParams: () => parameters,
 *   },
 * });
 * ```
 */

export async function processConsumerTransports({
  consumerTransports,
  lStreams_,
  parameters,
}: ProcessConsumerTransportsOptions): Promise<void> {
  try {
    // Destructure parameters and get updated values
    parameters = parameters.getUpdatedAllParams();

    const {
      remoteScreenStream,
      oldAllStreams,
      newLimitedStreams,
      sleep,
    } = parameters;

    // Function to check if the producerId is valid in the given stream arrays
    function isValidProducerId(producerId: string, ...streamArrays: (Stream | Participant)[][]): boolean {
      return (
        producerId !== null &&
        producerId !== "" &&
        streamArrays.some((streamArray) => {
          return (
            streamArray.length > 0 &&
            streamArray.some((stream) => stream?.producerId === producerId)
          );
        })
      );
    }

    const isDrawn = (transport: Transport) =>
      isValidProducerId(transport.producerId, lStreams_, remoteScreenStream, oldAllStreams, newLimitedStreams);

    // Get paused consumer transports that are not audio
    const consumerTransportsToResume = consumerTransports.filter(
      (transport) =>
        isDrawn(transport) &&
        transport.consumer?.paused === true &&
        transport.consumer.kind !== "audio"
    );

    // Get unpaused consumer transports that are not audio
    const consumerTransportsToPause = consumerTransports.filter(
      (transport) =>
        transport.producerId &&
        transport.producerId !== null &&
        transport.producerId !== "" &&
        !lStreams_.some(
          (stream) => stream.producerId === transport.producerId
        ) &&
        transport.consumer &&
        transport.consumer.kind &&
        transport.consumer.paused !== true &&
        transport.consumer.kind !== "audio" &&
        !remoteScreenStream.some((stream) => stream.producerId === transport.producerId) &&
        !oldAllStreams.some((stream) => stream.producerId === transport.producerId) &&
        !newLimitedStreams.some((stream) => stream.producerId === transport.producerId)
    );

    const look = (looks += 1);
    for (const transport of consumerTransports) {
      if (transport.consumer && isDrawn(transport)) drawnBy.set(transport.consumer, look);
    }

    // Pause consumer transports after a short delay
    await sleep({ ms: 100 });

    // Emit consumer.pause() for each filtered transport (not audio)
    for (const transport of consumerTransportsToPause) {
      if (transport.consumer && (drawnBy.get(transport.consumer) ?? 0) > look) continue;
      transport.consumer.pause();
       transport.socket_.emit(
        "consumer-pause",
        { serverConsumerId: transport.serverConsumerTransportId },
        async () => {
          // Handle the response if needed
        }
      );
    }

    // Emit consumer.resume() for each filtered transport (not audio)
    for (const transport of consumerTransportsToResume) {
      transport.socket_.emit(
        "consumer-resume",
        { serverConsumerId: transport.serverConsumerTransportId },
        async ({ resumed }: { resumed: boolean }) => {
          if (resumed) {
            transport.consumer.resume();
          }
        }
      );
    }
  } catch (error) {
    if (error instanceof Error) {
      console.error(`Error processing consumer transports: ${error.message}`);
    } else {
      console.error('Error processing consumer transports:', error);
    }
    // throw new Error(`Error processing consumer transports: ${error.message}`);
  }
}
