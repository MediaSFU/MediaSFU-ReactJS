import React, { useEffect, useRef, useState } from 'react';

/** A part of the room whose code loads when it is needed. */
export type LaterPart<P> = React.FC<P> & {
  /** Fetches the code without showing anything. */
  preload: () => Promise<unknown>;
};

const RETRY_AFTER_MS = [600, 2500];

/**
 * Keeps a window out of the first download. It loads when it is first shown and stays mounted from then on, as before.
 * A failed download is tried again twice; then the window says so and offers one more try, and the room goes on.
 *
 * @param load The import, for example `() => import('./MenuModal').then((m) => m.MenuModal)`.
 * @param isShown For a part that is always in the page and shows itself by an option: true once it is to be seen.
 */
export function laterPart<P extends object>(
  load: () => Promise<React.ComponentType<P>>,
  isShown: (props: P) => boolean = () => true,
): LaterPart<P> {
  let loaded: React.ComponentType<P> | undefined;
  let loading: Promise<React.ComponentType<P>> | undefined;

  const get = (): Promise<React.ComponentType<P>> => {
    const attempt = (tries: number): Promise<React.ComponentType<P>> =>
      load().catch((error: unknown) => {
        if (tries >= RETRY_AFTER_MS.length) throw error;
        return new Promise<void>((resolve) => {
          setTimeout(resolve, RETRY_AFTER_MS[tries]);
        }).then(() => attempt(tries + 1));
      });
    loading ??= attempt(0).then(
      (part) => {
        loaded = part;
        return part;
      },
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    );
    return loading;
  };

  const Part: React.FC<P> = (props) => {
    const wanted = useRef(false);
    wanted.current = wanted.current || isShown(props);
    const [failed, setFailed] = useState(false);
    const [, redraw] = useState(0);
    const needed = wanted.current && !loaded && !failed;

    useEffect(() => {
      if (!needed) return undefined;
      let here = true;
      get().then(
        () => here && redraw((count) => count + 1),
        (error: unknown) => {
          console.error('[MediaSFU] A part of the room could not be loaded.', error);
          if (here) setFailed(true);
        },
      );
      return () => {
        here = false;
      };
    }, [needed]);

    if (!wanted.current) return null;
    if (loaded) return React.createElement(loaded, props);
    if (!failed || !isShown(props)) return null;
    return (
      <div role="alert" style={{ padding: 20, textAlign: 'center', fontSize: 14, lineHeight: 1.5, color: 'inherit' }}>
        This part could not be loaded. Check your connection.
        <br />
        <button
          type="button"
          onClick={() => setFailed(false)}
          style={{ marginTop: 10, minHeight: 40, padding: '0 16px', borderRadius: 10, border: '1px solid currentColor', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
        >
          Try again
        </button>
      </div>
    );
  };

  return Object.assign(Part, { preload: get });
}
