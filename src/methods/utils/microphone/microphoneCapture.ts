import { openChosenDevice } from '../openChosenDevice';

/**
 * Every microphone capture of the SDK goes through here, so that a microphone that stands still can be let go and taken again.
 */

/** The microphones the SDK took itself. Sound that an app publishes from elsewhere is never replaced by a microphone. */
const ownMicrophones = new WeakSet<MediaStreamTrack>();
/** Microphones that stopped delivering. The browser may still call them "live". */
const brokenMicrophones = new WeakSet<MediaStreamTrack>();

export const isOwnMicrophone = (track?: MediaStreamTrack | null): boolean => Boolean(track && ownMicrophones.has(track));
export const markBroken = (track?: MediaStreamTrack | null): void => { if (track) brokenMicrophones.add(track); };
/** False for a track that ended, or that is "live" but delivers nothing. */
export const isUsableMicrophone = (track?: MediaStreamTrack | null): boolean =>
  Boolean(track && track.readyState !== 'ended' && !brokenMicrophones.has(track));

/** Safari, and every browser on an iPhone or iPad: they share one capture unit for all microphone tracks of a page. */
export const isWebKit = (agent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent ?? ''): boolean =>
  /AppleWebKit/.test(agent) && !/\b(Chrome|Chromium|Edg|OPR|SamsungBrowser)\//.test(agent);

/** Tells an iPhone or iPad that this page talks and listens. An app that chose a type itself keeps it. */
export const prepareAudioSession = (): void => {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session?.type === 'auto') session.type = 'play-and-record';
  } catch {
    // Not every version allows it, and the microphone works without it.
  }
};

/** After the call: the page plays sound as any other page again. */
export const releaseAudioSession = (): void => {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session?.type === 'play-and-record') session.type = 'auto';
  } catch {
    // As above.
  }
};

export type MediaDevicesLike = Pick<MediaDevices, 'getUserMedia'>;

export const captureMicrophone = async (devices: MediaDevicesLike, constraints: MediaStreamConstraints): Promise<MediaStream> => {
  prepareAudioSession();
  const stream = await openChosenDevice('audio', constraints, (asked) => devices.getUserMedia(asked));
  stream.getAudioTracks?.().forEach((track) => ownMicrophones.add(track));
  return stream;
};

/** The parts of a room that hold the microphone. */
export interface MicrophoneHolders {
  localStream?: MediaStream | null;
  localStreamAudio?: MediaStream | null;
  audioProducer?: { track?: MediaStreamTrack | null } | null;
  localAudioProducer?: { track?: MediaStreamTrack | null } | null;
}

/** All microphone tracks of the room, each once. */
export const microphoneTracks = (room: MicrophoneHolders): MediaStreamTrack[] => {
  const all = [
    ...(room.localStream?.getAudioTracks?.() ?? []),
    ...(room.localStreamAudio?.getAudioTracks?.() ?? []),
    room.audioProducer?.track,
    room.localAudioProducer?.track,
  ].filter((track): track is MediaStreamTrack => Boolean(track));
  return all.filter((track, index) => all.indexOf(track) === index);
};

/** Lets the microphone go completely. While one old track is open, WebKit hands out the same stuck source again. */
export const releaseMicrophone = (room: MicrophoneHolders): void => {
  microphoneTracks(room).forEach((track) => {
    if (ownMicrophones.has(track)) track.stop();
  });
};

/** Which microphone it was, and how its sound is treated. Unknown values stay with the browser. */
export const microphoneConstraints = (track?: MediaStreamTrack | null, device = true): MediaTrackConstraints => {
  const asked = track?.getConstraints?.() ?? {};
  const used = track?.getSettings?.() ?? {};
  const keep: MediaTrackConstraints = {};
  for (const key of ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const) {
    const value = asked[key] ?? used[key];
    if (value !== undefined) keep[key] = value;
  }
  // Not `exact` here: a headset that is gone must not leave the person without any microphone. Chrome opens the usual one
  // for an ideal, so there `captureMicrophone` asks for exactly this one first.
  if (device && used.deviceId) keep.deviceId = isWebKit() ? { ideal: used.deviceId } : used.deviceId;
  return keep;
};
