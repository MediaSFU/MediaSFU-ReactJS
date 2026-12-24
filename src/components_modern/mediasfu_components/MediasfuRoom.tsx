import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ModernMediasfuGeneric from './ModernMediasfuGeneric';
import type { ModernMediasfuGenericOptions } from './ModernMediasfuGeneric';
import ModernPreJoinPage from '../misc_components/ModernPreJoinPage';
import type { ModernPreJoinPageOptions } from '../misc_components/ModernPreJoinPage';
import { ModernLoadingModal } from '../display_components/ModernLoadingModal';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import { hintMisspeltOptions } from '../../methods/utils/developerHints';
import type { PreJoinError } from '../../methods/utils/developerHints';
import type { RoomConfig } from './roomConfig';
import { presetOf, startOptions, useMergedConfig, useServer } from './roomStart';
import type { RoomStartOptions } from './roomStart';

type Owned =
  | 'credentials' | 'config' | 'returnUI' | 'renderUIExternally' | 'noUIPreJoinOptions' | 'onPreJoinError' | 'onRoomEnded'
  | 'reloadOnExit' | 'customPreJoinPage' | 'PrejoinPage' | 'imgSrc';

/** `MediasfuRoom` also takes every other option of `ModernMediasfuGeneric`, such as `uiOverrides`. */
export type MediasfuRoomOptions = RoomStartOptions & Omit<ModernMediasfuGenericOptions, Owned>;

const START_NAMES = ['preset', 'room', 'name', 'server', 'credentials', 'newRoom', 'config', 'onError', 'onEnded'] as const;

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

  // Our page goes away when the room opens. Which start that was tells the next page that the person comes back from it:
  // that page appears before `ended` is set, and must not start a room or join by itself.
  const roomOf = useRef(-1);

  const FirstPage = useMemo(() => {
    const Page: React.FC<ModernPreJoinPageOptions> = (page) => {
      const state = now.current;
      const { props: given } = state;
      const [cameFrom] = useState(() => roomOf.current);
      const cameBack = cameFrom === state.attempt;
      useEffect(() => {
        const mine = now.current.attempt;
        return () => { roomOf.current = mine; };
      }, []);
      const speaks = Boolean(given.name) || state.ended;
      useEffect(() => {
        beforeRoom.current = speaks;
        return () => { beforeRoom.current = false; };
      }, [speaks]);
      const report = (error: PreJoinError) => {
        given.onError?.(error);
        if (given.name) state.setProblem(error);
      };
      if (state.ended || (cameBack && !state.problem)) {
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
          {!cameBack && <ModernPreJoinPage key={state.attempt} {...common} returnUI={false} noUIPreJoinOptions={startOptions(given)} />}
        </>
      );
    };
    return Page;
  }, []);

  return (
    <ModernMediasfuGeneric
      // Joining again starts from a clean room: nothing of the last call is left in it.
      key={attempt}
      {...rest}
      {...functions}
      uiOverrides={uiOverrides}
      credentials={credentials}
      config={merged}
      reloadOnExit={false}
      leaveOnUnmount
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

export default MediasfuRoom;
