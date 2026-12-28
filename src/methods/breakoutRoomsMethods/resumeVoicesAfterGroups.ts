import { Participant, Transport } from "../../@types/types";
import { isSpeakerInMyBreakoutRoom, setOriginalAudioElementSilenced } from "../../consumers/translationConsumerSwitch";
import { isTranslatedVoice, ownerOfSound, soundIdsOf } from "./soundOwner";
import { getLocallyPausedProducerIds } from "../utils/headless/sessionExtras";

type Live = Record<string, any>;
type Source = { getUpdatedAllParams: () => Live };
type ListenerChoice = { speakerId?: string; wantOriginal?: boolean; language?: string | null; preferredLanguage?: string | null };
type SpeakerState = { speakerId?: string; speakerName?: string; originalProducerId?: string; outputLanguage?: string | null };

const soundOf = (live: Live, producerId?: string): Transport | undefined =>
  ((live.consumerTransports || []) as Transport[]).find(
    (transport) => transport.producerId === producerId && transport.consumer?.kind === "audio" && !transport.consumer.closed
  );

/**
 * The translated voice this listener hears instead of a person's original; none when they chose the original.
 * Never two languages of one person at once: the listener's own choice comes first, then the speaker's language.
 */
export const translatedVoiceOf = (person: Participant, originalId: string, live: Live): string | undefined => {
  const voices = (Object.entries(live.translationProducerMap?.[originalId] || {}) as [string, string][])
    .filter(([, voiceId]) => live.activeTranslationProducerIds?.has(voiceId) && soundOf(live, voiceId));
  if (!voices.length) return undefined;
  // A choice is kept under the speaker's id or name.
  const choices: [string, ListenerChoice][] = [
    ...Array.from<[string, ListenerChoice]>(live.listenerTranslationPreferences?.perSpeaker?.entries?.() ?? []),
    ...Array.from<[string, ListenerChoice]>(live.listenerTranslationOverrides?.entries?.() ?? []),
  ];
  const isSpeaker = (value?: string) => !!value && (value === person.name || value === person.id);
  const choice = choices.find(([key, one]) => isSpeaker(key) || isSpeaker(one?.speakerId))?.[1];
  if (choice?.wantOriginal) return undefined;

  const states: SpeakerState[] = Array.from(live.speakerTranslationStates?.values?.() ?? []);
  const state = states.find((one) => one?.originalProducerId === originalId || isSpeaker(one?.speakerId) || isSpeaker(one?.speakerName));
  const inLanguage = (language?: string | null) =>
    language ? voices.find(([one]) => one.toLowerCase() === language.toLowerCase())?.[1] : undefined;
  return inLanguage(choice?.language ?? choice?.preferredLanguage)
    ?? inLanguage(live.listenerTranslationPreferences?.globalLanguage)
    ?? inLanguage(state?.outputLanguage)
    ?? voices[voices.length - 1][1]; // the newest
};

/** Everybody present (or only `name`) whom this listener has not silenced: each original id with the translated voice in its place. */
const everybody = (live: Live, name?: string): Map<string, string | undefined> => {
  const silenced = new Set(getLocallyPausedProducerIds());
  const all = new Map<string, string | undefined>();
  ((live.participants || []) as Participant[]).filter((person) => !person.isBanned && (!name || person.name === name)).forEach((person) => {
    [...soundIdsOf(person, live), person.ScreenAudioID].forEach((id) => {
      if (id && soundOf(live, id) && !silenced.has(id)) all.set(id, translatedVoiceOf(person, id, live));
    });
  });
  return all;
};

const groupsRun = (live: Live) => !!live.breakOutRoomStarted && !live.breakOutRoomEnded;

const turnOff = (transport?: Transport) => {
  if (!transport || transport.consumer.paused) return;
  transport.consumer.pause();
  transport.socket_.emit("consumer-pause", { serverConsumerId: transport.serverConsumerTransportId }, () => {});
};

/** The server is asked first. `stillWanted` is asked again when it answers: much can happen in between. */
const turnOn = (transport: Transport | undefined, stillWanted: () => boolean, done?: (on: boolean) => void) => {
  if (!transport) return;
  if (!transport.consumer.paused) {
    done?.(true);
    return;
  }
  transport.socket_.emit(
    "consumer-resume",
    { serverConsumerId: transport.serverConsumerTransportId },
    (answer?: { resumed?: boolean }) => {
      if (transport.consumer.closed || !stillWanted()) return;
      if (answer?.resumed) transport.consumer.resume();
      done?.(!!answer?.resumed);
    }
  );
};

const playOriginal = (id: string) => (on: boolean) => {
  if (on) setOriginalAudioElementSilenced(id, false);
};

/**
 * When separate groups end, everybody is heard again. During the groups the voices of the other
 * groups are paused, and nothing else turns them back on: the page's layout resumes pictures only.
 *
 * With a translated voice, that one comes back and its original goes off once it is on; if the server refuses, or hasn't
 * answered after two seconds, the original stays or comes back. A translation mutes the original's player too, and one
 * that ended during the groups left it muted, so the player goes on and off with its connection. Left alone: people who are gone, removed or silenced by this listener. Where the
 * host was does not matter any more. Somebody muted is turned on as
 * well, when this page knows which sound is theirs; else as soon as they unmute: see `resumeVoiceAfterUnmute`.
 */
export const resumeVoicesAfterGroups = (
  parameters: Source,
  looks: number[] = [150, 1000],
  unanswered: Set<string> = new Set(), // translated voices the server was asked for, kept over all looks
  name?: string // only this person, who has just unmuted; while groups run, only somebody of the listener's own group
): void => {
  const mayHear = (now: Live) => !groupsRun(now) || (!!name && isSpeakerInMyBreakoutRoom(name, now as any));
  const live = parameters.getUpdatedAllParams();
  if (!name && !mayHear(live)) return; // the next groups have started

  // Asked again at the server's answer. null: this person is not to be heard any more.
  const voiceNow = (id: string) => {
    const now = parameters.getUpdatedAllParams();
    const all = everybody(now, name);
    return !mayHear(now) || !all.has(id) ? null : all.get(id);
  };
  if (mayHear(live)) everybody(live, name).forEach((voiceId, id) => {
    if (!voiceId) {
      turnOn(soundOf(live, id), () => voiceNow(id) === undefined, playOriginal(id));
      return;
    }
    const voice = soundOf(live, voiceId);
    const originalInstead = () => {
      const wanted = () => voiceNow(id) !== null && voice?.consumer.paused !== false; // the voice may be on by now
      if (wanted()) turnOn(soundOf(live, id), wanted, playOriginal(id));
    };
    if (voice?.consumer.paused && !unanswered.has(voiceId)) {
      unanswered.add(voiceId);
      setTimeout(() => {
        if (unanswered.delete(voiceId)) originalInstead();
      }, 2000);
    }
    turnOn(voice, () => voiceNow(id) === voiceId, (on) => {
      unanswered.delete(voiceId);
      if (on) {
        turnOff(soundOf(live, id));
        setOriginalAudioElementSilenced(id, true);
      } else originalInstead();
    });
  });

  // A change of the page that began before the end pauses people about 100 ms later: look again.
  if (looks.length) {
    setTimeout(() => {
      try {
        resumeVoicesAfterGroups(parameters, looks.slice(1), unanswered, name);
      } catch {
        // The room is gone.
      }
    }, looks[0]);
  }
};

/**
 * Somebody unmutes in a room that has or had separate groups. A muted person has no sound id, and whoever joined while
 * they were muted does not know which sound is theirs: it is off until now. The id may come a moment after the message:
 * it is looked for again. While groups run only somebody of the listener's own group is turned on. A room without
 * groups is left alone.
 */
export const resumeVoiceAfterUnmute = (name: string, parameters: Source): void => {
  try {
    const live = parameters.getUpdatedAllParams();
    if (name && (live.breakOutRoomStarted || live.breakOutRoomEnded)) resumeVoicesAfterGroups(parameters, [150, 1000, 2000], new Set(), name);
  } catch {
    // The room is gone.
  }
};

/**
 * A new sound arrives in a room that has or had separate groups: a microphone turned on for the first time or changed,
 * or somebody who has just joined. While groups run it is on only for the group of its owner, and off as long as the
 * owner is not known: the participants often come a moment after the sound.
 */
export const settleNewSound = (producerId: string, parameters: Source, looks: number[] = [0, 150, 250, 500, 1000, 1500]): void => {
  try {
    const live = parameters.getUpdatedAllParams();
    const isScreen = ((live.participants || []) as Participant[]).some((person) => person.ScreenAudioID === producerId);
    if (isScreen || isTranslatedVoice(producerId, live)) return;
    const owner = ownerOfSound(producerId, live); // also remembers the name, for groups that begin later
    if (!live.breakOutRoomStarted && !live.breakOutRoomEnded) {
      // No groups: nothing to do.
    } else if (groupsRun(live) && !(owner && isSpeakerInMyBreakoutRoom(owner.name, live as any))) turnOff(soundOf(live, producerId));
    else if (owner) resumeVoicesAfterGroups(parameters, [], new Set(), owner.name);
    else if (!getLocallyPausedProducerIds().includes(producerId)) {
      turnOn(soundOf(live, producerId), () => !groupsRun(parameters.getUpdatedAllParams()));
    }
    if (looks.length > 1) setTimeout(() => settleNewSound(producerId, parameters, looks.slice(1)), looks[1]);
  } catch {
    // The room is gone.
  }
};
