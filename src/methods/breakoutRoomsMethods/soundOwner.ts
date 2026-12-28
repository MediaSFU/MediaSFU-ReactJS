import type { Participant } from "../../@types/types";

type Live = Record<string, any>;

/** A translated voice has an id of its own and is kept under its speaker's name: it is never the speaker's own sound. */
const isTranslatedVoice = (producerId: string, live: Live): boolean =>
  !!live.activeTranslationProducerIds?.has?.(producerId) ||
  Object.values((live.translationProducerMap || {}) as Record<string, Record<string, string>>).some((voices) => Object.values(voices || {}).includes(producerId)) ||
  ((live.consumerTransports || []) as Live[]).some(
    (one) => one.producerId === producerId && (one.consumer?.appData?.type === "translation" || one.consumer?.appData?.isTranslation)
  );

/** Names learned from an id that came after the sound; the page itself keeps a name only when it knew it at once. */
const learned = new WeakMap<object, string>();

/**
 * Whose microphone a received sound is. A muted person carries no sound id, and after a change of the microphone it can be
 * an old one, so the name kept with the sound counts as well. undefined: a translated voice, or nobody known (yet).
 */
export const ownerOfSound = (producerId: string | null | undefined, live: Live, people: Participant[] = live.participants || []): Participant | undefined => {
  if (!producerId) return undefined;
  const sound = ((live.consumerTransports || []) as Live[]).find((one) => one.producerId === producerId)?.consumer;
  const byId = people.find((person) => person.audioID === producerId);
  if (byId && sound) learned.set(sound, byId.name);
  if (byId || isTranslatedVoice(producerId, live)) return byId;
  const name = (sound && learned.get(sound)) ?? ((live.audStreamNames || []) as { producerId?: string; name?: string }[]).find((one) => one.producerId === producerId && one.name)?.name;
  return name ? people.find((person) => person.name === name) : undefined;
};

/** Every sound of a person's microphone this page knows: the one they carry, and those that are theirs by name. */
export const soundIdsOf = (person: Participant, live: Live, people?: Participant[]): string[] => {
  const kept = ((live.consumerTransports || []) as Live[])
    .filter((one) => one.consumer?.kind === "audio" && !one.consumer.closed && ownerOfSound(one.producerId, live, people)?.name === person.name)
    .map((one) => one.producerId as string);
  return Array.from(new Set([person.audioID, ...kept].filter((id): id is string => !!id)));
};

/** While groups run: this person is not in the group this listener is in now. Asked when a late answer of the server arrives. */
export const sitsElsewhere = (producerId: string | null | undefined, parameters: Live): boolean => {
  const live: Live = parameters.getUpdatedAllParams?.() ?? parameters;
  if (!live.breakOutRoomStarted || live.breakOutRoomEnded || !Array.isArray(live.limitedBreakRoom)) return false;
  const owner = ownerOfSound(producerId, live);
  return !!owner && owner.islevel !== "2" && !live.limitedBreakRoom.some((person: { name?: string }) => person.name === owner.name);
};

export { isTranslatedVoice };
