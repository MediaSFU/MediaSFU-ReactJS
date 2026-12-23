/**
 * The signing avatar over the room (sign-avatar-dock-v2, Dec 2026).
 *
 * The assistant's avatar (`capsign`) floats over the room by default, in the bottom-right corner, as soon as it joins:
 * draggable, resizable, snapping to the corners, visible on every layout and page, and placed clear of the control bar,
 * the captions and the side panel. It can also go into the video grid like a participant (`avatarDock: 'grid'`), or pop
 * out into an always-on-top window (Document Picture-in-Picture where the browser has it, plain video picture-in-picture
 * otherwise).
 *
 * Each person chooses for themselves. Hiding the floating avatar puts it back in the grid for that room and is
 * remembered per room on their device; a small button in the corner (and the grid tile) brings it back. The corner,
 * size and captions on or off are remembered for every room.
 */
import { MediasfuColors } from '../core/theme/MediasfuColors';
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type { CustomComponentOverride } from '../../@types/types';
import { withOverride } from '../../components/mediasfuComponents/overrideHelpers';
import { resolveSignAssistUi, type SignAssistUiOptions, type SignAvatarDockMode } from './signAssistOptions';
import { SIGN_ASSIST_MEMBER, type SignAssistCaption } from './signAssistUi';

export type SignAvatarCorner = 'tl' | 'tr' | 'bl' | 'br';

export interface SignAvatarDockState {
  mode: SignAvatarDockMode;
  corner: SignAvatarCorner;
  /** Frame width in CSS pixels. */
  width: number;
  /** Captions under the floating avatar. */
  captions: boolean;
  /** True once this person picked a corner, size or captions (those then win over the room's settings). */
  chosen: boolean;
  /** True when this person hid the floating avatar in this room (it stays in the grid here until they bring it back). */
  dismissed: boolean;
}

export const SIGN_AVATAR_DOCK_STORAGE_KEY = 'mediasfu.signAvatarDock.v1';
/** Rooms where this person hid the floating avatar: `{ [roomName]: when }`. */
export const SIGN_AVATAR_DISMISSED_STORAGE_KEY = 'mediasfu.signAvatarDismissed.v1';
export const SIGN_AVATAR_MIN_WIDTH = 160;
export const SIGN_AVATAR_MAX_WIDTH = 560;
/** Below this width the frame drops the corner and size buttons (dragging and the resize handle stay). */
export const SIGN_AVATAR_COMPACT_WIDTH = 260;
/** A room's dismissal is forgotten after this long. */
const DISMISS_TTL_MS = 14 * 24 * 3600 * 1000;
const DISMISS_MAX_ROOMS = 50;
const MARGIN = 16;

const clampWidth = (w: number) => Math.round(Math.min(SIGN_AVATAR_MAX_WIDTH, Math.max(SIGN_AVATAR_MIN_WIDTH, w)));
const CORNERS: SignAvatarCorner[] = ['br', 'bl', 'tl', 'tr'];

const DEFAULT_STATE: SignAvatarDockState = { mode: 'floating', corner: 'br', width: 300, captions: true, chosen: false, dismissed: false };
const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * The frame's width on a screen `viewportWidth` wide: the chosen width, but never more than the screen leaves, and on a
 * phone at most about half the screen so the room stays visible.
 */
export function signAvatarWidthFor(width: number, viewportWidth: number): number {
  if (!(viewportWidth > 0)) return clampWidth(width);
  const room = Math.max(120, viewportWidth - 2 * MARGIN);
  const phoneCap = viewportWidth < 600 ? Math.max(SIGN_AVATAR_MIN_WIDTH, Math.round(viewportWidth * 0.46)) : Infinity;
  return Math.round(Math.min(clampWidth(width), room, phoneCap));
}

// ---------------------------------------------------------------- the store (one per page)

let state: SignAvatarDockState = DEFAULT_STATE;
let loaded = false;
let allowUndock = true;
let restoreButton = true;
/** The room the dock is in (its dismissal is remembered per room), and whether it was set up for that room yet. */
let currentRoom = '';
let configuredRoom: string | null = null;
/** The room's sign assist options, for the grid tile's labels (the tile is drawn deep in the video grid). */
let roomOptions: SignAssistUiOptions | undefined;
const listeners = new Set<() => void>();
let popOutImpl: (() => Promise<boolean>) | null = null;
/** How many room docks are mounted (the grid tile offers its controls only when one is), and whether a frame shows. */
let attachedDocks = 0;
let frameShown = false;
let popInImpl: (() => void) | null = null;

const storage = (): Storage | null => {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};

function readDismissed(): Record<string, number> {
  try {
    const raw = storage()?.getItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY);
    const all = raw ? JSON.parse(raw) : {};
    return all && typeof all === 'object' ? all as Record<string, number> : {};
  } catch { return {}; }
}

/** True when this person hid the floating avatar in `roomName` (within the last two weeks). */
export function isSignAvatarDismissedIn(roomName: string): boolean {
  if (!roomName) return false;
  const at = readDismissed()[roomName];
  return typeof at === 'number' && Date.now() - at < DISMISS_TTL_MS;
}

function rememberDismissed(roomName: string, dismissed: boolean) {
  if (!roomName) return;
  const now = Date.now();
  const all = readDismissed();
  if (dismissed) all[roomName] = now; else delete all[roomName];
  const kept = Object.entries(all)
    .filter(([, at]) => typeof at === 'number' && now - at < DISMISS_TTL_MS)
    .sort((a, b) => b[1] - a[1])
    .slice(0, DISMISS_MAX_ROOMS);
  try {
    if (kept.length) storage()?.setItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
    else storage()?.removeItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY);
  } catch { /* storage full or blocked */ }
}

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = storage()?.getItem(SIGN_AVATAR_DOCK_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<SignAvatarDockState>;
    // Where the avatar is (grid or floating) is decided per room, not from the saved state.
    state = {
      ...state,
      corner: CORNERS.includes(saved.corner as SignAvatarCorner) ? (saved.corner as SignAvatarCorner) : DEFAULT_STATE.corner,
      width: typeof saved.width === 'number' ? clampWidth(saved.width) : DEFAULT_STATE.width,
      captions: saved.captions !== false,
      chosen: saved.chosen === true,
    };
  } catch { /* a bad saved value: start from the defaults */ }
}

function emit() { listeners.forEach((fn) => fn()); }
/** A new snapshot without saving (a setting outside the saved state changed). */
function touch() { state = { ...state }; emit(); }

function set(next: Partial<SignAvatarDockState>, persist = true) {
  load();
  state = { ...state, ...next };
  if (persist) {
    const { corner, width, captions, chosen } = state;
    try { storage()?.setItem(SIGN_AVATAR_DOCK_STORAGE_KEY, JSON.stringify({ corner, width, captions, chosen })); } catch { /* storage full or blocked */ }
  }
  emit();
}

/** The current dock state (loads the saved choice the first time). */
export function getSignAvatarDockState(): SignAvatarDockState {
  load();
  return state;
}

export function subscribeSignAvatarDock(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/**
 * The room's settings: where the avatar starts (`avatarDock`, default floating), whether undocking is offered, whether
 * captions start on, and the room (a person who hid the avatar in this room keeps it in the grid here). Called by the
 * room screen; a person's own choices win. Calling it again for the same room keeps where the avatar is now.
 */
export function configureSignAvatarDock(cfg: {
  avatarDock?: SignAvatarDockMode; allowUndock?: boolean; avatarCaptions?: boolean; options?: SignAssistUiOptions;
  roomName?: string; avatarRestoreButton?: boolean;
}): void {
  load();
  roomOptions = cfg.options;
  allowUndock = cfg.allowUndock !== false;
  restoreButton = cfg.avatarRestoreButton !== false;
  if (!allowUndock) {
    if (state.mode !== 'grid') { popInImpl?.(); set({ mode: 'grid' }, false); } else touch();
    configuredRoom = null;
    return;
  }
  const room = cfg.roomName || '';
  if (configuredRoom === room) { touch(); return; }
  configuredRoom = room;
  currentRoom = room;
  const dismissed = isSignAvatarDismissedIn(room);
  if (state.mode === 'pip') popInImpl?.();
  set({
    mode: dismissed || cfg.avatarDock === 'grid' ? 'grid' : 'floating',
    dismissed,
    ...(state.chosen ? {} : { captions: cfg.avatarCaptions !== false }),
  }, false);
}

/** Forget this device's choices and dismissals (tests, or a "reset layout" button of your own). */
export function resetSignAvatarDock(): void {
  try {
    storage()?.removeItem(SIGN_AVATAR_DOCK_STORAGE_KEY);
    storage()?.removeItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY);
  } catch { /* blocked */ }
  state = DEFAULT_STATE;
  loaded = true;
  allowUndock = true;
  restoreButton = true;
  currentRoom = '';
  configuredRoom = null;
  frameShown = false;
  emit();
}

/** The actions, the same wherever they are called from (the grid tile, the floating frame, your own UI). */
export interface SignAvatarDockController extends SignAvatarDockState {
  allowUndock: boolean;
  /** A room dock (`ModernSignAvatarDock`) is mounted, so undocking has somewhere to go. */
  attached: boolean;
  /** The floating (or popped out) frame is on screen now. */
  frameShown: boolean;
  /** Offer the small "Show signing avatar" button after the person hid it (`avatarRestoreButton`). */
  restoreButton: boolean;
  /** Float over the room (and forget this room's dismissal). */
  undock: () => void;
  /** Into the grid. The person chose it, so it stays there in this room (`dismissed`). */
  dock: () => void;
  /** The floating avatar's close button: the same as `dock`. */
  dismiss: () => void;
  /** Bring a hidden avatar back over the room: the same as `undock`. */
  restore: () => void;
  /** Open the always-on-top window. Must run from a click: browsers open it only on a user gesture. */
  popOut: () => Promise<boolean>;
  /** Close the window and float in the page again. */
  popIn: () => void;
  moveTo: (corner: SignAvatarCorner) => void;
  nextCorner: () => void;
  resizeBy: (dx: number) => void;
  setWidth: (width: number) => void;
  toggleCaptions: () => void;
}

const undockNow = () => { rememberDismissed(currentRoom, false); set({ mode: 'floating', dismissed: false }, false); };
const dockNow = () => {
  if (state.mode === 'pip') popInImpl?.();
  rememberDismissed(currentRoom, true);
  set({ mode: 'grid', dismissed: true }, false);
};

const controller = (s: SignAvatarDockState): SignAvatarDockController => ({
  ...s,
  allowUndock,
  attached: attachedDocks > 0,
  frameShown,
  restoreButton,
  undock: undockNow,
  restore: undockNow,
  dock: dockNow,
  dismiss: dockNow,
  popOut: async () => {
    rememberDismissed(currentRoom, false);
    if (!popOutImpl) { set({ mode: 'floating', dismissed: false }, false); return false; }
    const ok = await popOutImpl();
    set({ mode: ok ? 'pip' : 'floating', dismissed: false }, false);
    return ok;
  },
  popIn: () => { popInImpl?.(); set({ mode: 'floating' }, false); },
  moveTo: (corner) => set({ corner, chosen: true }),
  nextCorner: () => set({ corner: CORNERS[(CORNERS.indexOf(state.corner) + 1) % CORNERS.length], chosen: true }),
  resizeBy: (dx) => set({ width: clampWidth(state.width + dx), chosen: true }),
  setWidth: (width) => set({ width: clampWidth(width), chosen: true }),
  toggleCaptions: () => set({ captions: !state.captions, chosen: true }),
});

/** The dock state and its actions, for the SDK's parts and your own. */
export function useSignAvatarDock(): SignAvatarDockController {
  const s = useSyncExternalStore(subscribeSignAvatarDock, getSignAvatarDockState, getSignAvatarDockState);
  return controller(s);
}

// ---------------------------------------------------------------- placement (clear of the room's controls)

export interface SignAvatarRect { left: number; top: number; right: number; bottom: number }
export interface SignAvatarPlacement {
  left: number;
  top: number;
  /** The corner it sits in (another corner when the chosen one is taken). */
  corner: SignAvatarCorner;
  /** False when no corner had room clear of everything: it then sits in the chosen corner anyway. */
  clear: boolean;
}

/**
 * What the floating avatar keeps clear of: the room's control bar and touch buttons, and anything marked
 * `data-sign-avatar-avoid` (the side panel, the captions strip, your own bars).
 */
export const SIGN_AVATAR_AVOID_SELECTOR = '[data-sign-avatar-avoid], .mediasfu-sub-aspect--visible, .mediasfu-touch-buttons';

const overlaps = (a: SignAvatarRect, b: SignAvatarRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Where a `width` × `height` frame goes in a `viewport`: in `corner`, `margin` from the edges, then moved the shorter
 * way out of anything in `avoid` (up or down, or sideways), keeping `gap` from it. When the corner has no room left it
 * tries the corner beside it, then the one above or below, then the opposite one. Pure, so apps and tests can use it.
 */
export function placeSignAvatar(args: {
  corner: SignAvatarCorner; width: number; height: number;
  viewport: { width: number; height: number }; avoid?: SignAvatarRect[]; margin?: number; gap?: number;
}): SignAvatarPlacement {
  const { corner, width: w, height: h, viewport: vp } = args;
  const margin = args.margin ?? MARGIN;
  const gap = args.gap ?? 8;
  const avoid = (args.avoid || []).filter((r) => r.right - r.left > 0 && r.bottom - r.top > 0);
  const anchor = (c: SignAvatarCorner) => ({
    left: c[1] === 'l' ? margin : vp.width - margin - w,
    top: c[0] === 't' ? margin : vp.height - margin - h,
  });
  const flipH = (c: SignAvatarCorner) => `${c[0]}${c[1] === 'l' ? 'r' : 'l'}` as SignAvatarCorner;
  const flipV = (c: SignAvatarCorner) => `${c[0] === 't' ? 'b' : 't'}${c[1]}` as SignAvatarCorner;
  const order = [corner, flipH(corner), flipV(corner), flipV(flipH(corner))];
  for (const c of order) {
    let { left, top } = anchor(c);
    for (let i = 0; i < 8; i += 1) {
      const me = { left, top, right: left + w, bottom: top + h };
      const hit = avoid.find((r) => overlaps(me, { left: r.left - gap, top: r.top - gap, right: r.right + gap, bottom: r.bottom + gap }));
      if (!hit) break;
      // away from the corner's own edges: a bottom corner moves up, a right corner moves left
      const dy = c[0] === 'b' ? hit.top - gap - me.bottom : hit.bottom + gap - me.top;
      const dx = c[1] === 'r' ? hit.left - gap - me.right : hit.right + gap - me.left;
      if (Math.abs(dy) <= Math.abs(dx)) top += dy; else left += dx;
    }
    const me = { left, top, right: left + w, bottom: top + h };
    const inside = left >= margin - 0.5 && top >= margin - 0.5 && me.right <= vp.width - margin + 0.5 && me.bottom <= vp.height - margin + 0.5;
    const free = !avoid.some((r) => overlaps(me, r));
    if (inside && free) return { left: Math.round(left), top: Math.round(top), corner: c, clear: true };
  }
  const a = anchor(corner);
  return { left: Math.round(Math.max(0, a.left)), top: Math.round(Math.max(0, a.top)), corner, clear: false };
}

/** The rectangles on the page the floating avatar keeps clear of (`selector`, default `SIGN_AVATAR_AVOID_SELECTOR`). */
export function readSignAvatarObstacles(selector: string = SIGN_AVATAR_AVOID_SELECTOR, root?: Document): SignAvatarRect[] {
  const doc = root || (typeof document !== 'undefined' ? document : null);
  if (!doc) return [];
  const out: SignAvatarRect[] = [];
  doc.querySelectorAll(selector).forEach((el) => {
    if ((el as HTMLElement).closest?.('[data-sign-avatar-frame]')) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  });
  return out;
}

/**
 * The avatar's video, read every `everyMs` from where the room keeps its streams (refs that change without a render).
 * `read` runs only after mount, never while rendering.
 */
export function useSignAvatarStream(read: () => MediaStream | null, everyMs = 1000): MediaStream | null {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const reader = useRef(read);
  reader.current = read;
  useEffect(() => {
    const tick = () => {
      let next: MediaStream | null = null;
      try { next = reader.current() || null; } catch { next = null; }
      setStream((prev) => (prev === next ? prev : next));
    };
    tick();
    const t = setInterval(tick, everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return stream;
}

/** True while the assistant is in the room, read every `everyMs` (like `useSignAvatarStream`). */
export function useSignAvatarPresent(read: () => boolean, everyMs = 1000): boolean {
  const [present, setPresent] = useState(false);
  const reader = useRef(read);
  reader.current = read;
  useEffect(() => {
    const tick = () => {
      let next = false;
      try { next = !!reader.current(); } catch { next = false; }
      setPresent(next);
    };
    tick();
    const t = setInterval(tick, everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return present;
}

/** True for the assistant's participant (its tile gets the undock controls). */
export const isSignAvatarParticipant = (name: string | null | undefined): boolean =>
  String(name || '').toLowerCase() === SIGN_ASSIST_MEMBER;

// ---------------------------------------------------------------- the grid tile's controls

const iconButton = (dark: boolean): React.CSSProperties => ({
  minWidth: 32, height: 32, borderRadius: 8, border: 'none', padding: '0 8px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  background: dark ? MediasfuColors.hexToRgba(MediasfuColors.backgroundDark, 0.78) : 'rgba(255,255,255,0.92)', color: dark ? '#f8fafc' : '#0f172a',
  boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
});

/**
 * Inside the avatar's grid tile: "Undock" and "Pop out" while it is in the grid; a cover with "Dock here" while it is
 * floating or popped out. Nothing when undocking is turned off (`allowUndock: false`).
 */
export const SignAvatarTileControls: React.FC<{ isDarkMode?: boolean; options?: SignAssistUiOptions }> = ({ isDarkMode = true, options }) => {
  const dock = useSignAvatarDock();
  const ui = resolveSignAssistUi(options ?? roomOptions, isDarkMode);
  const l = ui.labels;
  // no room dock mounted: the avatar is a plain tile here
  if (!dock.allowUndock || !dock.attached) return null;
  if (dock.mode === 'floating' && !dock.frameShown) return null;
  if (dock.mode === 'grid') {
    return (
      <div data-testid="sign-avatar-tile-controls" style={{ position: 'absolute', top: 8, left: 8, display: 'flex', gap: 6, zIndex: 5 }}>
        <button type="button" aria-label={l.undockAvatar} title={l.undockAvatar} onClick={dock.undock} style={iconButton(isDarkMode)}>⇱</button>
        <button type="button" aria-label={l.popOutAvatar} title={l.popOutAvatar} onClick={() => { void dock.popOut(); }} style={iconButton(isDarkMode)}>⧉</button>
      </div>
    );
  }
  return (
    <div data-testid="sign-avatar-tile-placeholder"
      style={{ position: 'absolute', inset: 0, zIndex: 5, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: 10, background: isDarkMode ? MediasfuColors.hexToRgba(MediasfuColors.backgroundDark, 0.92) : 'rgba(241,245,249,0.95)', color: ui.theme.text, fontSize: 13, textAlign: 'center', padding: 12 }}>
      <span>{dock.mode === 'pip' ? l.avatarPoppedOut : l.avatarFloating}</span>
      <button type="button" onClick={dock.dock} style={iconButton(isDarkMode)}>{l.dockAvatar}</button>
    </div>
  );
};

// ---------------------------------------------------------------- the floating frame

export interface SignAvatarFrameProps {
  /** The avatar's video, or null while it has not arrived. */
  stream: MediaStream | null;
  /** The assistant's sign captions, newest last. */
  captions: SignAssistCaption[];
  dock: SignAvatarDockController;
  /** True when drawn inside the pop-out window (no dragging there). */
  popped: boolean;
  options?: SignAssistUiOptions;
  isDarkMode?: boolean;
  /** For the plain video picture-in-picture fallback: the frame's video element. */
  videoRef?: React.Ref<HTMLVideoElement>;
  /**
   * Where the dock placed the frame, clear of the control bar, captions and side panel (viewport pixels), and its width
   * on this screen. Without it the frame sits `16px` from its corner at `dock.width`. `clear: false` means no corner had
   * room (a phone with the side panel open): the frame then sits under the room's panels instead of over them.
   */
  placement?: { left: number; top: number; width: number; clear?: boolean } | null;
}

const cornerStyle = (corner: SignAvatarCorner): React.CSSProperties => ({
  ...(corner[0] === 't' ? { top: MARGIN } : { bottom: MARGIN }),
  ...(corner[1] === 'l' ? { left: MARGIN } : { right: MARGIN }),
});

/** The nearest corner to a point in the viewport. */
export const nearestCorner = (x: number, y: number, w: number, h: number): SignAvatarCorner =>
  `${y < h / 2 ? 't' : 'b'}${x < w / 2 ? 'l' : 'r'}` as SignAvatarCorner;

const AvatarVideo: React.FC<{ stream: MediaStream | null; label: string; videoRef?: React.Ref<HTMLVideoElement>; fill?: boolean }> = ({
  stream, label, videoRef, fill,
}) => {
  const own = useRef<HTMLVideoElement | null>(null);
  const setRef = useCallback((el: HTMLVideoElement | null) => {
    own.current = el;
    if (typeof videoRef === 'function') videoRef(el);
    else if (videoRef && typeof videoRef === 'object') (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
  }, [videoRef]);
  useEffect(() => {
    const el = own.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) el.play?.()?.catch?.(() => undefined);
  }, [stream]);
  return <video ref={setRef} autoPlay muted playsInline aria-label={label}
    style={{ width: '100%', display: 'block', background: '#0b1220', borderRadius: 8,
      // in the pop-out window the video takes what the title bar and captions leave
      ...(fill ? { flex: 1, minHeight: 0, height: '100%', objectFit: 'contain' } : { aspectRatio: '4 / 3', objectFit: 'cover' }) }} />;
};

/**
 * The SDK's floating avatar: a title bar to drag (or arrow keys; Shift and arrows resize), buttons for captions, next
 * corner, size, pop out and dock, the video, and the latest captions. Replace it with `uiOverrides.signAssistAvatarFrame`.
 */
export const ModernSignAvatarFrame: React.FC<SignAvatarFrameProps> = ({
  stream, captions, dock, popped, options, isDarkMode = true, videoRef, placement,
}) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const [drag, setDrag] = useState<{ left: number; top: number } | null>(null);
  const start = useRef<{ px: number; py: number; left: number; top: number; width: number; resize: boolean } | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const hintId = 'sign-avatar-move-hint';

  const onPointerDown = (resize: boolean) => (e: React.PointerEvent) => {
    if (popped || (e.target as HTMLElement).closest('button')) return;
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    start.current = { px: e.clientX, py: e.clientY, left: r.left, top: r.top, width: r.width || dock.width, resize };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    e.preventDefault();
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.px;
    if (s.resize) { dock.setWidth(s.width + (dock.corner[1] === 'r' ? -dx : dx)); return; }
    setDrag({ left: s.left + dx, top: s.top + (e.clientY - s.py) });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || s.resize || !drag) { setDrag(null); return; }
    const r = box.current?.getBoundingClientRect();
    const cx = drag.left + (r?.width || dock.width) / 2;
    const cy = drag.top + (r?.height || dock.width) / 2;
    setDrag(null);
    dock.moveTo(nearestCorner(cx, cy, window.innerWidth, window.innerHeight));
    void e;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k) || popped) return;
    e.preventDefault();
    if (e.shiftKey) { dock.resizeBy(k === 'ArrowRight' || k === 'ArrowUp' ? 40 : -40); return; }
    const [v, h] = [dock.corner[0], dock.corner[1]];
    if (k === 'ArrowLeft') dock.moveTo(`${v}l` as SignAvatarCorner);
    if (k === 'ArrowRight') dock.moveTo(`${v}r` as SignAvatarCorner);
    if (k === 'ArrowUp') dock.moveTo(`t${h}` as SignAvatarCorner);
    if (k === 'ArrowDown') dock.moveTo(`b${h}` as SignAvatarCorner);
  };

  const last = captions.slice(-2);
  const width = placement?.width ?? dock.width;
  // a narrow frame (a phone) keeps captions, pop out and hide; dragging and the handle still move and resize it
  const compact = !popped && width < SIGN_AVATAR_COMPACT_WIDTH;
  const btn = (label: string, text: string, onClick: () => void, pressed?: boolean) => (
    <button type="button" aria-label={label} title={label} onClick={onClick} {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})}
      // bigger targets on a phone (a compact frame)
      style={{ minWidth: compact ? 36 : 28, height: compact ? 36 : 28, borderRadius: compact ? 8 : 6, border: 'none', padding: '0 6px', fontSize: 13, cursor: 'pointer',
        background: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)', color: t.text }}>
      {text}
    </button>
  );
  const position: React.CSSProperties = popped ? { position: 'relative', width: '100%', height: '100vh' }
    : drag ? { position: 'fixed', left: drag.left, top: drag.top, width }
      : placement ? { position: 'fixed', left: placement.left, top: placement.top, width }
        : { position: 'fixed', ...cornerStyle(dock.corner), width };

  return (
    <div ref={box} role="region" aria-label={l.avatarFrameTitle} data-testid="sign-avatar-frame" data-sign-avatar-frame="" data-corner={dock.corner}
      className={ui.className('avatarFrame')}
      style={ui.style('avatarFrame', {
        ...position, zIndex: !popped && placement?.clear === false ? 999 : 2147483000, boxSizing: 'border-box', padding: 8, borderRadius: t.radius,
        background: isDarkMode ? MediasfuColors.hexToRgba(MediasfuColors.backgroundDark, 0.94) : 'rgba(255,255,255,0.97)', border: `1px solid ${t.border}`,
        boxShadow: '0 12px 32px rgba(0,0,0,0.35)', color: t.text, display: 'flex', flexDirection: 'column', gap: 6,
        // drawn on document.body or in the pop-out window: nothing to inherit a font from
        fontFamily: t.fontFamily || FONT,
        touchAction: 'none',
      })}>
      <div tabIndex={popped ? -1 : 0} role="group" aria-label={`${l.avatarFrameTitle}. ${popped ? '' : l.avatarMoveHint}`}
        aria-describedby={popped ? undefined : hintId}
        onPointerDown={onPointerDown(false)} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onKeyDown={onKeyDown}
        style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: popped ? 'default' : drag ? 'grabbing' : 'grab', userSelect: 'none' }}>
        {compact
          // no room for the title on a phone: a grip to drag by (the frame keeps its name for screen readers)
          ? <span aria-hidden="true" style={{ flex: 1, fontSize: 16, lineHeight: 1, color: t.mutedText, letterSpacing: 1 }}>⠿</span>
          : <span style={{ flex: 1, fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.avatarFrameTitle}</span>}
        {btn(dock.captions ? l.hideAvatarCaptions : l.showAvatarCaptions, 'CC', dock.toggleCaptions, dock.captions)}
        {!popped && !compact && btn(l.nextCorner, '↻', dock.nextCorner)}
        {!popped && !compact && btn(l.smaller, '−', () => dock.resizeBy(-40))}
        {!popped && !compact && btn(l.larger, '+', () => dock.resizeBy(40))}
        {popped ? btn(l.popInAvatar, '⇲', dock.popIn) : btn(l.popOutAvatar, '⧉', () => { void dock.popOut(); })}
        {btn(l.hideAvatar, '✕', dock.dismiss)}
      </div>
      <span id={hintId} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{l.avatarMoveHint}</span>
      {stream ? <AvatarVideo stream={stream} label={l.avatarFrameTitle} videoRef={videoRef} fill={popped} />
        : <div style={{ aspectRatio: '4 / 3', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: t.mutedText }}>{l.avatarWaiting}</div>}
      {dock.captions && last.length > 0 && (
        <div aria-live="polite" data-testid="sign-avatar-captions" style={{ fontSize: 13, lineHeight: 1.35 }}>
          {last.map((c, i) => <div key={`${c.at}-${i}`} style={{ opacity: i === last.length - 1 ? 1 : 0.65 }}>{c.text}</div>)}
        </div>
      )}
      {!popped && (
        <div aria-hidden="true" onPointerDown={onPointerDown(true)} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          style={{ position: 'absolute', bottom: 2, [dock.corner[1] === 'r' ? 'left' : 'right']: 2, width: 14, height: 14,
            cursor: dock.corner[1] === 'r' ? 'nesw-resize' : 'nwse-resize', borderBottom: `2px solid ${t.mutedText}`,
            [dock.corner[1] === 'r' ? 'borderLeft' : 'borderRight']: `2px solid ${t.mutedText}` } as React.CSSProperties} />
      )}
    </div>
  );
};

// ---------------------------------------------------------------- the connected dock (room level)

type PipWindow = Window & { document: Document };
type DocumentPictureInPicture = { requestWindow: (o?: { width?: number; height?: number }) => Promise<PipWindow> };

export interface ModernSignAvatarDockOptions {
  /** The avatar's video (the assistant's camera track), or null. */
  stream: MediaStream | null;
  captions?: SignAssistCaption[];
  options?: SignAssistUiOptions;
  isDarkMode?: boolean;
  /** `uiOverrides.signAssistAvatarFrame`. */
  frameOverride?: CustomComponentOverride<SignAvatarFrameProps>;
  /** The room: hiding the floating avatar is remembered for this room. */
  roomName?: string;
  /**
   * Whether the assistant is in the room. Nothing floats while it is not. Defaults to whether `stream` is set; the
   * room screens pass the participant list's answer, so the frame shows "Waiting…" until the video arrives.
   */
  present?: boolean;
  /** What the floating avatar keeps clear of. Default `SIGN_AVATAR_AVOID_SELECTOR`. */
  avoidSelector?: string;
}

/** The small button in the corner that brings a hidden avatar back over the room. */
export const SignAvatarRestoreButton: React.FC<{
  dock: SignAvatarDockController; options?: SignAssistUiOptions; isDarkMode?: boolean; placement?: { left: number; top: number; clear?: boolean } | null;
}> = ({ dock, options, isDarkMode = true, placement }) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const pos: React.CSSProperties = placement ? { left: placement.left, top: placement.top } : cornerStyle(dock.corner);
  return (
    <button type="button" data-testid="sign-avatar-restore" data-sign-avatar-frame="" aria-label={l.showAvatar} title={l.showAvatar}
      onClick={dock.restore} className={ui.className('avatarFrame')}
      style={{ position: 'fixed', ...pos, zIndex: placement?.clear === false ? 999 : 2147483000, height: RESTORE_SIZE, minWidth: RESTORE_SIZE, padding: '0 14px 0 10px',
        display: 'flex', alignItems: 'center', gap: 6, borderRadius: RESTORE_SIZE / 2, cursor: 'pointer', fontSize: 13, fontWeight: 600,
        fontFamily: t.fontFamily || FONT, color: t.text, border: `1px solid ${t.border}`,
        background: isDarkMode ? MediasfuColors.hexToRgba(MediasfuColors.backgroundDark, 0.94) : 'rgba(255,255,255,0.97)', boxShadow: '0 6px 18px rgba(0,0,0,0.3)' }}>
      <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>🤟</span>
      <span>{l.showAvatar}</span>
    </button>
  );
};
const RESTORE_SIZE = 44;
const RESTORE_WIDTH = 190;

/**
 * Where the frame (or the restore button) goes now, clear of the room's controls; read again on resize and every
 * second while shown (side panels and bars open and close without telling the dock).
 */
function useSignAvatarPlacement(active: boolean, corner: SignAvatarCorner, width: number, restore: boolean, selector: string) {
  const [placed, setPlaced] = useState<{ left: number; top: number; width: number; corner: SignAvatarCorner; clear: boolean } | null>(null);
  useEffect(() => {
    if (!active || typeof window === 'undefined') { setPlaced(null); return undefined; }
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const el = document.querySelector('[data-sign-avatar-frame]') as HTMLElement | null;
      const box = el?.getBoundingClientRect();
      const w = restore ? (box && box.width > 0 ? box.width : RESTORE_WIDTH) : signAvatarWidthFor(width, vw);
      const h = box && box.height > 0 ? box.height : (restore ? RESTORE_SIZE : Math.round(w * 0.75) + 60);
      const p = placeSignAvatar({ corner, width: w, height: h, viewport: { width: vw, height: vh }, avoid: readSignAvatarObstacles(selector) });
      setPlaced((prev) => (prev && prev.left === p.left && prev.top === p.top && prev.width === w && prev.corner === p.corner
        && prev.clear === p.clear ? prev : { left: p.left, top: p.top, width: w, corner: p.corner, clear: p.clear }));
    };
    measure();
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0;
    window.addEventListener('resize', measure);
    const t = setInterval(measure, 1000);
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      clearInterval(t);
    };
  }, [active, corner, width, restore, selector]);
  return placed;
}

/**
 * Draws the avatar out of the grid: floating over the whole page (a portal on `document.body`, bottom right by
 * default), or in the pop-out window; and, after the person hid it, the small button that brings it back. Rendered
 * once by the room screen; the grid tile's controls and the frame's buttons drive it.
 */
export const ModernSignAvatarDock: React.FC<ModernSignAvatarDockOptions> = ({
  stream, captions = [], options, isDarkMode = true, frameOverride, roomName, present, avoidSelector = SIGN_AVATAR_AVOID_SELECTOR,
}) => {
  const dock = useSignAvatarDock();
  const [pipWindow, setPipWindow] = useState<PipWindow | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fallbackVideo = useRef<HTMLVideoElement | null>(null);
  const Frame = React.useMemo(() => withOverride(frameOverride, ModernSignAvatarFrame), [frameOverride]);
  const inRoom = present ?? !!stream;

  useEffect(() => {
    configureSignAvatarDock({
      avatarDock: options?.avatarDock, allowUndock: options?.allowUndock, avatarCaptions: options?.avatarCaptions,
      avatarRestoreButton: options?.avatarRestoreButton, options, roomName,
    });
  }, [options, roomName]);

  const floating = inRoom && dock.allowUndock && dock.mode === 'floating';
  const shown = inRoom && dock.allowUndock && dock.mode !== 'grid';
  useEffect(() => {
    attachedDocks += 1; touch();
    return () => { attachedDocks -= 1; frameShown = false; touch(); };
  }, []);
  useEffect(() => { if (frameShown !== shown) { frameShown = shown; touch(); } }, [shown]);
  const restoring = inRoom && dock.allowUndock && dock.mode === 'grid' && dock.dismissed && dock.restoreButton;
  const placement = useSignAvatarPlacement(floating || restoring, dock.corner, dock.width, restoring, avoidSelector);

  // A video element for the plain picture-in-picture fallback, kept off screen.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.autoplay = true;
    v.setAttribute('aria-hidden', 'true');
    Object.assign(v.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', left: '-10px', top: '-10px' });
    document.body.appendChild(v);
    fallbackVideo.current = v;
    return () => { v.remove(); fallbackVideo.current = null; };
  }, []);
  useEffect(() => {
    const v = fallbackVideo.current;
    if (v && v.srcObject !== stream) { v.srcObject = stream; if (stream) v.play?.()?.catch?.(() => undefined); }
  }, [stream]);

  useEffect(() => {
    popOutImpl = async () => {
      const dpip = (window as unknown as { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture;
      if (dpip?.requestWindow) {
        try {
          const w = await dpip.requestWindow({ width: Math.max(getSignAvatarDockState().width, 240), height: 300 });
          w.document.body.style.margin = '0';
          w.document.body.style.background = isDarkMode ? '#0f172a' : '#ffffff';
          w.document.title = resolveSignAssistUi(options, isDarkMode).labels.avatarFrameTitle;
          w.addEventListener('pagehide', () => { setPipWindow(null); if (getSignAvatarDockState().mode === 'pip') set({ mode: 'floating' }); });
          setPipWindow(w);
          return true;
        } catch { /* refused or not allowed here: try the video window */ }
      }
      const v = fallbackVideo.current as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | null;
      if (v && stream && typeof v.requestPictureInPicture === 'function' && (document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled !== false) {
        try {
          await v.requestPictureInPicture();
          v.addEventListener('leavepictureinpicture', () => { if (getSignAvatarDockState().mode === 'pip') set({ mode: 'floating' }); }, { once: true });
          return true;
        } catch { /* refused */ }
      }
      return false;
    };
    popInImpl = () => {
      setPipWindow((w) => { try { w?.close(); } catch { /* gone */ } return null; });
      const d = document as Document & { pictureInPictureElement?: Element | null; exitPictureInPicture?: () => Promise<void> };
      if (d.pictureInPictureElement && d.exitPictureInPicture) void d.exitPictureInPicture().catch(() => undefined);
    };
    return () => { popOutImpl = null; popInImpl = null; };
  }, [stream, options, isDarkMode]);

  // Close the pop-out window when the room screen goes away.
  useEffect(() => () => { popInImpl?.(); }, []);

  if (!inRoom || !dock.allowUndock || typeof document === 'undefined') return null;
  if (dock.mode === 'grid') {
    return restoring ? createPortal(<SignAvatarRestoreButton dock={dock} options={options} isDarkMode={isDarkMode} placement={placement} />, document.body) : null;
  }
  const props: SignAvatarFrameProps = { stream, captions, dock, popped: false, options, isDarkMode, videoRef };
  if (dock.mode === 'pip') {
    return pipWindow ? createPortal(<Frame {...props} popped />, pipWindow.document.body) : null;
  }
  return createPortal(<Frame {...props} placement={placement} />, document.body);
};

export default ModernSignAvatarDock;
