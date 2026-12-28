import { Participant, Transport } from "../../@types/types";
import { hasTranslatedVoice, isSpeakerInMyBreakoutRoom, setOriginalAudioElementSilenced } from "../../consumers/translationConsumerSwitch";
import { isInShownGroup, isNameless, isTranslatedVoice, ownerOfSound, ownersOfSounds } from "./soundOwner";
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
  const add = (person: Participant, id: string) => {
    if (!person.isBanned && (!name || person.name === name) && !silenced.has(id)) all.set(id, translatedVoiceOf(person, id, live));
  };
  ownersOfSounds(live).forEach(add);
  ((live.participants || []) as Participant[]).forEach((person) => {
    if (person.ScreenAudioID && soundOf(live, person.ScreenAudioID)) add(person, person.ScreenAudioID);
  });
  return all;
};

/** The same for one sound: null when it is not to be heard. Asked at every answer of the server. */
const voiceFor = (id: string, live: Live, name?: string): string | null | undefined => {
  const person = ownerOfSound(id, live) ?? ((live.participants || []) as Participant[]).find((one) => one.ScreenAudioID === id);
  if (!person || person.isBanned || (name && person.name !== name) || getLocallyPausedProducerIds().includes(id)) return null;
  return translatedVoiceOf(person, id, live);
};

const groupsRun = (live: Live) => !!live.breakOutRoomStarted && !live.breakOutRoomEnded;

const isInMyGroup = (name: string, live: Live): boolean => {
  const person = ((live.participants || []) as Participant[]).find((one) => one.name === name);
  return isSpeakerInMyBreakoutRoom(name, live as any) || (!!person && isInShownGroup(person, live));
};

/** After the groups: a sound of nobody ever named that nothing else keeps off, neither a translation nor this listener. */
const isFreeOfGroups = (sound: Transport, live: Live): boolean =>
  !groupsRun(live) && sound.consumer.kind === "audio" && !sound.consumer.closed &&
  !ownerOfSound(sound.producerId, live) && isNameless(sound.producerId, sound.consumer, live) &&
  !((live.participants || []) as Participant[]).some((person) => person.ScreenAudioID === sound.producerId) &&
  !isTranslatedVoice(sound.producerId, live) && !hasTranslatedVoice(sound.producerId, live.translationProducerMap, live.activeTranslationProducerIds) &&
  !getLocallyPausedProducerIds().includes(sound.producerId);

/** New sounds that were turned off here because their owner wasn't known or sits in another group. */
const heldByGroups = new WeakSet<object>();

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
  const mayHear = (now: Live) => !groupsRun(now) || (!!name && isInMyGroup(name, now));
  const live = parameters.getUpdatedAllParams();
  if (!name && !mayHear(live)) return; // the next groups have started

  // Asked again at the server's answer. null: this person is not to be heard any more.
  const voiceNow = (id: string) => {
    const now = parameters.getUpdatedAllParams();
    return mayHear(now) ? voiceFor(id, now, name) : null;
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

  // Sounds that nobody was ever named for: the groups held them back, and without groups they are heard.
  if (!name) ((live.consumerTransports || []) as Transport[]).forEach((sound) => {
    if (sound.consumer?.paused && isFreeOfGroups(sound, live)) turnOn(sound, () => isFreeOfGroups(sound, parameters.getUpdatedAllParams()));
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
export const settleNewSound = (producerId: string, parameters: Source, looks: number[] = [0, 150, 250, 500, 1000, 1500, 3000, 6000]): void => {
  try {
    const live = parameters.getUpdatedAllParams();
    const isScreen = ((live.participants || []) as Participant[]).some((person) => person.ScreenAudioID === producerId);
    if (isScreen || isTranslatedVoice(producerId, live)) return;
    const owner = ownerOfSound(producerId, live); // also remembers the name, for groups that begin later
    const sound = soundOf(live, producerId);
    // Its translated voice is on the way: the original has been paused for it just now, and stays so.
    const waitsForVoice = !!hasTranslatedVoice(producerId, live.translationProducerMap, live.activeTranslationProducerIds) && !(owner && translatedVoiceOf(owner, producerId, live));
    if (sound && groupsRun(live)) {
      if (!owner || !isInMyGroup(owner.name, live)) {
        heldByGroups.add(sound.consumer);
        turnOff(sound);
      } else if (!waitsForVoice) resumeVoicesAfterGroups(parameters, [], new Set(), owner.name);
    } else if (sound && live.breakOutRoomEnded && heldByGroups.has(sound.consumer) && !waitsForVoice) {
      if (owner) resumeVoicesAfterGroups(parameters, [], new Set(), owner.name);
      else if (isFreeOfGroups(sound, live)) turnOn(sound, () => isFreeOfGroups(sound, parameters.getUpdatedAllParams()));
    }
    if (looks.length > 1) setTimeout(() => settleNewSound(producerId, parameters, looks.slice(1)), looks[1]);
  } catch {
    // The room is gone.
  }
};
