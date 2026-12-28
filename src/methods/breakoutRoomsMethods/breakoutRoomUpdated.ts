import { generatePageContent, GeneratePageContentParameters } from "../../consumers/generatePageContent";
import { BreakoutParticipant, BreakoutRoomUpdatedData, OnScreenChangesParameters, OnScreenChangesType, Participant, RePortParameters, RePortType, ShowAlert } from "../../@types/types";
import { clearBreakoutTimer, scheduleBreakoutWarning, setBreakoutTimer } from "./breakoutTimer";
import { resumeVoicesAfterGroups } from "./resumeVoicesAfterGroups";
import { showWaitingPictures } from "../../consumers/waitingPictures";

export interface BreakoutRoomUpdatedParameters extends OnScreenChangesParameters, RePortParameters, GeneratePageContentParameters {

  breakOutRoomStarted: boolean;
  breakOutRoomEnded: boolean;
  breakoutRooms: BreakoutParticipant[][];
  hostNewRoom: number;
  islevel: string;
  participantsAll: Participant[];
  participants: Participant[];
  meetingDisplayType: string;
  prevMeetingDisplayType: string;
  updateBreakoutRooms: (rooms: BreakoutParticipant[][]) => void;
  updateBreakOutRoomStarted: (started: boolean) => void;
  updateBreakOutRoomEnded: (ended: boolean) => void;
  updateHostNewRoom: (room: number) => void;
  updateMeetingDisplayType: (type: string) => void;
  updateParticipantsAll: (participants: Participant[]) => void;
  updateParticipants: (participants: Participant[]) => void;
  /** Keeps the display type to restore when breakouts end (state, not a local copy). */
  updatePrevMeetingDisplayType?: (type: string) => void;
  showAlert?: ShowAlert;

  //mediasfu functions
  onScreenChanges: OnScreenChangesType;
  rePort: RePortType;

  getUpdatedAllParams: () => BreakoutRoomUpdatedParameters;
  [key: string]: any;

}

export interface BreakoutRoomUpdatedOptions {
  data: BreakoutRoomUpdatedData;
  parameters: BreakoutRoomUpdatedParameters;
}

// Export the type definition for the function
export type BreakoutRoomUpdatedType = (options: BreakoutRoomUpdatedOptions) => Promise<void>;

/**
 * Updates the state of breakout rooms based on the provided data and parameters.
 *
 * @param {Object} options - The options object.
 * @param {Object} options.data - The data object containing information about the breakout rooms.
 * @param {Object} options.parameters - The parameters object containing various state update functions and other parameters.
 * @param {boolean} options.parameters.breakOutRoomStarted - Indicates if the breakout room has started.
 * @param {boolean} options.parameters.breakOutRoomEnded - Indicates if the breakout room has ended.
 * @param {Array} options.parameters.breakoutRooms - The list of current breakout rooms.
 * @param {number} options.parameters.hostNewRoom - The ID of the new room for the host.
 * @param {string} options.parameters.islevel - The level of the breakout room.
 * @param {Array} options.parameters.participantsAll - The list of all participants.
 * @param {Array} options.parameters.participants - The list of participants who are not banned.
 * @param {string} options.parameters.meetingDisplayType - The current display type of the meeting.
 * @param {string} options.parameters.prevMeetingDisplayType - The previous display type of the meeting.
 * @param {Function} options.parameters.updateBreakoutRooms - Function to update the breakout rooms.
 * @param {Function} options.parameters.updateBreakOutRoomStarted - Function to update the breakout room started state.
 * @param {Function} options.parameters.updateBreakOutRoomEnded - Function to update the breakout room ended state.
 * @param {Function} options.parameters.updateHostNewRoom - Function to update the host's new room.
 * @param {Function} options.parameters.updateMeetingDisplayType - Function to update the meeting display type.
 * @param {Function} options.parameters.updateParticipantsAll - Function to update the list of all participants.
 * @param {Function} options.parameters.updateParticipants - Function to update the list of participants who are not banned.
 * @param {Function} options.parameters.onScreenChanges - Function to handle screen changes.
 * @param {Function} options.parameters.rePort - Function to handle reporting.
 *
 * @example
 * ```typescript
 * const breakoutOptions: BreakoutRoomUpdatedOptions = {
 *   data: breakoutData,
 *   parameters: {
 *     breakOutRoomStarted: false,
 *     breakOutRoomEnded: false,
 *     breakoutRooms: [[]],
 *     hostNewRoom: 1,
 *     islevel: "2",
 *     participantsAll: allParticipants,
 *     participants: activeParticipants,
 *     meetingDisplayType: "all",
 *     prevMeetingDisplayType: "video",
 *     updateBreakoutRooms: setBreakoutRooms,
 *     updateBreakOutRoomStarted: setBreakOutRoomStarted,
 *     updateBreakOutRoomEnded: setBreakOutRoomEnded,
 *     updateHostNewRoom: setHostNewRoom,
 *     updateMeetingDisplayType: setMeetingDisplayType,
 *     updateParticipantsAll: setAllParticipants,
 *     updateParticipants: setActiveParticipants,
 *     onScreenChanges: handleScreenChanges,
 *     rePort: reportFunction,
 *     getUpdatedAllParams: () => breakoutOptions.parameters,
 *   },
 * };
 *
 * await breakoutRoomUpdated(breakoutOptions);
 * ```
 */

const roomOf = (rooms: BreakoutParticipant[][], member: string): number =>
  rooms.findIndex((room) => room.some((p) => p.name === member));

/**
 * Opens the participant's own breakout room page (main pages come first), as a tap on it would,
 * or Home when they are in no room. Without this the participant stays on Home, the main room,
 * while their room runs.
 */
const openOwnRoomPage = async (stale: BreakoutRoomUpdatedParameters, rooms: BreakoutParticipant[][]) => {
  try {
    const parameters = stale.getUpdatedAllParams();
    const room = roomOf(rooms, parameters.member);
    const page = room < 0 ? 0 : parameters.mainRoomsLength + room;
    if (page === parameters.currentUserPage || page >= (parameters.paginatedStreams?.length ?? 0)) return;
    await generatePageContent({ page, parameters, breakRoom: room, inBreakRoom: room >= 0 });
  } catch {
    // The page stays as it was.
  }
};

export const breakoutRoomUpdated = async ({
  data,
  parameters,
}: BreakoutRoomUpdatedOptions): Promise<void> => {
  try {
    let {
      breakOutRoomStarted,
      breakOutRoomEnded,
      breakoutRooms,
      hostNewRoom,
      islevel,
      participantsAll,
      participants,
      meetingDisplayType,
      prevMeetingDisplayType,

      updateBreakoutRooms,
      updateBreakOutRoomStarted,
      updateBreakOutRoomEnded,
      updateHostNewRoom,
      updateMeetingDisplayType,
      updateParticipantsAll,
      updateParticipants,

      //mediasfu functions
      onScreenChanges,
      rePort,
    } = parameters;

    const { updatePrevMeetingDisplayType, showAlert } = parameters;
    const previousMemberRoom = roomOf(parameters.breakoutRooms || [], parameters.member);

    // breakout-rooms-v2: the server-owned timer (countdown and the 60 s warning; the server ends the rooms).
    const applyTimer = () => {
      if (data.status === "ended") {
        clearBreakoutTimer();
        return;
      }
      if (data.endsAt === undefined && data.timerSeconds === undefined) return;
      setBreakoutTimer({ endsAt: data.endsAt, serverNow: data.serverNow, timerSeconds: data.timerSeconds });
      scheduleBreakoutWarning(() => showAlert?.({ message: "Returning to the main room in 60 seconds", type: "info", duration: 6000 }));
    };

    if (data.forHost) {
      hostNewRoom = data.newRoom!;
      updateHostNewRoom(hostNewRoom!);
      applyTimer();
      await onScreenChanges({ changed: true, parameters });
      return;
    }

    if (data.timerOnly) {
      applyTimer();
      return;
    }
    applyTimer();

    // The server's record of the host's room (a reconnecting host gets it back).
    if (islevel === "2" && typeof data.hostBreakoutRoom === "number" && data.status !== "ended" && data.hostBreakoutRoom !== hostNewRoom) {
      hostNewRoom = data.hostBreakoutRoom;
      updateHostNewRoom(hostNewRoom);
    }

    if (islevel === "2" && data.members) {
      participantsAll = data.members.map((participant) => ({
        isBanned: participant.isBanned,
        name: participant.name,
        audioID: participant.audioID,
        videoID: participant.videoID,
      }));
      updateParticipantsAll(participantsAll);

      participants = data.members.filter((participant) => !participant.isBanned);
      updateParticipants(participants);
      void showWaitingPictures(parameters as any); // the host gets a new list here, too
    }

    breakoutRooms = data.breakoutRooms || [];
    updateBreakoutRooms(breakoutRooms);

    if (data.status === "started" && (!breakOutRoomStarted || breakOutRoomEnded)) {
      breakOutRoomStarted = true;
      breakOutRoomEnded = false;
      updateBreakOutRoomStarted(true);
      updateBreakOutRoomEnded(false);
      // Bug 6 (v2): keep it in state, so the end of breakouts restores it even after re-renders.
      prevMeetingDisplayType = meetingDisplayType;
      updatePrevMeetingDisplayType?.(prevMeetingDisplayType);
      if (meetingDisplayType !== "all") {
        meetingDisplayType = "all";
        updateMeetingDisplayType("all");
      }
      // The page numbers mean something else from here on: the third page can be somebody else's group.
      if (parameters.currentUserPage !== 0) parameters.updateCurrentUserPage?.(0);
      await onScreenChanges({ changed: true, parameters });
      if (islevel === "2") {
        await rePort({ restart: true, parameters });
      } else {
        await openOwnRoomPage(parameters, breakoutRooms);
      }
    } else if (data.status === "ended") {
      breakOutRoomEnded = true;
      updateBreakOutRoomEnded(true);
      // The server forgets the host's group too. Kept, the next groups would begin with the host in the old one.
      updateHostNewRoom(-1);
      // A participant goes back to the main room's first page, not whichever main page is last.
      if (islevel !== "2" && parameters.currentUserPage !== 0) {
        parameters.updateCurrentUserPage?.(0);
      }
      if (prevMeetingDisplayType && meetingDisplayType !== prevMeetingDisplayType) {
        updateMeetingDisplayType(prevMeetingDisplayType);
      }
      if (data.endReason === "timer") {
        showAlert?.({ message: "Breakout rooms have ended: time is up", type: "info", duration: 5000 });
      }
      try {
        await onScreenChanges({ changed: true, parameters });
      } finally {
        resumeVoicesAfterGroups(parameters);
      }
      if (islevel === "2") {
        await rePort({ restart: true, parameters });
      }
    } else if (data.status == "started" && breakOutRoomStarted) {
      breakOutRoomStarted = true;
      breakOutRoomEnded = false;
      updateBreakOutRoomStarted(true);
      updateBreakOutRoomEnded(false);
      await onScreenChanges({ changed: true, parameters });
      if (islevel === "2") {
        await rePort({ restart: true, parameters });
      } else if (roomOf(breakoutRooms, parameters.member) !== previousMemberRoom) {
        // Moved to another room while the rooms run: follow them there.
        await openOwnRoomPage(parameters, breakoutRooms);
      }
    }
  } catch {
    // Handle error
  }
};
