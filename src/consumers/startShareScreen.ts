
import { StreamSuccessScreenType, StreamSuccessScreenParameters, ShowAlert } from "../@types/types";
import {
  buildDisplayMediaOptions,
  canCaptureDisplayAudio,
  shouldShareScreenAudio,
  ScreenAudioChoice,
  ScreenAudioMode,
} from "./screenAudio";
import { promptScreenAudioChoice } from "../components/miscComponents/ScreenAudioPrompt";
export interface StartShareScreenParameters extends StreamSuccessScreenParameters {
  shared: boolean;
  showAlert?: ShowAlert;
  updateShared: (shared: boolean) => void;
  mediaDevices: MediaDevices;
  onWeb: boolean;
  targetWidth?: number;
  targetHeight?: number;
  /** Set from the join response: the media server accepts screen audio. */
  supportsScreenAudio?: boolean;
  /** Ask the browser for the screen's audio too (default true; the browser's picker still lets the user decide). */
  screenAudioEnabled?: boolean;
  /** `ask` (default): offer "Screen + audio" / "Screen only" first; `always`: request audio; `never`: video only. */
  screenAudioMode?: ScreenAudioMode;
  /** Replace the default "share audio too?" dialog; resolve `audio`, `video` or `null` (cancel). */
  screenAudioPrompt?: () => Promise<ScreenAudioChoice>;
  /** Override browser detection of display-audio capture (Chromium desktop by default). */
  displayAudioCapable?: boolean;
  /** Set when the picker opens before the room was asked. ask: null = send it, a text = let it go and say so. */
  fromTap?: { ask: () => Promise<string | null>; hasLeft: () => boolean };
  isDarkMode?: boolean;

  // mediasfu functions
  streamSuccessScreen: StreamSuccessScreenType;
  [key: string]: any;
}

export interface StartShareScreenOptions {
  parameters: StartShareScreenParameters;
}

// Export the type definition for the function
export type StartShareScreenType = (options: StartShareScreenOptions) => Promise<void>;

/** What a browser throws when it cannot fulfil the wished size and rate; anything else is the person's or the page's answer. */
const REFUSED_OPTIONS = ["OverconstrainedError", "TypeError", "NotSupportedError"];

// Known after the first try on this page: the picker opens only in a tap; it refuses our wishes for the picture.
let tapRefused = false;
let wishesRefused = false;

/**
 * Safari, and every browser on an iPad or iPhone, opens the picker only directly in a tap, and once per tap. After the
 * server's answer it is too late there, so the picker comes first and the room is asked before anything is sent.
 */
export const isPickerBoundToTap = (): boolean => {
  const agent = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  return tapRefused || (/AppleWebKit/i.test(agent) && !/(Chrome|Chromium|Edg|OPR)\/|Android/i.test(agent));
};

/** Opens the picker. If the browser's own one refuses our wishes for the picture, it is asked without them. */
const openScreenPicker = async (mediaDevices: MediaDevices, options: DisplayMediaStreamOptions): Promise<MediaStream> => {
  const isBrowsers = typeof navigator !== "undefined" && mediaDevices === navigator.mediaDevices;
  const plain: DisplayMediaStreamOptions = options.audio ? { video: true, audio: true } : { video: true };
  try {
    try {
      return await mediaDevices.getDisplayMedia(isBrowsers && wishesRefused ? plain : options);
    } catch (error) {
      if (!isBrowsers || wishesRefused || !REFUSED_OPTIONS.includes((error as Error)?.name)) throw error;
      wishesRefused = true;
      return await mediaDevices.getDisplayMedia(plain);
    }
  } catch (error) {
    if (isBrowsers && (error as Error)?.name === "InvalidStateError") tapRefused = true;
    throw error;
  }
};

/**
 * Starts the screen sharing process.
 *
 * @param {StartShareScreenOptions} options - The options for starting screen sharing.
 * @param {Object} options.parameters - The parameters for screen sharing.
 * @param {boolean} options.parameters.shared - Indicates if the screen is currently being shared.
 * @param {Function} options.parameters.showAlert - Function to show alert messages.
 * @param {Function} options.parameters.updateShared - Function to update the shared state.
 * @param {MediaDevices} options.parameters.mediaDevices - The media devices available for screen sharing.
 * @param {boolean} options.parameters.onWeb - Indicates if the application is running on a web platform.
 * @param {number} [options.parameters.targetWidth] - The target width for screen sharing.
 * @param {number} [options.parameters.targetHeight] - The target height for screen sharing.
 * @param {Function} options.parameters.streamSuccessScreen - Function to handle successful screen sharing.
 * 
 * @returns {Promise<void>} A promise that resolves when the screen sharing process is complete.
 * 
 * @throws Will log an error message if there is an issue starting the screen share.
 *
 * @example
 * const options = {
 *   parameters: {
 *     shared: false,
 *     showAlert: showAlertFunction,
 *     updateShared: updateSharedFunction,
 *     mediaDevices: navigator.mediaDevices,
 *     onWeb: true,
 *     targetWidth: 1280,
 *     targetHeight: 720,
 *     streamSuccessScreen: streamSuccessFunction,
 *   },
 * };
 * 
 * startShareScreen(options)
 *   .then(() => {
 *     console.log('Screen sharing started successfully');
 *   })
 *   .catch(error => {
 *     console.error('Error starting screen share:', error);
 *   });
 */

export async function startShareScreen({ parameters }: StartShareScreenOptions): Promise<void> {
  let {
    shared,
    showAlert,
    updateShared,
    mediaDevices = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined,
    onWeb,
    targetWidth = 1280,
    targetHeight = 720,
    supportsScreenAudio,
    screenAudioEnabled,
    screenAudioMode = "ask",
    screenAudioPrompt,
    displayAudioCapable,
    fromTap,
    isDarkMode,

    streamSuccessScreen,
  } = parameters;

  try {
    if (!onWeb) {
      showAlert?.({
        message: "You cannot share screen while on mobile",
        type: "danger",
        duration: 3000,
      });
      return;
    }

    if (typeof mediaDevices?.getDisplayMedia === "function") {
      // Screen audio needs a server that accepts it and a browser that can capture it (Chromium desktop).
      let withAudio =
        shouldShareScreenAudio({ supportsScreenAudio, screenAudioEnabled, screenAudioMode }) &&
        (displayAudioCapable ?? canCaptureDisplayAudio());
      if (withAudio && screenAudioMode === "ask") {
        const choice = await (screenAudioPrompt ? screenAudioPrompt() : promptScreenAudioChoice({ isDarkMode }));
        if (choice === null) {
          updateShared(false);
          return;
        }
        withAudio = choice === "audio";
      }
      shared = true;
      let opened = false;
      let unsent: MediaStream | null = null;
      const letGo = () => {
        unsent?.getTracks().forEach((track) => track.stop());
        unsent = null;
      };
      await openScreenPicker(
        mediaDevices,
        buildDisplayMediaOptions({
          targetWidth,
          targetHeight,
          withAudio,
        })
      )
        .then(async (stream: MediaStream) => {
          opened = true;
          if (fromTap) {
            unsent = stream;
            const refusal = await fromTap.ask();
            if (refusal !== null || fromTap.hasLeft()) {
              letGo();
              shared = false;
              if (refusal && !fromTap.hasLeft()) showAlert?.({ message: refusal, type: "danger", duration: 3000 });
              return;
            }
            unsent = null;
          }
          await streamSuccessScreen({ stream, parameters });
        })
        .catch(async (error: Error) => {
          letGo();
          shared = false;
          if (fromTap?.hasLeft()) return;
          showAlert?.({
            message: !opened && error?.name === "InvalidStateError" ? "Tap share once more" : "Could not share screen, check and retry",
            type: "danger",
            duration: 3000,
          });
        });
      if (fromTap?.hasLeft()) return; // the page may already hold another room
    } else {
      showAlert?.({
        message: "This browser can't share the screen. Update it, or share from a computer.",
        type: "danger",
        duration: 3000,
      });
    }

    // Update the shared variable
    updateShared(shared);
  } catch (error) {
    console.log("Error starting screen share", error);
  }
}

