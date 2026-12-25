/**
 * Opens the microphone or camera the person chose.
 *
 * Browsers open the usual device when another one is only named ("deviceId: id"), so it is asked for exactly that one
 * first. If it is gone, or cannot be opened, the request goes out as it was given. React Native is asked as before.
 */
export const openChosenDevice = async (
  kind: 'audio' | 'video',
  constraints: MediaStreamConstraints,
  open: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
): Promise<MediaStream> => {
  const wanted = constraints[kind];
  const id = typeof wanted === 'object' ? wanted.deviceId : undefined;
  const native = typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
  if (typeof id === 'string' && id && !native) {
    try {
      return await open({ ...constraints, [kind]: { ...(wanted as MediaTrackConstraints), deviceId: { exact: id } } });
    } catch (error) {
      // Whoever says no is not asked twice.
      if ((error as { name?: string } | null)?.name === 'NotAllowedError') throw error;
    }
  }
  return open(constraints);
};
