import { MediasfuColors } from '../core/theme/MediasfuColors';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getPersonalSignAssistOnMediaSFU,
  readSignAvatarView,
  requestPersonalSignAssistOnMediaSFU,
  type GetPersonalSignAssistType,
  type PersonalSignAssistLink,
  type PersonalSignAssistResult,
  type PersonalSignAssistRoom,
  type PersonalSignAssistState,
  type ReadSignAvatarViewResult,
  type RequestPersonalSignAssistType,
} from '../../methods/utils/personalSignAssistOnMediaSFU';
import { SIGN_ASSIST_SIGNER_RE } from '../../methods/utils/signAssistOnMediaSFU';
import { resolveSignAssistUi, type ResolvedSignAssistUi, type SignAssistUiOptions } from './signAssistOptions';

// ------------------------------------------------------------------------------------------------------- wording

/** Participant wording per refusal code (replace any with `labels.refusals[code].message`). */
export const DEFAULT_PERSONAL_SIGN_ASSIST_REFUSALS: Record<string, string> = {
  SIGN_ASSIST_PERSONAL_REFUSED: "The host doesn't allow personal sign assist in this room.",
  SIGN_ASSIST_PERSONAL_UNAVAILABLE: "Sign assist isn't available in this room. Ask the host.",
  SIGN_ASSIST_NOT_A_MEMBER: 'Join the room first.',
  SIGN_ASSIST_PERSONAL_LIMIT: 'Too many people are using personal sign assist right now. Try again later.',
  SIGN_ASSIST_RATE_LIMITED: 'Too many changes. Wait a minute, then try again.',
  SIGN_ASSIST_BUSY: 'The sign assistant is busy. Try again in a few minutes.',
  SIGN_ASSIST_UNAVAILABLE: 'The sign assistant is busy. Try again in a few minutes.',
};

/** Codes retried once, after a short wait, before the server's text is shown. */
const RETRY_ONCE = new Set(['SIGN_ASSIST_STARTING', 'SIGN_ASSIST_CHANGE_CONFLICT']);

/** What a participant reads for a refusal: the developer's label, the default wording, else the server's text. */
export const personalSignAssistMessage = (
  error: { code?: string; message?: string } | null | undefined,
  ui?: ResolvedSignAssistUi,
): string => {
  if (!error) return '';
  const code = error.code || '';
  const fallback = DEFAULT_PERSONAL_SIGN_ASSIST_REFUSALS[code] || error.message || ui?.labels.personalError || 'Could not change sign assist.';
  const own = ui?.refusal(code, { title: '', message: fallback });
  return own?.message || fallback;
};

// ------------------------------------------------------------------------------------------------------- headless

export type PersonalSignAssistError = { code: string; message: string; status: number };

export interface UsePersonalSignAssistOptions {
  /** On: the room is joined and the option is on. Turning it off (leaving) turns both toggles off, best effort. */
  enabled: boolean;
  roomName: string;
  /** This participant's room credential (the `secret` / apiToken the SDK holds after create or join). */
  secret: string;
  /** This participant's name in the room. A name the assistant cannot use (2-10 letters or digits, starting with a letter) sets `nameProblem`. */
  member?: string;
  apiBase?: string;
  /** Override the request (default `requestPersonalSignAssistOnMediaSFU`). */
  requestPersonalSignAssist?: RequestPersonalSignAssistType;
  /** Override the read (default `getPersonalSignAssistOnMediaSFU`). */
  getPersonalSignAssist?: GetPersonalSignAssistType;
  /** While the seat starts: ms between reads (default 3000), and how long to keep reading (default 60000). */
  pollMs?: number;
  pollForMs?: number;
  /** Wait before the one retry of a "starting" or "change conflict" refusal (default 3000). */
  retryAfterMs?: number;
}

export interface PersonalSignAssistController {
  /** This participant's state, from the last answer (null before the first). */
  personal: PersonalSignAssistState | null;
  /** The room's assistant, as a member sees it. */
  signAssist: PersonalSignAssistRoom | null;
  busy: null | 'signForMe' | 'captionMySigning' | 'reading' | 'off';
  /** The last refusal, cleared by the next success. */
  error: PersonalSignAssistError | null;
  /** The seat is starting or joining (reads repeat until it runs). */
  starting: boolean;
  /** This participant's name cannot be used by the assistant: the toggles are off and disabled. */
  nameProblem: boolean;
  setSignForMe: (on: boolean) => Promise<PersonalSignAssistResult>;
  setCaptionMySigning: (on: boolean) => Promise<PersonalSignAssistResult>;
  /** Reads the state again (fresh view tokens). */
  refresh: () => Promise<PersonalSignAssistResult>;
  /** Turns both off. */
  turnOff: (keepalive?: boolean) => Promise<PersonalSignAssistResult>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const isStarting = (s: PersonalSignAssistRoom | null) => s?.state === 'starting' || s?.state === 'joining';

/**
 * Personal sign assist for this participant: the toggles' state, the requests, the reads while the seat starts, and
 * turning both off on leave. The toggles show the server's answer, not the click.
 */
export function usePersonalSignAssist(options: UsePersonalSignAssistOptions): PersonalSignAssistController {
  const { enabled, roomName, secret, apiBase, pollMs = 3000, pollForMs = 60000, retryAfterMs = 3000 } = options;
  const request = options.requestPersonalSignAssist || requestPersonalSignAssistOnMediaSFU;
  const read = options.getPersonalSignAssist || getPersonalSignAssistOnMediaSFU;
  const [personal, setPersonal] = useState<PersonalSignAssistState | null>(null);
  const [signAssist, setSignAssist] = useState<PersonalSignAssistRoom | null>(null);
  const [busy, setBusy] = useState<PersonalSignAssistController['busy']>(null);
  const [error, setError] = useState<PersonalSignAssistError | null>(null);
  const [pollSince, setPollSince] = useState<number | null>(null);

  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // The latest credentials, and the ones used for the last "on" (to turn it off after the room state is cleared).
  const creds = useRef({ roomName, secret, apiBase });
  creds.current = { roomName, secret, apiBase };
  const onWith = useRef<{ roomName: string; secret: string; apiBase?: string } | null>(null);
  const fns = useRef({ request, read });
  fns.current = { request, read };

  type Creds = { roomName: string; secret: string; apiBase?: string };
  const apply = useCallback((result: PersonalSignAssistResult, used: Creds) => {
    if (!mounted.current) return;
    if (result.ok) {
      setPersonal(result.personal);
      setSignAssist(result.signAssist);
      setError(null);
      const on = result.personal.signForMe || result.personal.captionMySigning;
      onWith.current = on ? { ...used } : null;
      const waiting = isStarting(result.signAssist) ||
        (result.personal.signForMe && !result.personal.inRoom && !result.personal.avatarView);
      setPollSince((since) => (waiting ? since ?? Date.now() : null));
    } else {
      setError({ code: result.code, message: result.message, status: result.status });
    }
  }, []);

  const change = useCallback(async (
    fields: { signForMe?: boolean; captionMySigning?: boolean },
    kind: Exclude<PersonalSignAssistController['busy'], null | 'reading'>,
    keepalive?: boolean,
  ) => {
    const c = kind === 'off' && onWith.current ? onWith.current : creds.current;
    if (mounted.current) setBusy(kind);
    let result = await fns.current.request({ ...c, ...fields, ...(keepalive ? { keepalive } : {}) });
    if (!result.ok && RETRY_ONCE.has(result.code) && !keepalive) {
      await wait(retryAfterMs);
      result = await fns.current.request({ ...c, ...fields });
    }
    apply(result, c);
    if (mounted.current) setBusy(null);
    return result;
  }, [apply, retryAfterMs]);

  const refresh = useCallback(async () => {
    if (mounted.current) setBusy((b) => b || 'reading');
    const used = { ...creds.current };
    const result = await fns.current.read(used);
    apply(result, used);
    if (mounted.current) setBusy((b) => (b === 'reading' ? null : b));
    return result;
  }, [apply]);

  const setSignForMe = useCallback((on: boolean) => change({ signForMe: on }, 'signForMe'), [change]);
  const setCaptionMySigning = useCallback((on: boolean) => change({ captionMySigning: on }, 'captionMySigning'), [change]);
  const turnOff = useCallback((keepalive?: boolean) => change({ signForMe: false, captionMySigning: false }, 'off', keepalive), [change]);

  // While the seat starts (or the private view has not appeared yet): read again every pollMs, for up to pollForMs.
  useEffect(() => {
    if (pollSince == null || !enabled || pollMs <= 0) return undefined;
    if (Date.now() - pollSince > pollForMs) { setPollSince(null); return undefined; }
    const timer = setTimeout(() => { void refresh(); }, pollMs);
    return () => clearTimeout(timer);
  }, [pollSince, enabled, pollMs, pollForMs, refresh, personal, signAssist]);

  // Leaving: turn both off so billing stops at once (the server also stops when the room ends).
  const wasEnabled = useRef(enabled);
  useEffect(() => {
    if (wasEnabled.current && !enabled && onWith.current) {
      void turnOff(true);
      setPersonal(null);
      setSignAssist(null);
      setPollSince(null);
    }
    wasEnabled.current = enabled;
  }, [enabled, turnOff]);
  useEffect(() => {
    const leave = () => {
      const c = onWith.current;
      if (c) void fns.current.request({ ...c, signForMe: false, captionMySigning: false, keepalive: true });
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave(); // unmounted while on
    };
  }, []);

  const nameProblem = typeof options.member === 'string' && options.member !== '' && !SIGN_ASSIST_SIGNER_RE.test(options.member);
  return { personal, signAssist, busy, error, starting: isStarting(signAssist), nameProblem, setSignForMe, setCaptionMySigning, refresh, turnOff };
}

// ------------------------------------------------------------------------------------------------------- the panel

export interface PersonalSignAssistPanelProps {
  assist: PersonalSignAssistController;
  options?: SignAssistUiOptions;
  isDarkMode?: boolean;
}

const Toggle: React.FC<{
  label: string; help: string; note?: string | null; checked: boolean; disabled: boolean; saving: boolean;
  onChange: (v: boolean) => void; ui: ResolvedSignAssistUi; isDarkMode: boolean; testId: string;
}> = ({ label, help, note, checked, disabled, saving, onChange, ui, isDarkMode, testId }) => {
  const t = ui.theme;
  const off = isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)';
  return (
    <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: t.text, fontWeight: 600, fontSize: 14 }}>{label}</div>
        <div style={{ color: t.mutedText, fontSize: 12, marginTop: 2 }}>{help}</div>
        {note && <div style={{ color: t.mutedText, fontSize: 12, marginTop: 4, fontStyle: 'italic' }}>{note}</div>}
        {saving && <div role="status" style={{ color: t.mutedText, fontSize: 12, marginTop: 4 }}>{ui.labels.personalSaving}</div>}
      </div>
      <button
        type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
        onClick={() => onChange(!checked)}
        style={{
          width: 44, height: 26, borderRadius: 13, border: 'none', padding: 0, position: 'relative', flexShrink: 0,
          cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled && !saving ? 0.6 : 1,
          background: checked ? t.accent : off, transition: 'background 0.2s ease',
        }}
      >
        <span style={{
          position: 'absolute', top: 3, left: checked ? 21 : 3, width: 20, height: 20, borderRadius: 10,
          background: '#ffffff', transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
        }} />
      </button>
    </div>
  );
};

/**
 * The participant's "Sign for me" and "Caption my signing (beta)" toggles (continuous signing is beta; the avatar is not). No prices: members never get them. Replace with
 * `uiOverrides.personalSignAssistPanel`.
 */
export const ModernPersonalSignAssistPanel: React.FC<PersonalSignAssistPanelProps> = ({ assist, options, isDarkMode = true }) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const { personal, busy, error } = assist;
  const askedOnce = useRef(false);
  useEffect(() => {
    if (!personal && !busy && !askedOnce.current && !assist.nameProblem) { askedOnce.current = true; void assist.refresh(); }
  }, [personal, busy, assist]);
  const disabled = busy === 'signForMe' || busy === 'captionMySigning' || busy === 'off' || assist.nameProblem;
  return (
    <div
      data-testid="personal-sign-assist-panel"
      className={ui.className('personalPanel')}
      style={ui.style('personalPanel', {
        display: 'flex', flexDirection: 'column', gap: 14, padding: '12px 14px', borderRadius: t.radius,
        border: `1px solid ${t.border}`, background: t.surface,
      })}
    >
      {ui.shows('signForMe') && (
        <Toggle testId="personal-sign-for-me" label={l.signForMe} help={l.signForMeHelp} ui={ui} isDarkMode={isDarkMode}
          checked={!!personal?.signForMe} disabled={disabled} saving={busy === 'signForMe'}
          note={personal?.signForMe && personal.inRoom ? l.personalInRoom : null}
          onChange={(v) => { void assist.setSignForMe(v); }} />
      )}
      {ui.shows('captionMySigning') && (
        <Toggle testId="personal-caption-my-signing" label={l.captionMySigning} help={l.captionMySigningHelp} ui={ui} isDarkMode={isDarkMode}
          checked={!!personal?.captionMySigning || !!personal?.readByHost} disabled={disabled || !!personal?.readByHost}
          saving={busy === 'captionMySigning'} note={personal?.readByHost ? l.personalReadByHost : null}
          onChange={(v) => { void assist.setCaptionMySigning(v); }} />
      )}
      {assist.nameProblem && (
        <div data-testid="personal-sign-assist-name" style={{ color: t.mutedText, fontSize: 12 }}>{l.personalNameInvalid}</div>
      )}
      {assist.starting && (personal?.signForMe || personal?.captionMySigning) && (
        <div role="status" data-testid="personal-sign-assist-starting" style={{ color: t.mutedText, fontSize: 12 }}>{l.personalStarting}</div>
      )}
      {error && (
        <div role="alert" data-testid="personal-sign-assist-error" data-code={error.code} style={{ color: t.danger, fontSize: 12 }}>
          {personalSignAssistMessage(error, ui)}
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------------------------------------------- the private tile

export interface PersonalSignAvatarTileProps {
  /** `personal.avatarView`. */
  view: PersonalSignAssistLink;
  /** The token expired (401): read the state again for a fresh one. */
  onExpired?: () => void;
  options?: SignAssistUiOptions;
  isDarkMode?: boolean;
  /** Override the reader (tests, or your own transport). */
  readView?: typeof readSignAvatarView;
}

/**
 * The private "Sign for me" tile: the avatar's frames, only on this participant's screen, never in the room's grid.
 * Shown floating at the bottom left. Replace with `uiOverrides.personalSignAvatarTile`.
 */
export const ModernPersonalSignAvatarTile: React.FC<PersonalSignAvatarTileProps> = ({
  view, onExpired, options, isDarkMode = true, readView = readSignAvatarView,
}) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const [src, setSrc] = useState<string | null>(null);
  const [ended, setEnded] = useState<ReadSignAvatarViewResult | null>(null);
  const expired = useRef(onExpired);
  expired.current = onExpired;

  useEffect(() => {
    const abort = new AbortController();
    let current: string | null = null;
    const canUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    setEnded(null);
    void readView({
      url: view.url, token: view.token, signal: abort.signal,
      onFrame: (bytes) => {
        if (abort.signal.aborted || !canUrl) return;
        const next = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' }));
        setSrc(next);
        if (current) URL.revokeObjectURL(current);
        current = next;
      },
    }).then((result) => {
      if (abort.signal.aborted) return;
      setEnded(result);
      if (!result.ok && result.status === 401) expired.current?.();
    });
    return () => {
      abort.abort();
      if (current && canUrl) URL.revokeObjectURL(current);
      current = null;
    };
  }, [view.url, view.token, readView]);

  const tile = (
    <div
      role="region" aria-label={l.personalTileTitle} data-testid="personal-sign-avatar-tile" data-sign-avatar-avoid="" data-mediasfu=""
      className={ui.className('personalTile')}
      style={ui.style('personalTile', {
        position: 'fixed', left: 16, bottom: 88, width: 240, zIndex: 9998, borderRadius: t.radius, overflow: 'hidden',
        background: MediasfuColors.backgroundDark, border: `1px solid ${t.border}`, boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        fontFamily: t.fontFamily || 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      })}
    >
      <div style={{ padding: '6px 10px', fontSize: 12, fontWeight: 600, color: '#f8fafc', background: 'rgba(255,255,255,0.06)' }}>
        {l.personalTileTitle}
      </div>
      <div style={{ position: 'relative', aspectRatio: '4 / 3', background: '#020617' }}>
        {src && <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}
        {(!src || ended) && (
          <div data-testid="personal-sign-avatar-tile-note" style={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12,
            textAlign: 'center', fontSize: 12, color: 'rgba(248,250,252,0.75)', background: src ? 'rgba(2,6,23,0.6)' : 'transparent',
          }}>
            {ended ? (ended.ok ? l.personalTileEnded : personalSignAssistMessage(ended, ui)) : l.personalTileWaiting}
          </div>
        )}
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(tile, document.body) : tile;
};
