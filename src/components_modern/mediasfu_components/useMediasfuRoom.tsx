import React, { useCallback, useRef, useState } from 'react';
import ModernMediasfuGeneric from './ModernMediasfuGeneric';
import AudioGrid from '../../components/displayComponents/AudioGrid';
import type { PreJoinError } from '../../methods/utils/developerHints';
import { useMediasfuHeadless } from '../../methods/utils/headless/useMediasfuHeadless';
import type { MediasfuHeadless } from '../../methods/utils/headless/useMediasfuHeadless';
import type { ParticipantMediaState } from '../../methods/utils/headless/participantState';
import { startOptions, useMergedConfig, useServer } from './roomStart';
import type { RoomStartOptions } from './roomStart';

/** One person, for your own screens. */
export interface RoomPerson extends ParticipantMediaState {
  /** The camera picture, or `null` while it is off. Give it to a `<video>` as `srcObject`. */
  video: MediaStream | null;
}

export interface MediasfuRoomState extends MediasfuHeadless {
  /** Put this anywhere in your screen, once. It is the connection and everybody's sound; it shows nothing. */
  engine: React.ReactElement;
  /** Everybody in the room, yourself included. */
  people: RoomPerson[];
  /** Why the room could not be created or joined, or `null`. */
  error: PreJoinError | null;
  /** True once this person is out of the room. */
  ended: boolean;
  /** After an error or after leaving: try again. */
  retry: () => void;
}

export type UseMediasfuRoomOptions = RoomStartOptions & { name: string };

/**
 * The same room for your own screens: no screen of ours, and nothing to connect.
 *
 * @example
 * ```tsx
 * const room = useMediasfuRoom({ room: 'p12345678', name: 'ava', server: '/api/mediasfu' });
 *
 * return (
 *   <>
 *     {room.engine}
 *     {room.people.map((person) => <Tile key={person.name} person={person} />)}
 *     <button onClick={room.controls.toggleMic}>{room.micOn ? 'Mute' : 'Unmute'}</button>
 *     {room.error && <p>{room.error.message}</p>}
 *   </>
 * );
 * ```
 */
export function useMediasfuRoom(options: UseMediasfuRoomOptions): MediasfuRoomState {
  const { preset, server, credentials, config, onError, onEnded } = options;
  const headless = useMediasfuHeadless();
  const [error, setError] = useState<PreJoinError | null>(null);
  const [ended, setEnded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const merged = useMergedConfig(preset, config);
  const functions = useServer(server, credentials);
  const start = useRef(startOptions(options));

  const retry = useCallback(() => {
    setError(null);
    setEnded(false);
    setAttempt((count) => count + 1);
  }, []);

  start.current = startOptions(options);

  const engine = (
    <div aria-hidden="true" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}>
      <ModernMediasfuGeneric
        key={attempt}
        {...functions}
        credentials={credentials}
        config={merged}
        returnUI={false}
        leaveOnUnmount
        noUIPreJoinOptions={start.current}
        sourceParameters={headless.sourceParameters}
        updateSourceParameters={headless.updateSourceParameters}
        onMediaChanged={headless.onMediaChanged}
        onPreJoinError={(problem) => {
          setError(problem);
          onError?.(problem);
        }}
        onRoomEnded={() => {
          setEnded(true);
          onEnded?.();
        }}
      />
      <AudioGrid componentsToRender={headless.audioComponents} />
    </div>
  );

  const people = headless.participants.map((person) => ({
    ...person,
    video: person.isSelf
      ? headless.localVideo
      : headless.remoteVideos.find((video) => video.producerId === person.videoProducerId || video.name === person.name)?.stream ?? null,
  }));

  return { ...headless, engine, people, error, ended, retry };
}

export default useMediasfuRoom;
