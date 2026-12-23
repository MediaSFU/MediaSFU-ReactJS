import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ModernMediasfuGeneric from './ModernMediasfuGeneric';
import type { ModernMediasfuGenericOptions } from './ModernMediasfuGeneric';
import ModernPreJoinPage from '../misc_components/ModernPreJoinPage';
import type { ModernPreJoinPageOptions } from '../misc_components/ModernPreJoinPage';
import { ModernLoadingModal } from '../display_components/ModernLoadingModal';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import AudioGrid from '../../components/displayComponents/AudioGrid';
import { hintMisspeltOptions, hintOnce } from '../../methods/utils/developerHints';
import type { PreJoinError } from '../../methods/utils/developerHints';
import { useMediasfuHeadless } from '../../methods/utils/headless/useMediasfuHeadless';
import type { MediasfuHeadless } from '../../methods/utils/headless/useMediasfuHeadless';
import type { ParticipantMediaState } from '../../methods/utils/headless/participantState';
import type { CreateMediaSFURoomOptions, JoinMediaSFURoomOptions } from '../../@types/types';
import { ROOM_PRESETS, roomServerFunctions } from './roomConfig';
import type { RoomConfig, RoomPart, RoomPreset, RoomServer } from './roomConfig';

/** Which room, for whom, and who holds the key. */
export interface RoomStartOptions {
  /** The kind of room and the buttons it shows. Default `meeting`. When someone joins, the room keeps the kind it was made as. */
  preset?: RoomPreset;
  /** The room to join, for example `p12345678`. Leave it out to create one. */
  room?: string;
  /** The person: 2 to 10 letters or digits, starting with a letter. */
  name?: string;
  /**
   * Your server, for example `/api/mediasfu`. It answers `/create-room` and `/join-room` and holds your API key:
   * https://mediasfu.com/docs/usage/secure-backend-proxy/
   */
  server?: RoomServer;
  /** Your API user name and key, in place of `server`. Only on your own computer: anyone who opens the page can read them. */
  credentials?: { apiUserName: string; apiKey: string };
  /** For a room this creates: minutes it lasts, and how many people fit. Default 60 minutes, 10 people. */
  newRoom?: { duration?: number; capacity?: number };
  /** Logo, colors, hidden buttons, and what is on at the start. */
  config?: RoomConfig;
  /** The room could not be created or joined. The person sees the reason, too. */
  onError?: (error: PreJoinError) => void;
  /** This person is out of the room: they left, were removed, or it ended. Runs once. */
  onEnded?: () => void;
}

type Owned =
  | 'credentials' | 'config' | 'returnUI' | 'renderUIExternally' | 'noUIPreJoinOptions' | 'onPreJoinError' | 'onRoomEnded'
  | 'reloadOnExit' | 'customPreJoinPage' | 'PrejoinPage' | 'imgSrc';

/** `MediasfuRoom` also takes every other option of `ModernMediasfuGeneric`, such as `uiOverrides`. */
export type MediasfuRoomOptions = RoomStartOptions & Omit<ModernMediasfuGenericOptions, Owned>;

const START_NAMES = ['preset', 'room', 'name', 'server', 'credentials', 'newRoom', 'config', 'onError', 'onEnded'] as const;

const presetOf = (preset: RoomPreset | undefined) => {
  if (preset && !ROOM_PRESETS[preset]) {
    hintOnce(`preset:${preset}`, `There is no preset \`${preset}\`. Choose one of: ${Object.keys(ROOM_PRESETS).join(', ')}.`);
  }
  return ROOM_PRESETS[preset ?? 'meeting'] ?? ROOM_PRESETS.meeting;
};

const startOptions = ({ preset, room, name, newRoom }: RoomStartOptions): CreateMediaSFURoomOptions | JoinMediaSFURoomOptions =>
  room
    ? { action: 'join', meetingID: room, userName: name ?? '' }
    : {
      action: 'create',
      userName: name ?? '',
      duration: newRoom?.duration ?? 60,
      capacity: newRoom?.capacity ?? 10,
      eventType: presetOf(preset).eventType,
    };

/** The preset's hidden buttons and yours, together. The same object while nothing changes. */
const useMergedConfig = (preset: RoomPreset | undefined, config: RoomConfig | undefined): RoomConfig => {
  const text = JSON.stringify(config ?? {});
  return useMemo(() => {
    const own = JSON.parse(text) as RoomConfig;
    const hide = [...new Set<RoomPart>([...presetOf(preset).hide, ...(own.hide ?? [])])];
    return { ...own, hide };
  }, [preset, text]);
};

const useServer = (server: RoomServer | undefined, credentials: RoomStartOptions['credentials']) => {
  const latest = useRef(server);
  latest.current = server;
  const url = typeof server === 'string' ? server : server?.url;
  useEffect(() => {
    if (!url && !credentials) {
      hintOnce('room-server', 'A room needs `server` (your two routes, which hold the key) or, on your own computer, `credentials`: '
        + 'https://mediasfu.com/docs/usage/secure-backend-proxy/');
    }
  }, []);
  return useMemo(() => {
    if (!url) return {};
    // Read at the time of the request, so a new sign-in token counts without a new room.
    const functions = () => roomServerFunctions(latest.current ?? url);
    return {
      createMediaSFURoom: ((options) => functions().createMediaSFURoom(options)) as ModernMediasfuGenericOptions['createMediaSFURoom'],
      joinMediaSFURoom: ((options) => functions().joinMediaSFURoom(options)) as ModernMediasfuGenericOptions['joinMediaSFURoom'],
    };
  }, [url]);
};

const Panel: React.FC<{
  config: RoomConfig;
  title: string;
  text?: string;
  busy?: boolean;
  problem?: boolean;
  button?: string;
  onPress?: () => void;
}> = ({ config, title, text, busy, problem, button, onPress }) => {
  const dark = config.theme !== 'light';
  const page = dark ? MediasfuColors.backgroundDark : MediasfuColors.background;
  const accent = dark ? MediasfuColors.primaryDark : MediasfuColors.primary;
  return (
    <div
      role={problem ? 'alert' : 'status'}
      style={{
        position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, boxSizing: 'border-box',
        background: `radial-gradient(120% 90% at 50% 0%, ${MediasfuColors.hexToRgba(MediasfuColors.primary, dark ? 0.22 : 0.12)} 0%, transparent 60%), ${page}`,
        color: MediasfuColors.themedText(dark), fontFamily: 'Inter, "Segoe UI", system-ui, sans-serif', textAlign: 'center',
      }}
    >
      <style>{'@keyframes mediasfu-room-turn{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.mediasfu-room-turn{animation-duration:4s!important}}'}</style>
      <div style={{ maxWidth: 380, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        {config.logo ? <img src={config.logo} alt="" style={{ maxHeight: 56, maxWidth: 200, objectFit: 'contain', marginBottom: 6 }} /> : null}
        {busy ? (
          <span
            className="mediasfu-room-turn"
            aria-hidden="true"
            style={{
              width: 34, height: 34, borderRadius: '50%', border: `3px solid ${MediasfuColors.hexToRgba(MediasfuColors.primary, 0.25)}`,
              borderTopColor: accent, animation: 'mediasfu-room-turn 0.9s linear infinite',
            }}
          />
        ) : null}
        <div style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.3 }}>{title}</div>
        {text ? <div style={{ fontSize: 15, lineHeight: 1.5, color: MediasfuColors.themedSecondaryText(dark), overflowWrap: 'anywhere' }}>{text}</div> : null}
        {button ? (
          <button
            type="button"
            onClick={onPress}
            style={{
              marginTop: 8, minHeight: 44, padding: '0 22px', borderRadius: 12, border: 'none', cursor: 'pointer', fontSize: 15, fontWeight: 600,
              background: MediasfuColors.primary, color: MediasfuColors.contrastingText(MediasfuColors.primary), fontFamily: 'inherit',
            }}
          >
            {button}
          </button>
        ) : null}
      </div>
    </div>
  );
};

/**
 * A complete room in one line.
 *
 * With `name`, the person goes straight in: into `room`, or into a new one. Without `name`, they see the Create / Join form.
 *
 * @example
 * ```tsx
 * import { MediasfuRoom } from 'mediasfu-reactjs';
 * import 'mediasfu-reactjs/dist/main.css';
 *
 * <MediasfuRoom preset="call" room="p12345678" name="ava" server="/api/mediasfu" />
 * ```
 *
 * @example
 * ```tsx
 * <MediasfuRoom
 *   preset="meeting"
 *   name="ava"
 *   server="/api/mediasfu"
 *   config={{
 *     logo: '/logo.svg',
 *     colors: { accent: '#0f766e', background: '#06121a' },
 *     hide: ['record', 'polls'],
 *     start: { microphone: true },
 *   }}
 *   onEnded={() => navigate('/thank-you')}
 * />
 * ```
 */
export const MediasfuRoom: React.FC<MediasfuRoomOptions> = (props) => {
  const { preset, room, name, server, credentials, newRoom, config, onError, onEnded, ...rest } = props;
  const [problem, setProblem] = useState<PreJoinError | null>(null);
  const [ended, setEnded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const merged = useMergedConfig(preset, config);
  const functions = useServer(server, credentials);

  useEffect(() => {
    // The other options are checked by the room itself. Here only a near miss of our own names counts.
    const near = Object.fromEntries(Object.entries(rest).filter(([key]) => key.length <= 11));
    hintMisspeltOptions('MediasfuRoom', near, START_NAMES);
  }, []);

  const again = useCallback(() => {
    setProblem(null);
    setEnded(false);
    setAttempt((count) => count + 1);
  }, []);

  // Our page already says what is happening before the room, so the general "Loading..." box waits for the room.
  const beforeRoom = useRef(false);
  const uiOverrides = useMemo(
    () => ({
      loadingModal: {
        render: (modal: React.ComponentProps<typeof ModernLoadingModal>) => (beforeRoom.current ? null : <ModernLoadingModal {...modal} />),
      },
      ...rest.uiOverrides,
    }) as ModernMediasfuGenericOptions['uiOverrides'],
    [rest.uiOverrides],
  );

  // The room keeps this page mounted by its identity, so it reads what changes from here.
  const now = useRef({ props, merged, problem, ended, attempt, again, setProblem });
  now.current = { props, merged, problem, ended, attempt, again, setProblem };

  const FirstPage = useMemo(() => {
    const Page: React.FC<ModernPreJoinPageOptions> = (page) => {
      const state = now.current;
      const { props: given } = state;
      const speaks = Boolean(given.name) || state.ended;
      useEffect(() => {
        beforeRoom.current = speaks;
        return () => { beforeRoom.current = false; };
      }, [speaks]);
      const report = (error: PreJoinError) => {
        given.onError?.(error);
        if (given.name) state.setProblem(error);
      };
      if (state.ended) {
        return <Panel config={state.merged} title="You left the room" button={given.name && !given.room ? 'Start a new room' : 'Join again'} onPress={state.again} />;
      }
      const common = {
        ...page,
        isDarkMode: state.merged.theme !== 'light',
        onPreJoinError: report,
        enableSignAssist: given.enableSignAssist,
        signCreditPurchaseUrl: given.signCreditPurchaseUrl,
        signAssistOptions: given.signAssistOptions,
        signAssistOverrides: given.uiOverrides,
      };
      if (!given.name) {
        return (
          <ModernPreJoinPage
            key={state.attempt}
            {...common}
            returnUI
            plainLogo={Boolean(state.merged.logo)}
            prefill={{ meetingID: given.room, eventType: given.preset ? presetOf(given.preset).eventType : undefined, ...given.newRoom }}
          />
        );
      }
      return (
        <>
          {state.problem ? (
            <Panel
              config={state.merged}
              problem
              title={state.problem.action === 'create' ? 'The room did not start' : 'You could not join the room'}
              text={state.problem.message.replace(/^Unable to (?:create|join) room[.,]\s*/i, '')}
              button="Try again"
              onPress={state.again}
            />
          ) : (
            <Panel config={state.merged} busy title={given.room ? 'Joining the room' : 'Starting the room'} />
          )}
          <ModernPreJoinPage key={state.attempt} {...common} returnUI={false} noUIPreJoinOptions={startOptions(given)} />
        </>
      );
    };
    return Page;
  }, []);

  return (
    <ModernMediasfuGeneric
      {...rest}
      {...functions}
      uiOverrides={uiOverrides}
      credentials={credentials}
      config={merged}
      reloadOnExit={false}
      customPreJoinPage={FirstPage as unknown as ModernMediasfuGenericOptions['customPreJoinPage']}
      onPreJoinError={(error) => {
        onError?.(error);
        setProblem(error);
      }}
      onRoomEnded={() => {
        setEnded(true);
        onEnded?.();
      }}
    />
  );
};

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

export default MediasfuRoom;
