import { Participant, Stream, ProcessConsumerTransportsAudioType, ProcessConsumerTransportsAudioParameters, Transport, BreakoutParticipant, EventType } from '../@types/types';
import { translatedVoiceOf } from '../methods/breakoutRoomsMethods/resumeVoicesAfterGroups';
import { setOriginalAudioElementSilenced } from './translationConsumerSwitch';
import { ownersOfSounds } from '../methods/breakoutRoomsMethods/soundOwner';

export interface ResumePauseAudioStreamsParameters extends ProcessConsumerTransportsAudioParameters {
  breakoutRooms: BreakoutParticipant[][];
  ref_participants: Participant[];
  allAudioStreams: (Stream | Participant)[];
  participants: Participant[];
  islevel: string;
  eventType: EventType;
  consumerTransports: Transport[];
  limitedBreakRoom: BreakoutParticipant[];
  hostNewRoom: number;
  member: string;
  updateLimitedBreakRoom: (limitedBreakRoom: BreakoutParticipant[]) => void;

  // mediasfu functions
  processConsumerTransportsAudio: ProcessConsumerTransportsAudioType;
  getUpdatedAllParams: () => ResumePauseAudioStreamsParameters;
  [key: string]: any;
}

export interface ResumePauseAudioStreamsOptions {
  breakRoom?: number;
  inBreakRoom?: boolean;
  parameters: ResumePauseAudioStreamsParameters;
}

// Export the type definition for the function
export type ResumePauseAudioStreamsType = (
  options: ResumePauseAudioStreamsOptions
) => Promise<void>;

/**
 * Resumes or pauses audio streams based on the provided options.
 *
 * @param {ResumePauseAudioStreamsOptions} options - The options for resuming or pausing audio streams.
 * @param {number} [options.breakRoom=-1] - The ID of the break room.
 * @param {boolean} [options.inBreakRoom=false] - Indicates if the participant is in a break room.
 * @param {ResumePauseAudioStreamsParameters} options.parameters - The parameters required for processing audio streams.
 *
 * @returns {Promise<void>} A promise that resolves when the audio streams have been processed.
 *
 * @throws Will log an error message if there is an issue processing the audio streams.
 *
 * @example
 * ```typescript
 * await resumePauseAudioStreams({
 *   breakRoom: 1,
 *   inBreakRoom: true,
 *   parameters: {
 *     // ...parameters here
 *   },
 * });
 * ```
 */

export const resumePauseAudioStreams = async ({
  breakRoom = -1,
  inBreakRoom = false,
  parameters,
}: ResumePauseAudioStreamsOptions): Promise<void> => {
  const { getUpdatedAllParams } = parameters;
  parameters = getUpdatedAllParams();

  const {
    breakoutRooms,
    ref_participants,
    allAudioStreams,
    participants,
    islevel,
    eventType,
    consumerTransports,
    hostNewRoom,
    member,
    updateLimitedBreakRoom,
    processConsumerTransportsAudio,
  } = parameters;

  let room: BreakoutParticipant[] = [];
  let currentStreams: (Stream | Participant)[] = [];
  // Determine the room based on breakout status
  if (inBreakRoom && breakRoom !== -1) {
    room = breakoutRooms[breakRoom];
  } else {
    // Whoever came in since the page was laid out is in the main room as well.
    const listed = new Set(ref_participants.map((participant) => participant.name));
    room = [...ref_participants, ...participants.filter((participant) => !listed.has(participant.name))]
    .filter((participant) =>
      !breakoutRooms
        .flat()
        .map((obj) => obj.name)
        .includes(participant!.name)
    )
    .map(({ name, breakRoom }) => ({ name, breakRoom }));
  
  }

  updateLimitedBreakRoom(room);

  try {
    let addHostAudio = false;

    if (islevel !== "2" && eventType === "conference") {
      const roomMember = breakoutRooms.find((r) =>
        r.find((p) => p.name === member)
      );
      let memberBreakRoom = -1;
      if (roomMember) {
        memberBreakRoom = breakoutRooms.indexOf(roomMember);
      }

      if (
        (inBreakRoom && breakRoom !== hostNewRoom) ||
        (!inBreakRoom && hostNewRoom !== -1 && hostNewRoom !== memberBreakRoom)
      ) {
        const host = participants.find((obj) => obj.islevel === "2");
        // Remove the host from the room
        room = room.filter((participant) => participant.name !== host?.name);
      } else {
        if (
          (inBreakRoom && breakRoom === hostNewRoom) ||
          (!inBreakRoom && hostNewRoom === -1) ||
          (!inBreakRoom &&
            hostNewRoom === memberBreakRoom &&
            memberBreakRoom !== -1)
        ) {
          addHostAudio = true;
        }
      }
    }

    // Muted people carry no sound id: they are found by the name kept with their sound. ref_participants is renewed only
    // when the page is laid out, so participants come first.
    const people = [...participants, ...ref_participants] as any[];
    const owners = ownersOfSounds(parameters, people);
    const ownerName = (stream: Stream | Participant) => {
      const id = stream.producerId || (stream as { audioID?: string | null }).audioID;
      return id ? (owners.get(id) ?? people.find((obj) => obj.audioID === id))?.name : undefined;
    };
    const inRoom = new Set(room.map((participant) => participant.name));
    currentStreams.push(...allAudioStreams.filter((stream) => inRoom.has(ownerName(stream) ?? "")));

    // If webinar, add the host audio stream if it is not in the currentStreams
    if (islevel !== "2" && (eventType === "webinar" || addHostAudio)) {
      const host = participants.find((obj) => obj.islevel === "2");
      const hostStream = allAudioStreams.find(
        (obj) => !!obj.producerId && !!host && ownerName(obj) === host.name
      );
      if (hostStream && !currentStreams.includes(hostStream)) {
        currentStreams.push(hostStream);
        if (!room.map((obj) => obj.name).includes(host?.name ?? "")) {
          room.push({ name: host?.name || "", breakRoom: -1 });
        }
        updateLimitedBreakRoom(room);
      }
    }

    // Whoever is heard through a translated voice stays heard through it. That voice belongs
    // to the group as its speaker does, and takes the place of the original. A translation mutes the original's player as
    // well, and one that ended while its speaker sat elsewhere left it muted: the player goes on and off with its connection.
    const heard = currentStreams.map((stream): Stream | Participant => {
      const id = stream.producerId || stream.audioID;
      const speaker = id ? owners.get(id) ?? people.find((one) => one.audioID === id) : undefined;
      if (!id || !speaker) return stream;
      const state = Array.from<any>(parameters.speakerTranslationStates?.values?.() ?? [])
        .find((one) => one?.speakerId === speaker.id || one?.speakerName === speaker.name);
      const voiceId = translatedVoiceOf(speaker, id, parameters)
        ?? (state?.originalProducerId ? translatedVoiceOf(speaker, state.originalProducerId, parameters) : undefined);
      const isOff = consumerTransports.some((one) => one.producerId === id && one.consumer?.paused);
      if (voiceId || isOff) setOriginalAudioElementSilenced(id, !!voiceId);
      return voiceId ? ({ producerId: voiceId } as Stream) : stream;
    });

    await processConsumerTransportsAudio({
      consumerTransports,
      lStreams: heard,
      parameters,
    });
  } catch (error) {
    console.log('Error in resumePauseAudioStreams:', error);
  }
};
