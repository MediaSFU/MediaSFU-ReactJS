import type { Participant } from "../../@types/types";

type Live = Record<string, any>;
type Voices = Record<string, Record<string, string>>;

/** A translated voice has an id of its own and is kept under its speaker's name: it is never the speaker's own sound. */
const isVoiceSound = (consumer: Live | undefined): boolean => consumer?.appData?.type === "translation" || !!consumer?.appData?.isTranslation;

const voiceIds = (live: Live): Set<string> =>
  new Set<string>([...(live.activeTranslationProducerIds || []), ...Object.values((live.translationProducerMap || {}) as Voices).flatMap((voices) => Object.values(voices || {}))]);

export const isTranslatedVoice = (producerId: string, live: Live): boolean =>
  voiceIds(live).has(producerId) || ((live.consumerTransports || []) as Live[]).some((one) => one.producerId === producerId && isVoiceSound(one.consumer));

/** Names learned from an id that came after the sound; the page itself keeps a name only when it knew it at once. */
const learned = new WeakMap<object, string>();

/**
 * Whose microphone each received sound is. A muted person carries no sound id, and after a change of the microphone it can
 * be an old one, so the name kept with the sound counts as well. Left out: translated voices, and sounds of nobody known
 * (yet). One walk through everything: in a big room this must not be asked person by person.
 */
export const ownersOfSounds = (live: Live, people: Participant[] = live.participants || []): Map<string, Participant> => {
  const byId = new Map<string, Participant>(), byName = new Map<string, Participant>(), names = new Map<string, string>(), owners = new Map<string, Participant>();
  people.forEach((person) => {
    if (person.audioID && !byId.has(person.audioID)) byId.set(person.audioID, person);
    if (person.name && !byName.has(person.name)) byName.set(person.name, person);
  });
  ((live.audStreamNames || []) as { producerId?: string; name?: string }[]).forEach((one) => {
    if (one.producerId && one.name && !names.has(one.producerId)) names.set(one.producerId, one.name);
  });
  const voices = voiceIds(live);
  ((live.consumerTransports || []) as Live[]).forEach(({ producerId, consumer }) => {
    if (!producerId || !consumer || consumer.kind !== "audio" || consumer.closed) return;
    const carrier = byId.get(producerId);
    if (carrier) learned.set(consumer, carrier.name);
    const owner = carrier ?? (voices.has(producerId) || isVoiceSound(consumer) ? undefined : byName.get(learned.get(consumer) ?? names.get(producerId) ?? ""));
    if (owner) owners.set(producerId, owner);
  });
  return owners;
};

/** Nobody was ever named for this sound, so it is not somebody who has left or was removed. */
export const isNameless = (producerId: string, consumer: object, live: Live): boolean =>
  !learned.has(consumer) && !((live.audStreamNames || []) as { producerId?: string; name?: string }[]).some((one) => one.producerId === producerId && one.name);

export const ownerOfSound = (producerId: string | null | undefined, live: Live, people?: Participant[]): Participant | undefined =>
  producerId ? ownersOfSounds(live, people).get(producerId) ?? (people ?? live.participants ?? []).find((person: Participant) => person.audioID === producerId) : undefined;

/**
 * While groups run: this person belongs to those the listener hears now. Somebody who came into the main room after its
 * list was made is in none of the groups: for a listener who is on a page of the main room they are there.
 */
export const isInShownGroup = (person: Participant, live: Live): boolean => {
  const shown = (live.limitedBreakRoom || []) as { name?: string }[];
  if (shown.some((one) => one.name === person.name)) return true;
  const inGroups = new Set(((live.breakoutRooms || []) as { name?: string }[][]).flat().map((one) => one.name));
  const host = ((live.participants || []) as Participant[]).find((one) => one.islevel === "2")?.name;
  const onMainPage = (live.currentUserPage ?? 0) < (live.mainRoomsLength ?? 1) && !shown.some((one) => one.name !== host && inGroups.has(one.name));
  return onMainPage && person.islevel !== "2" && !inGroups.has(person.name);
};

/** While groups run: this person is not in the group this listener is in now. Asked when a late answer of the server arrives. */
export const sitsElsewhere = (producerId: string | null | undefined, parameters: Live): boolean => {
  const live: Live = parameters.getUpdatedAllParams?.() ?? parameters;
  if (!live.breakOutRoomStarted || live.breakOutRoomEnded || !Array.isArray(live.limitedBreakRoom)) return false;
  const owner = ownerOfSound(producerId, live);
  return !!owner && owner.islevel !== "2" && !isInShownGroup(owner, live);
};
