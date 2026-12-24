import { ShowAlert, StreamSuccessAudioSwitchType, RequestPermissionAudioType, StreamSuccessAudioSwitchParameters } from "../@types/types";
import { AudioProcessingOptions, audioProcessingConstraints } from './audioProcessing';
import { captureMicrophone, isWebKit, microphoneConstraints, releaseMicrophone } from '../methods/utils/microphone/microphoneCapture';
import { putMicrophone } from '../methods/utils/microphone/microphoneWatch';


export interface SwitchUserAudioParameters extends StreamSuccessAudioSwitchParameters {
  mediaDevices: MediaDevices;
  userDefaultAudioInputDevice: string;
  prevAudioInputDevice: string;
  showAlert?: ShowAlert;
  hasAudioPermission: boolean;
  updateUserDefaultAudioInputDevice: (deviceId: string) => void;

  // mediasfu functions
  streamSuccessAudioSwitch: StreamSuccessAudioSwitchType;
  requestPermissionAudio: RequestPermissionAudioType;
  checkMediaPermission: boolean;

  [key: string]: any;
}

export interface SwitchUserAudioOptions {
  audioProcessing?: AudioProcessingOptions;
  audioPreference: string;
  parameters: SwitchUserAudioParameters;
}

// Export the type definition for the function
export type SwitchUserAudioType = (options: SwitchUserAudioOptions) => Promise<void>;

/**
 * Switches the user's audio input device based on the provided audio preference.
 * 
 * @param {SwitchUserAudioOptions} options - The options for switching the user's audio input device.
 * @param {string} options.audioPreference - The preferred audio input device ID.
 * @param {Object} options.parameters - Additional parameters required for switching the audio input device.
 * @param {MediaDevices} options.parameters.mediaDevices - The media devices interface for accessing user media.
 * @param {string} options.parameters.prevAudioInputDevice - The previous audio input device ID.
 * @param {Function} options.parameters.showAlert - Function to show alert messages.
 * @param {boolean} options.parameters.hasAudioPermission - Flag indicating if the user has granted audio permission.
 * @param {Function} options.parameters.updateUserDefaultAudioInputDevice - Function to update the user's default audio input device.
 * @param {Function} options.parameters.streamSuccessAudioSwitch - Function to handle successful audio stream switch.
 * @param {Function} options.parameters.requestPermissionAudio - Function to request audio permission from the user.
 * @param {Function} options.parameters.checkMediaPermission - Function to check if media permission is granted.
 * 
 * @returns {Promise<void>} A promise that resolves when the audio input device has been successfully switched.
 * 
 * @throws Will throw an error if the audio input device cannot be accessed or if there is an unexpected error.
 * 
 * @example
 * ```typescript
 * await switchUserAudio({
 *   audioPreference: 'audio-device-id',
 *   parameters: {
 *     mediaDevices,
 *     prevAudioInputDevice: 'prev-audio-device-id',
 *     showAlert,
 *     hasAudioPermission,
 *     updateUserDefaultAudioInputDevice,
 *     streamSuccessAudioSwitch,
 *     requestPermissionAudio,
 *     checkMediaPermission,
 *   },
 * });
 * ```
 */


export async function switchUserAudio({ audioPreference, parameters, audioProcessing }: SwitchUserAudioOptions): Promise<void> {
  const {
    mediaDevices,
    prevAudioInputDevice,
    showAlert,
    hasAudioPermission,
    updateUserDefaultAudioInputDevice,

    // Media functions
    streamSuccessAudioSwitch,
    requestPermissionAudio,
    checkMediaPermission,
  } = parameters;

  try {
    // Check if audio permission is granted
    if (!hasAudioPermission) {
      if (checkMediaPermission) {
        const statusMic = await requestPermissionAudio();
        if (statusMic !== "granted") {
          showAlert?.({
            message:
              "Allow access to your microphone or check if your microphone is not being used by another application.",
            type: "danger",
            duration: 3000,
          });
          return;
        }
      }
    }

    // Preserve the microphone's processing policy, not its old deviceId.
    // Omit unknown values so the browser retains its normal defaults.
    const track = parameters.localStreamAudio?.getAudioTracks?.()[0]
      ?? parameters.localStream?.getAudioTracks?.()[0]
      ?? parameters.audioProducer?.track;
    const previousConstraints = track?.getConstraints?.() ?? {};
    const previousSettings = track?.getSettings?.() ?? {};
    const processing: MediaTrackConstraints = {};
    for (const key of ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const) {
      const value = previousConstraints[key] ?? previousSettings[key];
      if (value !== undefined) processing[key] = value;
    }
    const mediaConstraints: MediaStreamConstraints = {
      audio: {
        deviceId: { exact: audioPreference },
        ...processing,
        ...audioProcessingConstraints(audioProcessing),
      },
      video: false,
    };

    // Safari and the iPhone share one capture unit for all microphones: the old one has to be let go first.
    const letGo = isWebKit();
    if (letGo) releaseMicrophone(parameters);

    // Get user media with the defined audio constraints
    await captureMicrophone(mediaDevices, mediaConstraints)
      .then(async (stream) => {
        await streamSuccessAudioSwitch({ stream, parameters });
      })
      .catch((error) => {
        console.log("Error switching audio A", error);
        // The microphone from before comes back, or the person would be silent.
        if (letGo && track) {
          captureMicrophone(mediaDevices, { audio: microphoneConstraints(track), video: false })
            .then((stream) => putMicrophone(parameters, stream))
            .catch((problem) => console.log("Error returning to the microphone", problem));
        }
        // Handle errors and revert to the previous audio input device
        updateUserDefaultAudioInputDevice(prevAudioInputDevice);


        showAlert?.({
          message: "Error switching; the specified microphone could not be accessed.",
          type: "danger",
          duration: 3000,
        });

      });
  } catch (error) {
    console.log("Error switching audio", error);
    // Handle unexpected errors and revert to the previous audio input device
    updateUserDefaultAudioInputDevice(prevAudioInputDevice);


    showAlert?.({
      message: "Error switching; the specified microphone could not be accessed.",
      type: "danger",
      duration: 3000,
    });

  }
}

