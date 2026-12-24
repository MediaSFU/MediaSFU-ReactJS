import { Socket } from "socket.io-client";
import {
  CheckPermissionType, DisconnectSendTransportAudioParameters, DisconnectSendTransportAudioType, Participant,
  RequestPermissionAudioType, ResumeSendTransportAudioParameters, ResumeSendTransportAudioType, ShowAlert, StreamSuccessAudioParameters, StreamSuccessAudioType
} from "../../@types/types";
import { PermissionConfig } from "../permissionsMethods/updatePermissionConfig";
import { captureMicrophone, isUsableMicrophone } from "../utils/microphone/microphoneCapture";
import { renewMicrophone } from "../utils/microphone/microphoneWatch";

 
export interface ClickAudioParameters extends DisconnectSendTransportAudioParameters, ResumeSendTransportAudioParameters, StreamSuccessAudioParameters {

  checkMediaPermission: boolean;
  hasAudioPermission: boolean;
  audioPaused: boolean;
  audioAlreadyOn: boolean;
  audioOnlyRoom: boolean;
  recordStarted: boolean;
  recordResumed: boolean;
  recordPaused: boolean;
  recordStopped: boolean;
  recordingMediaOptions: string;
  islevel: string;
  youAreCoHost: boolean;
  adminRestrictSetting: boolean;
  audioRequestState: string | null;
  audioRequestTime: number;
  member: string;
  socket: Socket;
  localSocket?: Socket;
  roomName: string;
  userDefaultAudioInputDevice: string;
  micAction: boolean;
  localStream: MediaStream | null;
  audioSetting: string;
  videoSetting: string;
  screenshareSetting: string;
  chatSetting: string;
  permissionConfig?: PermissionConfig | null;
  updateRequestIntervalSeconds: number;
  participants: Participant[];
  mediaDevices: MediaDevices;
  transportCreated: boolean;
  transportCreatedAudio: boolean;
  // Flex/Max room support
  supportFlexRoom?: boolean;
  supportMaxRoom?: boolean;

  updateAudioAlreadyOn: (status: boolean) => void;
  updateAudioRequestState: (state: string | null) => void;
  updateAudioPaused: (status: boolean) => void;
  updateLocalStream: (stream: MediaStream | null) => void;
  updateParticipants: (participants: Participant[]) => void;
  updateTransportCreated: (status: boolean) => void;
  updateTransportCreatedAudio: (status: boolean) => void;
  updateMicAction: (action: boolean) => void;
  showAlert?: ShowAlert;

  // mediasfu functions
  checkPermission: CheckPermissionType;
  streamSuccessAudio: StreamSuccessAudioType;
  disconnectSendTransportAudio: DisconnectSendTransportAudioType;
  requestPermissionAudio: RequestPermissionAudioType;
  resumeSendTransportAudio: ResumeSendTransportAudioType;

  getUpdatedAllParams: () => ClickAudioParameters;
  [key: string]: any;

}

import { audioProcessingConstraints, applyAudioProcessing } from '../../consumers/audioProcessing';

export interface ClickAudioOptions {
  audioProcessing?: import('../../consumers/audioProcessing').AudioProcessingOptions;
  parameters: ClickAudioParameters;
}

// Export the type definition for the function
export type ClickAudioType = (options: ClickAudioOptions) => Promise<void>;

/**
 * Handles the click event for toggling audio in a media session.
 * 
 * @param {ClickAudioOptions} parameters - The parameters required for handling the audio click event.
 * @returns {Promise<void>} A promise that resolves when the audio click event has been handled.
 * 
 * The function performs the following actions:
 * - If the event is audio-only, it shows an alert and exits.
 * - If the audio is already on, it handles the logic for turning it off, including checking recording states and permissions.
 * - If the audio is off, it checks for admin restrictions, user permissions, and handles the logic for turning the audio on.
 * - It updates various states and emits socket events as necessary.
 * 
 * @example
 * ```typescript
 * clickAudio({ parameters });
 * ```
 */

export const clickAudio = async ({ parameters, audioProcessing }: ClickAudioOptions): Promise<void> => {
  let {
    checkMediaPermission,
    hasAudioPermission,
    audioPaused,
    audioAlreadyOn,
    recordStarted,
    recordResumed,
    recordPaused,
    recordStopped,
    recordingMediaOptions,
    islevel,
    youAreCoHost,
    adminRestrictSetting,
    audioRequestState,
    audioRequestTime,
    member,
    socket,
    localSocket,
    roomName,
    userDefaultAudioInputDevice,
    micAction,
    localStream,
    audioSetting,
    videoSetting,
    screenshareSetting,
    chatSetting,
    updateRequestIntervalSeconds,
    participants,
    mediaDevices,
    showAlert,
    transportCreated,
    transportCreatedAudio,

    updateAudioAlreadyOn,
    updateAudioRequestState,
    updateAudioPaused,
    updateLocalStream,
    updateParticipants,
    updateTransportCreated,
    updateTransportCreatedAudio,
    updateMicAction,

    checkPermission,
    streamSuccessAudio,
    requestPermissionAudio,
    resumeSendTransportAudio,
    disconnectSendTransportAudio,
  } = parameters;

  // Audio-only rooms exist for the microphone, so audioOnlyRoom never blocks it here (it only blocks cameras, in
  // clickVideo / switchUserVideo). An early return copied from the camera path used to leave everyone muted.

  if (audioAlreadyOn) {
    if (islevel === "2" && (recordStarted || recordResumed)) {
      if (!(recordPaused || recordStopped)) {
        if (recordingMediaOptions === "audio") {
           showAlert?.({
            message: "You cannot turn off your audio while recording, please pause or stop recording first.",
            type: "danger",
            duration: 3000,
          });
          return;
        }
      }
    }

    audioAlreadyOn = false;
    updateAudioAlreadyOn(audioAlreadyOn);
    // The stream can already be gone when this runs from the socket disconnect handler after leaving.
    const audioTrack = localStream?.getAudioTracks?.()[0];
    if (audioTrack) audioTrack.enabled = false;
    updateLocalStream(localStream);
    await disconnectSendTransportAudio({ parameters }); //disconnect function here actuall calls audioProducer.pause() instead of close() as in mediasfu
    audioPaused = true;
    updateAudioPaused(audioPaused);
  } else {
    if (adminRestrictSetting) {
      showAlert?.({
        message: "You cannot turn on your microphone. Access denied by host.",
        type: "danger",
        duration: 3000,
      });
      return;
    }

    // Check supportMaxRoom/supportFlexRoom producer limit via backend
    const supportMaxRoom = parameters.supportMaxRoom;
    const supportFlexRoom = parameters.supportFlexRoom;
    if ((supportMaxRoom || supportFlexRoom) && islevel !== "2") {
      try {
        const checkResult = await new Promise<{ allowed: boolean; reason?: string; producingCount?: number; producerLimit?: number }>((resolve) => {
          socket.emit(
            "checkProduce",
            { kind: "audio" },
            (response: { allowed: boolean; reason?: string; producingCount?: number; producerLimit?: number }) => {
              resolve(response || { allowed: false, reason: "No response from server" });
            }
          );
          // Timeout after 5 seconds
          setTimeout(() => resolve({ allowed: true }), 5000);
        });

        if (!checkResult.allowed) {
          showAlert?.({
            message: checkResult.reason || `Audio producer limit reached (${checkResult.producingCount}/${checkResult.producerLimit}).`,
            type: "danger",
            duration: 3000,
          });
          return;
        }
      } catch (error) {
        // On error, allow the action (fail open)
        console.warn("Failed to check producer limit:", error);
      }
    }

    // Check panelist focus mode - block non-panelists from unmuting if muteOthersMic is true
    const panelistsFocused = parameters.panelistsFocused;
    const muteOthersMic = parameters.muteOthersMic;
    const panelists = parameters.panelists;
    
    if (panelistsFocused && muteOthersMic && islevel !== "2") {
      // Check if current user is a panelist
      const isPanelist = panelists?.some((p: { name: string }) => p.name === member) || false;
      if (!isPanelist) {
        showAlert?.({
          message: "You cannot turn on your microphone. Only panelists can unmute while focus mode is active.",
          type: "danger",
          duration: 3000,
        });
        return;
      }
    }

    let response = 2;
    if (!micAction && islevel !== "2" && !youAreCoHost) {
      response = await checkPermission({
        permissionType: "audioSetting",
        audioSetting, videoSetting, screenshareSetting, chatSetting,
        permissionConfig: parameters.permissionConfig,
        participantLevel: islevel,
      });
    } else {
      response = 0;
    }

    switch (response) {
      case 1:
        { if (audioRequestState === "pending") {
          showAlert?.({
            message: "A request is pending. Please wait for the host to respond.",
            type: "danger",
            duration: 3000,
          });
          return;
        }

        if (audioRequestState === "rejected" && Date.now() - audioRequestTime < updateRequestIntervalSeconds * 1000) {
          showAlert?.({
            message: `A request was rejected. Please wait for ${updateRequestIntervalSeconds} seconds before sending another request.`,
            type: "danger",
            duration: 3000,
          });
          return;
        }

        showAlert?.({
          message: "Request sent to host.",
          type: "success",
          duration: 3000,
        });

        audioRequestState = "pending";
        updateAudioRequestState(audioRequestState);
        //create a request and add to the request list and send to host

        const userRequest = {
          id: socket.id,
          name: member,
          icon: "fa-microphone",
        };
        socket.emit("participantRequest", { userRequest, roomName });
        break; }

      case 2:

        showAlert?.({
          message: "You cannot turn on your microphone. Access denied by host.",
          type: "danger",
          duration: 3000,
        });
       
        break;

      case 0:
        //allow

        if (audioPaused) {
          // The old microphone ended or stands still: turning it on again would send nothing.
          if (!isUsableMicrophone(localStream?.getAudioTracks()[0])) {
            try {
              await renewMicrophone(parameters);
              localStream = parameters.getUpdatedAllParams?.().localStream ?? localStream;
            } catch (error) {
              console.error(error);
              showAlert?.({
                message: "Allow access to your microphone or check if your microphone is not being used by another application.",
                type: "danger",
                duration: 3000,
              });
              return;
            }
          }
          await applyAudioProcessing(localStream!.getAudioTracks()[0], audioProcessing);
          localStream!.getAudioTracks()[0].enabled = true;
          updateAudioAlreadyOn(true);
          await resumeSendTransportAudio({ parameters });
          socket.emit("resumeProducerAudio", { mediaTag: "audio", roomName });
          
          try {
            if (localSocket && localSocket.id){
                localSocket.emit("resumeProducerAudio", { mediaTag: "audio", roomName });
            } 
          } catch (error) {
            console.log("Error in resumeProducerAudio", error);
            
          }

          updateLocalStream(localStream);

          if (micAction == true) {
            micAction = false;
            updateMicAction(micAction);
          }


          participants.forEach((participant) => {
            if (participant.socketId === socket.id && participant.name === member) {
              participant.muted = false;
            }
          });
          updateParticipants(participants);

          transportCreated = true;
          updateTransportCreated(transportCreated);

          transportCreatedAudio = true;
          updateTransportCreatedAudio(transportCreatedAudio);
        } else {
          if (!hasAudioPermission && checkMediaPermission) {
            const statusMic = await requestPermissionAudio();
            if (statusMic !== "granted") {
              showAlert?.({
                message: "Allow access to your microphone or check if your microphone is not being used by another application.",
                type: "danger",
                duration: 3000,
              });
              return;
            }
          }

          const processing = audioProcessingConstraints(audioProcessing);
          const mediaConstraints = {
            audio: userDefaultAudioInputDevice || Object.keys(processing).length
              ? { ...(userDefaultAudioInputDevice ? { deviceId: userDefaultAudioInputDevice } : {}), ...processing }
              : true,
            video: false,
          };

          try {
            const stream = await captureMicrophone(mediaDevices, mediaConstraints);
            await streamSuccessAudio({ stream, parameters });
          } catch (error) {
            console.error(error);
            showAlert?.({
              message: "Allow access to your microphone or check if your microphone is not being used by another application.",
              type: "danger",
              duration: 3000,
            });
          }
        }
        break;

      default:
    }
  }
};
