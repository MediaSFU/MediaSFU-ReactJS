/**
 * Pictures that are received while no participant carries their id yet: the picture came before the list of participants.
 * Only the connection is remembered, so a camera that is turned off or a person who leaves meanwhile is forgotten with it.
 */
const waiting = new WeakSet<object>();

type Live = Record<string, any>;
type Source = { getUpdatedAllParams: () => Live };
type Entry = { producerId?: string };

const isListed = (id: string, live: Live): boolean =>
  [live.allVideoStreams, live.oldAllStreams, live.remoteScreenStream].some((list) => Array.isArray(list) && list.some((one: Entry) => one?.producerId === id));

/** Who sends this picture, as the list says now: somebody in the room, with the camera or the screen on. */
const senderOf = (id: string, live: Live): { name?: string } | undefined =>
  (live.participants || []).find((one: Live) => !one.isBanned && (one.videoID === id || (one.ScreenID === id && one.ScreenOn)));

/** After a picture has started: if the page has no place for it yet, it waits for the list. */
export const notePicture = (producerId: string, consumer: object, parameters: Source): void => {
  try {
    if (isListed(producerId, parameters.getUpdatedAllParams())) return;
    waiting.add(consumer);
    void showWaitingPictures(parameters); // the list may have come while the picture was being started
  } catch {
    // The room is gone.
  }
};

/** Whenever a list of participants has been stored: the pictures whose sender it names are shown the usual way. */
export const showWaitingPictures = async (parameters: Source): Promise<void> => {
  try {
    const transports: Live[] = parameters.getUpdatedAllParams().consumerTransports || [];
    for (const { producerId, consumer, socket_ } of transports) {
      if (!consumer || !waiting.has(consumer)) continue;
      const live = parameters.getUpdatedAllParams();
      if (consumer.closed || isListed(producerId, live)) {
        waiting.delete(consumer);
        continue;
      }
      const sender = senderOf(producerId, live);
      if (!sender || sender.name === live.member || typeof live.consumerResume !== "function") continue;
      waiting.delete(consumer); // before the first wait: the next list must not show it twice
      await live.consumerResume({ track: consumer.track, kind: "video", remoteProducerId: producerId, params: { kind: "video" }, parameters: live, nsock: socket_, consumer });
    }
  } catch (error) {
    console.log("showWaitingPictures error", error);
  }
};
