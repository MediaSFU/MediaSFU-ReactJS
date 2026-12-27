/**
 * MediasfuMotion: the one shared motion layer for MediaSFU surfaces.
 *
 * Tokens (durations, easings, elevations) build on MediasfuAnimations and
 * MediasfuColors so every surface (tours, setup, modals, buttons, the control
 * bar, toasts) moves the same way. Effects are plain CSS keyframes and
 * transitions on transform-family properties and opacity only, so they run on
 * the compositor; nothing animates per frame in JavaScript. The individual
 * `scale` / `translate` / `rotate` properties are used where a surface already
 * carries an inline `transform`, so the two compose instead of fighting.
 *
 * Everything pauses while the tab is hidden and switches off under
 * `prefers-reduced-motion`.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MediasfuAnimations } from './MediasfuAnimations';
import { MediasfuColors } from './MediasfuColors';

export const MsMotion = {
  duration: {
    press: 120,
    quick: 160,
    base: 240,
    emphasis: 380,
    morph: 480,
    exit: 180,
  },
  easing: {
    standard: MediasfuAnimations.smooth,
    enter: MediasfuAnimations.emphasizedEnter,
    exit: MediasfuAnimations.emphasizedExit,
    spring: MediasfuAnimations.overshoot,
  },
  /** Focus ring, teal on both themes. */
  ring: 'rgba(45, 212, 191, 0.85)',
  /** Elevation shadows (1-5), the same scale MediasfuColors uses. */
  elevation: (level: number, isDarkMode: boolean): string => MediasfuColors.elevation(level, isDarkMode),
} as const;

/** The flag set on <html> while the page is hidden; pauses ms-* animations. */
export const MS_HIDDEN_FLAG = 'data-ms-hidden';
const STYLE_ID = 'mediasfu-motion-css';

export const msMotionCss = `
:root {
  --ms-dur-press: ${MsMotion.duration.press}ms;
  --ms-dur-quick: ${MsMotion.duration.quick}ms;
  --ms-dur-base: ${MsMotion.duration.base}ms;
  --ms-dur-emph: ${MsMotion.duration.emphasis}ms;
  --ms-dur-morph: ${MsMotion.duration.morph}ms;
  --ms-dur-exit: ${MsMotion.duration.exit}ms;
  --ms-ease-std: ${MsMotion.easing.standard};
  --ms-ease-enter: ${MsMotion.easing.enter};
  --ms-ease-exit: ${MsMotion.easing.exit};
  --ms-ease-spring: ${MsMotion.easing.spring};
  --ms-ring: ${MsMotion.ring};
}

/* Buttons: focus ring for keyboards only, a sheen on hover, a pop when a
   loading action completes. Press and hover lift stay in the components. */
.ms-btn { position: relative; isolation: isolate; -webkit-tap-highlight-color: transparent; }
.ms-btn:focus { outline: none; }
.ms-btn:focus-visible { outline: 2px solid var(--ms-ring); outline-offset: 2px; }
/* clip, not hidden: a hidden overflow lets a flex row press the button narrower than its own words. */
.ms-btn--sheen { overflow: hidden; overflow: clip; }
.ms-btn--sheen::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,0.26) 48%, transparent 64%);
  transform: translateX(-120%); opacity: 0; }
.ms-btn--sheen:hover:not(:disabled)::after { animation: ms-sheen 900ms var(--ms-ease-std) 1 both; }
.ms-btn--done { animation: ms-pop 520ms var(--ms-ease-spring) both; }
.ms-btn--done::before { content: ""; position: absolute; inset: -3px; border-radius: inherit; pointer-events: none;
  border: 2px solid var(--ms-ring); animation: ms-ring-out 640ms var(--ms-ease-enter) both; }
.ms-spin { animation: ms-spin 0.8s linear infinite; }

/* Control bar buttons. */
.ms-ctl { -webkit-tap-highlight-color: transparent;
  transition: translate var(--ms-dur-quick) var(--ms-ease-enter), scale var(--ms-dur-press) var(--ms-ease-enter); }
.ms-ctl:hover:not(:disabled) { translate: 0 -2px; }
.ms-ctl:active:not(:disabled) { scale: 0.9; transition-duration: 60ms; }
.ms-ctl:focus { outline: none; }
.ms-ctl:focus-visible { outline: 2px solid var(--ms-ring); outline-offset: 2px; border-radius: 12px; }

/* Modal and sheet surfaces: rise in, sink out, a hairline of light on top. */
.ms-surface { animation: ms-surface-in var(--ms-dur-emph) var(--ms-ease-enter) both; }
.ms-surface::before { content: ""; position: absolute; left: 14%; right: 14%; top: 0; height: 1px; z-index: 1;
  pointer-events: none; background: linear-gradient(90deg, transparent, rgba(94,234,212,0.75), rgba(56,189,248,0.6), transparent); }
.ms-surface button:focus-visible, .ms-surface [role="button"]:focus-visible,
.ms-surface input:focus-visible, .ms-surface select:focus-visible, .ms-surface textarea:focus-visible {
  outline: 2px solid var(--ms-ring); outline-offset: 2px; }
.ms-surface button:not(:disabled):active { scale: 0.97; }
.ms-surface--leaving { animation: ms-surface-out var(--ms-dur-exit) var(--ms-ease-exit) both !important; pointer-events: none !important; }
.ms-backdrop { animation: ms-fade-in var(--ms-dur-base) var(--ms-ease-std) both; }
.ms-backdrop--leaving { animation: ms-fade-out var(--ms-dur-exit) var(--ms-ease-exit) both !important; pointer-events: none !important; }
@media (pointer: coarse) and (max-width: 640px) {
  /* Small touch screens: a lighter blur keeps the modal entrance at 60 fps. */
  .ms-surface { backdrop-filter: blur(8px) !important; -webkit-backdrop-filter: blur(8px) !important; }
  .ms-backdrop { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
}

/* Toasts: spring in, with a bar that runs down with the auto-hide timer. */
.ms-toast { animation: ms-toast-in 460ms var(--ms-ease-spring) both; }
.ms-toast-timer { position: absolute; left: 10px; right: 10px; bottom: 0; height: 2px; border-radius: 2px;
  transform-origin: left center; pointer-events: none; opacity: 0.85;
  background: linear-gradient(90deg, #2dd4bf, #38bdf8); animation: ms-timer linear both; }

@keyframes ms-sheen { 0% { transform: translateX(-120%); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateX(120%); opacity: 0; } }
@keyframes ms-pop { 0% { scale: 1; } 40% { scale: 1.04; } 100% { scale: 1; } }
@keyframes ms-ring-out { from { opacity: 0.9; scale: 1; } to { opacity: 0; scale: 1.12; } }
@keyframes ms-spin { to { rotate: 360deg; } }
@keyframes ms-surface-in { from { opacity: 0; scale: 0.96; translate: 0 10px; } to { opacity: 1; scale: 1; translate: 0 0; } }
@keyframes ms-surface-out { from { opacity: 1; scale: 1; translate: 0 0; } to { opacity: 0; scale: 0.97; translate: 0 6px; } }
@keyframes ms-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes ms-fade-out { from { opacity: 1; } to { opacity: 0; } }
@keyframes ms-toast-in { from { opacity: 0; scale: 0.96; translate: 0 -14px; } to { opacity: 1; scale: 1; translate: 0 0; } }
@keyframes ms-timer { from { transform: scaleX(1); } to { transform: scaleX(0); } }

html[${MS_HIDDEN_FLAG}] [class*="ms-"], html[${MS_HIDDEN_FLAG}] [class*="ms-"]::before,
html[${MS_HIDDEN_FLAG}] [class*="ms-"]::after { animation-play-state: paused !important; }

@media (prefers-reduced-motion: reduce) {
  .ms-surface, .ms-surface--leaving, .ms-backdrop, .ms-backdrop--leaving, .ms-toast,
  .ms-btn--done, .ms-btn--done::before, .ms-btn--sheen::after { animation: none !important; }
  .ms-btn--sheen::after, .ms-btn--done::before, .ms-toast-timer { display: none !important; }
  .ms-toast-timer { animation: none !important; }
  .ms-spin { animation-duration: 2.4s !important; }
  .ms-ctl { transition: none !important; }
  .ms-ctl:hover:not(:disabled), .ms-ctl:active:not(:disabled), .ms-surface button:not(:disabled):active { translate: none; scale: none; }
}
`;

let hiddenListener: (() => void) | null = null;

/**
 * Inject the motion sheet once per document and start the hidden-tab pause.
 * Safe to call from every component that uses ms-* classes.
 */
export const ensureMotionStyles = (): void => {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(STYLE_ID)) {
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = msMotionCss;
    document.head.appendChild(el);
  }
  if (!hiddenListener) {
    hiddenListener = () => {
      if (document.hidden) document.documentElement.setAttribute(MS_HIDDEN_FLAG, '');
      else document.documentElement.removeAttribute(MS_HIDDEN_FLAG);
    };
    document.addEventListener('visibilitychange', hiddenListener);
    hiddenListener();
  }
};

/** Whether the user asked for reduced motion. */
export const prefersReducedMotion = (): boolean => {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/**
 * Keep a surface mounted for `exitMs` after it is hidden, so it can play its
 * exit. `leaving` is true during that window. Under reduced motion it unmounts
 * at once.
 */
export const usePresence = (visible: boolean, exitMs: number = MsMotion.duration.exit) => {
  const [present, setPresent] = useState(visible);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (visible) {
      setPresent(true);
      setLeaving(false);
      return;
    }
    if (!present) return;
    if (prefersReducedMotion() || exitMs <= 0) {
      setPresent(false);
      return;
    }
    setLeaving(true);
    const t = window.setTimeout(() => {
      setPresent(false);
      setLeaving(false);
    }, exitMs);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, exitMs]);
  return { present: visible || present, leaving: !visible && leaving };
};

// Open dialogs, newest last: Escape and the Tab trap act on the top one only.
const dialogStack: HTMLElement[] = [];
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Dialog focus handling: move focus in on open, keep Tab inside, close on
 * Escape (top dialog only), and give focus back to where it was on close.
 */
export const useDialogFocus = (
  ref: React.RefObject<HTMLElement | null>,
  active: boolean,
  onDismiss?: () => void,
) => {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    const node = ref.current;
    if (!active || !node || typeof document === 'undefined') return;
    const before = document.activeElement as HTMLElement | null;
    dialogStack.push(node);
    if (!node.contains(document.activeElement)) {
      const first = node.querySelector<HTMLElement>(FOCUSABLE);
      if (first) first.focus({ preventScroll: true });
      else {
        if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
        node.focus({ preventScroll: true });
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== node) return;
      if (e.key === 'Escape' && dismissRef.current) {
        e.stopPropagation();
        dismissRef.current();
      } else if (e.key === 'Tab') {
        const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (!items.length) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const current = document.activeElement as HTMLElement | null;
        if (e.shiftKey && (current === first || !node.contains(current))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (current === last || !node.contains(current))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = dialogStack.lastIndexOf(node);
      if (i >= 0) dialogStack.splice(i, 1);
      if (before && typeof before.focus === 'function' && document.contains(before)) {
        before.focus({ preventScroll: true });
      }
    };
  }, [ref, active]);
};

/**
 * Exit motion for surfaces that unmount the moment they close: when the
 * component unmounts, an inert copy of its node (and of the backdrop just
 * before it) plays the exit and removes itself. No change is needed in the
 * component's own open/close logic.
 */
export const useGhostExit = (ref: React.RefObject<HTMLElement | null>, enabled: boolean) => {
  const parentRef = useRef<Node | null>(null);
  useLayoutEffect(() => {
    if (!enabled) return;
    parentRef.current = ref.current?.parentNode ?? null;
    const node = ref.current;
    // The backdrop is a sibling that React removes before this cleanup runs,
    // so find it while the surface is mounted.
    const prev = node?.previousElementSibling ?? null;
    const backdrop = prev && prev.classList.contains('ms-backdrop') ? prev : null;
    return () => {
      if (!node || prefersReducedMotion() || typeof document === 'undefined') return;
      const parent = node.parentNode ?? parentRef.current ?? document.body;
      // Copy now, while the node is intact; insert only once the commit has
      // finished and the node is really gone (a StrictMode re-run or a
      // re-render keeps it connected, and then there is nothing to animate).
      const copies: Array<[HTMLElement, string]> = [];
      const copyOf = (src: Element, cls: string) => {
        const copy = src.cloneNode(true) as HTMLElement;
        copy.classList.add(cls);
        copy.setAttribute('aria-hidden', 'true');
        copy.removeAttribute('id');
        copy.removeAttribute('role');
        copy.removeAttribute('aria-modal');
        copy.style.pointerEvents = 'none';
        (copy as HTMLElement & { inert?: boolean }).inert = true;
        copies.push([copy, cls]);
      };
      if (backdrop) copyOf(backdrop, 'ms-backdrop--leaving');
      copyOf(node, 'ms-surface--leaving');
      queueMicrotask(() => {
        if (node.isConnected || !(parent as Node).isConnected) return;
        copies.forEach(([copy]) => parent.appendChild(copy));
        window.setTimeout(() => copies.forEach(([copy]) => copy.remove()), MsMotion.duration.exit + 40);
      });
    };
  }, [ref, enabled]);
};

/** Renders nothing; injects the motion sheet. For hosts that prefer JSX. */
export const MotionStyles: React.FC = () => {
  useEffect(() => ensureMotionStyles(), []);
  return null;
};

export default MsMotion;
