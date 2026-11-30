// breakout-rooms-v2 (Nov 28 2026): the client side of the server-owned breakout timer.
// The server owns the deadline (endsAt, epoch ms) and ends the rooms itself; clients only show it. serverNow (the server's
// clock when it sent the update) corrects for a client clock that is off. One store per page: a meeting page joins one room.

export interface BreakoutTimerState {
  /** Deadline on this client's clock (ms), or null when no timer runs. */
  endsAt: number | null;
  /** The timer's length as the host set it (seconds), when known. */
  timerSeconds: number | null;
}

export interface BreakoutTimerUpdate {
  endsAt?: number | null;
  serverNow?: number | null;
  timerSeconds?: number | null;
}

type Listener = (state: BreakoutTimerState) => void;

/** The warning comes this long before the end. */
export const BREAKOUT_WARNING_MS = 60_000;

let state: BreakoutTimerState = { endsAt: null, timerSeconds: null };
const listeners = new Set<Listener>();
let warningTimer: ReturnType<typeof setTimeout> | null = null;

const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

function emit() {
  for (const listener of listeners) {
    try { listener(state); } catch { /* a listener's error is its own */ }
  }
}

/**
 * Apply a server update. Returns the new state. `now` is for tests.
 */
export function setBreakoutTimer(update: BreakoutTimerUpdate | null | undefined, now: number = Date.now()): BreakoutTimerState {
  const serverEndsAt = finite(update?.endsAt);
  const serverNow = finite(update?.serverNow);
  const skew = serverNow !== null ? now - serverNow : 0;
  state = {
    endsAt: serverEndsAt !== null ? serverEndsAt + skew : null,
    timerSeconds: finite(update?.timerSeconds),
  };
  emit();
  return state;
}

export function clearBreakoutTimer(): void {
  if (warningTimer) { clearTimeout(warningTimer); warningTimer = null; }
  if (state.endsAt === null && state.timerSeconds === null) return;
  state = { endsAt: null, timerSeconds: null };
  emit();
}

export function getBreakoutTimer(): BreakoutTimerState {
  return state;
}

/** Milliseconds left (0 when over), or null when no timer runs. */
export function breakoutRemainingMs(now: number = Date.now()): number | null {
  return state.endsAt === null ? null : Math.max(0, state.endsAt - now);
}

export function subscribeBreakoutTimer(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** "4:05", "1:02:03". */
export function formatBreakoutRemaining(ms: number | null): string {
  if (ms === null) return '';
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * Schedule the "returning to the main room" warning for the current deadline (once per deadline; a new deadline
 * replaces it). Nothing is scheduled when the deadline is already inside the warning window.
 */
export function scheduleBreakoutWarning(warn: () => void, now: number = Date.now()): void {
  if (warningTimer) { clearTimeout(warningTimer); warningTimer = null; }
  if (state.endsAt === null) return;
  const at = state.endsAt - BREAKOUT_WARNING_MS;
  if (at <= now) return;
  warningTimer = setTimeout(() => {
    warningTimer = null;
    try { warn(); } catch { /* ignore */ }
  }, at - now);
}

/** Timer lengths offered when starting breakout rooms (seconds; 0 = no timer). Server bounds: 60 s to 8 h. */
export const BREAKOUT_DURATION_CHOICES: { label: string; seconds: number }[] = [
  { label: 'No timer', seconds: 0 },
  { label: '5 min', seconds: 300 },
  { label: '10 min', seconds: 600 },
  { label: '15 min', seconds: 900 },
  { label: '20 min', seconds: 1200 },
  { label: '30 min', seconds: 1800 },
  { label: '45 min', seconds: 2700 },
  { label: '60 min', seconds: 3600 },
];

export interface BreakoutValidationResult {
  ok: boolean;
  reason?: string;
}

/**
 * The host's room plan, checked before it is sent, with the server's own reasons (the server checks again).
 * Starting needs at least one assigned participant and no empty room; an edit of running rooms may leave rooms empty.
 * A name may be in one room only.
 */
export function validateBreakoutRooms({
  rooms,
  itemPageLimit,
  allowEmptyRooms = false,
}: {
  rooms: { name: string }[][];
  itemPageLimit?: number;
  allowEmptyRooms?: boolean;
}): BreakoutValidationResult {
  if (!Array.isArray(rooms) || rooms.length === 0) return { ok: false, reason: 'Add at least one breakout room' };
  const limit = typeof itemPageLimit === 'number' && itemPageLimit > 0 ? itemPageLimit : Infinity;
  const seen = new Map<string, number>();
  let assigned = 0;
  for (let i = 0; i < rooms.length; i++) {
    const room = rooms[i] || [];
    const label = `Room ${i + 1}`;
    if (room.length === 0 && !allowEmptyRooms) return { ok: false, reason: `${label} is empty` };
    if (room.length > limit) return { ok: false, reason: `${label} has more than ${limit} participants` };
    for (const participant of room) {
      const name = participant?.name;
      if (!name) return { ok: false, reason: `${label} has a participant without a valid name` };
      const other = seen.get(name);
      if (other !== undefined) {
        return { ok: false, reason: other === i + 1 ? `${name} is listed twice in ${label}` : `${name} is in both Room ${other} and ${label}` };
      }
      seen.set(name, i + 1);
      assigned++;
    }
  }
  if (!allowEmptyRooms && assigned === 0) return { ok: false, reason: 'Assign at least one participant' };
  return { ok: true };
}
