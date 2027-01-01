/**
 * A microphone, camera or screen is shown as on only when it was really sent.
 *
 * `createSendTransport` and `connectSendTransport` resolve with `false` when nothing was sent. Nothing else counts as a
 * failure, so a function that an app brings itself works as before.
 */
export type SendKind = 'audio' | 'video' | 'screen';

const MESSAGES: Record<SendKind, string> = {
  audio: 'Your microphone could not be turned on. Please try again.',
  video: 'Your camera could not be turned on. Please try again.',
  screen: 'Your screen could not be shared. Please try again.',
};

/** The room as it is now, not as it was when the button was pressed. */
export const live = (parameters: any): any => parameters.getCurrentParams?.() ?? parameters.getUpdatedAllParams?.() ?? parameters;

export const deviceOf = (parameters: any): any => live(parameters).device;

/** The demo mode without a server (`useLocalUIMode`): there is never a device, and nothing is sent. */
export const isDemo = (parameters: any): boolean => live(parameters).localUIMode === true;

const trackOf = (parameters: any, kind: string): MediaStreamTrack | undefined => {
  if (kind === 'audio') return parameters.audioParams?.track;
  if (kind === 'video') return parameters.videoParams?.track;
  if (kind === 'screen') return parameters.localStreamScreen?.getVideoTracks?.()[0];
  return undefined;
};

/** The person left, or turned it on once more: this capture is no longer wanted. */
export const isGivenUp = (track?: MediaStreamTrack | null): boolean => track?.readyState === 'ended';

/**
 * The device is there once the join is finished. Somebody who turns the microphone on before that is not forgotten: this
 * waits for it, for 30 seconds at most, and no longer than the capture is wanted.
 */
export const waitForDevice = async (parameters: any, kind: string, track = trackOf(parameters, kind)): Promise<any> => {
  let device = deviceOf(parameters);
  if (device || isDemo(parameters) || !(parameters.getCurrentParams || parameters.getUpdatedAllParams)) return device;
  for (let wait = 0; !device && wait < 300 && !isGivenUp(track); wait += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    device = deviceOf(parameters);
  }
  return isGivenUp(track) ? undefined : device;
};

export const wasSent = async (sending: Promise<unknown>): Promise<boolean> => (await sending) !== false;

/** Nothing was sent: the capture goes off, so that no light stays on, and the person is told once. */
export const notSent = ({ kind, track, stream, told, stop = true, showAlert }: {
  kind: SendKind;
  track?: MediaStreamTrack | null;
  stream?: MediaStream | null;
  told?: boolean;
  stop?: boolean;
  showAlert?: (alert: { message: string; type: 'danger'; duration: number }) => void;
}): void => {
  if (track) {
    stream?.removeTrack(track);
    if (stop) track.stop();
  }
  if (!told) showAlert?.({ message: MESSAGES[kind], type: 'danger', duration: 4000 });
};

/**
 * A camera can end without the button: it was unplugged, its permission was withdrawn, or another app took it. It is then
 * switched off for everybody, as the button does, and its owner is told. Our own `stop()` raises no "ended".
 */
export const watchCamera = ({ camera, parameters, wait = 300 }: {
  camera?: MediaStreamTrack | null;
  parameters: any;
  /** A change of camera in the same moment settles first. */
  wait?: number;
}): void => {
  camera?.addEventListener?.('ended', () => {
    setTimeout(async () => {
      const room = live(parameters);
      // Off already, or another camera in its place: nothing to do.
      if (!room.videoAlreadyOn || room.localStreamVideo?.getVideoTracks?.()[0] !== camera) return;
      room.updateVideoAlreadyOn(false);
      await room.disconnectSendTransportVideo?.({ parameters: { ...room, videoAlreadyOn: false } });
      room.showAlert?.({ message: 'Your camera was disconnected. Check it, then turn it on again.', type: 'danger', duration: 5000 });
    }, wait);
  }, { once: true });
};
