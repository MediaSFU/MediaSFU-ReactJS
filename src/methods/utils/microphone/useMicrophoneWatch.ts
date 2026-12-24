import { useCallback, useEffect, useRef, useState } from 'react';
import { releaseAudioSession } from './microphoneCapture';
import { MicrophoneEvent, MicrophoneRoom, MicrophoneWatch, watchMicrophone } from './microphoneWatch';

export interface UseMicrophoneWatchOptions {
  /** True while the person is in the room. */
  active: boolean;
  /** The room as it is now. */
  getRoom: () => unknown;
  onEvent?: (event: MicrophoneEvent) => void;
  showAlert?: (alert: { message: string; type: 'success' | 'danger'; duration?: number }) => void;
}

/** What the person should know now, or null when all is well. */
export type MicrophoneNoticeKind = 'failed' | 'interrupted' | 'restarting' | null;

/** How long a phone call or another app may hold the microphone before the person is told. */
const HELD_MS = 8000;

export function useMicrophoneWatch({ active, getRoom, onEvent, showAlert }: UseMicrophoneWatchOptions) {
  const [notice, setNotice] = useState<MicrophoneNoticeKind>(null);
  const now = useRef({ getRoom, onEvent, showAlert });
  now.current = { getRoom, onEvent, showAlert };
  const watch = useRef<MicrophoneWatch | null>(null);

  useEffect(() => {
    if (!active) return undefined;
    let held: ReturnType<typeof setTimeout> | undefined;
    let byTap = false;
    const mine = watchMicrophone({
      getRoom: () => now.current.getRoom() as MicrophoneRoom,
      onEvent: (event) => {
        clearTimeout(held);
        if (event.state === 'interrupted') held = setTimeout(() => setNotice('interrupted'), HELD_MS);
        else if (event.state === 'failed') setNotice('failed');
        else if (event.state === 'restarting') { byTap = event.cause === 'request'; if (byTap) setNotice('restarting'); } else setNotice(null);
        if (event.state === 'recovered') {
          now.current.showAlert?.({ message: 'Your microphone had stopped. It works again.', type: 'success', duration: 4000 });
        }
        now.current.onEvent?.(event);
      },
    });
    watch.current = mine;
    return () => {
      clearTimeout(held);
      mine.stop();
      watch.current = null;
      setNotice(null);
      releaseAudioSession();
    };
  }, [active]);

  const restart = useCallback(async () => (watch.current ? watch.current.restart() : false), []);
  return { notice, restart };
}
