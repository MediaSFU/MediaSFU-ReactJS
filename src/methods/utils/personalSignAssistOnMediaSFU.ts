import { readMediaSFURefusal, readMediaSFUReply } from './mediaSFURequest';

/**
 * Personal sign assist (MediaSFU Cloud): a participant turns on, for themself only,
 *
 * - "Sign for me": a signing avatar signs what is spoken, in a private tile only they see (never a room track), and
 * - "Caption my signing": their signing is read into captions for the room.
 *
 * The participant's own room credential is the auth (`MediaSFU-Room <roomName>:<secret>`, the `secret` the SDK holds
 * after create or join). No API key is needed, and the room owner's sign credit pays, as the owner set it.
 *
 *   POST /v1/rooms/:roomName/sign-assist/personal  { signForMe?, captionMySigning? }   (absent = unchanged; both false = off)
 *   GET  /v1/rooms/:roomName/sign-assist/personal  the same answer, with fresh view tokens
 *
 * Members never get prices in these answers.
 */

/** A short-lived token and where to use it (10 minutes; checked when a stream opens, an open stream keeps running). */
export interface PersonalSignAssistLink {
  url: string;
  token: string;
  expiresAt: string | number | null;
}

/** This participant's personal sign assist. */
export interface PersonalSignAssistState {
  member: string;
  signForMe: boolean;
  captionMySigning: boolean;
  /** The host already reads this member's signing: "Caption my signing" is effectively on. */
  readByHost: boolean;
  /** The room already shows a sign avatar tile: "Sign for me" adds nothing to watch. */
  inRoom: boolean;
  /** The private tile: only when `signForMe` and not `inRoom`, once the seat runs. */
  avatarView: PersonalSignAssistLink | null;
  /** The sign caption stream (as for room-level sign assist). */
  captions: PersonalSignAssistLink | null;
}

/** The room's sign assistant, as a member sees it (no money). */
export interface PersonalSignAssistRoom {
  state: 'off' | 'starting' | 'joining' | 'joined' | string;
  origin: 'create' | 'personal' | null | string;
  avatar: boolean;
  signers: string[];
  personalMembers: string[];
}

export type PersonalSignAssistResult =
  | { ok: true; personal: PersonalSignAssistState; signAssist: PersonalSignAssistRoom }
  | { ok: false; code: string; message: string; status: number };

export interface PersonalSignAssistOptions {
  /** The room's name. */
  roomName: string;
  /** This participant's room credential: the `secret` (apiToken) the SDK holds after create or join. */
  secret: string;
  /** Where MediaSFU's API is. Default `https://mediasfu.com`. */
  apiBase?: string;
}

export interface RequestPersonalSignAssistOptions extends PersonalSignAssistOptions {
  /** Turn "Sign for me" on or off. Absent: unchanged. */
  signForMe?: boolean;
  /** Turn "Caption my signing" on or off. Absent: unchanged. */
  captionMySigning?: boolean;
  /** Send even while the page unloads (used to turn both off on leave). */
  keepalive?: boolean;
}

export type RequestPersonalSignAssistType = (options: RequestPersonalSignAssistOptions) => Promise<PersonalSignAssistResult>;
export type GetPersonalSignAssistType = (options: PersonalSignAssistOptions) => Promise<PersonalSignAssistResult>;

const DEFAULT_API_BASE = 'https://mediasfu.com';
const ROOM_NAME_RE = /^[a-z0-9_-]{4,80}$/i;

/** The personal sign assist URL for a room. */
export const resolvePersonalSignAssistApi = (roomName: string, apiBase?: string): string =>
  `${(apiBase || DEFAULT_API_BASE).replace(/\/+$/, '')}/v1/rooms/${encodeURIComponent(roomName)}/sign-assist/personal`;

const refusal = (code: string, message: string, status = 0): PersonalSignAssistResult => ({ ok: false, code, message, status });

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const names = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is string => typeof n === 'string') : []);

const readLink = (v: unknown): PersonalSignAssistLink | null => {
  if (!isObject(v) || !str(v.url) || !str(v.token)) return null;
  const expiresAt = typeof v.expiresAt === 'string' || typeof v.expiresAt === 'number' ? v.expiresAt : null;
  return { url: str(v.url), token: str(v.token), expiresAt };
};

/** Reads the answer's `personal` and `signAssist`, with safe defaults for anything missing. */
export const readPersonalSignAssistAnswer = (body: unknown): { personal: PersonalSignAssistState; signAssist: PersonalSignAssistRoom } | null => {
  if (!isObject(body) || !isObject(body.personal)) return null;
  const p = body.personal;
  const s = isObject(body.signAssist) ? body.signAssist : {};
  return {
    personal: {
      member: str(p.member),
      signForMe: p.signForMe === true,
      captionMySigning: p.captionMySigning === true,
      readByHost: p.readByHost === true,
      inRoom: p.inRoom === true,
      avatarView: readLink(p.avatarView),
      captions: readLink(p.captions),
    },
    signAssist: {
      state: str(s.state) || 'off',
      origin: typeof s.origin === 'string' ? s.origin : null,
      avatar: s.avatar === true,
      signers: names(s.signers),
      personalMembers: names(s.personalMembers),
    },
  };
};

const callPersonal = async (
  options: PersonalSignAssistOptions,
  method: 'GET' | 'POST',
  body?: Record<string, boolean>,
  keepalive?: boolean,
): Promise<PersonalSignAssistResult> => {
  const { roomName, secret } = options || ({} as PersonalSignAssistOptions);
  if (!roomName || !ROOM_NAME_RE.test(roomName)) return refusal('SIGN_ASSIST_INVALID', 'Join the room first.');
  if (!secret || typeof secret !== 'string') return refusal('SIGN_ASSIST_NOT_A_MEMBER', 'Join the room first.');
  let response: Response;
  try {
    response = await fetch(resolvePersonalSignAssistApi(roomName, options.apiBase), {
      method,
      headers: {
        Authorization: `MediaSFU-Room ${roomName}:${secret}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      ...(keepalive ? { keepalive: true } : {}),
    });
  } catch {
    return refusal('SIGN_ASSIST_UNREACHABLE', 'Could not reach MediaSFU.');
  }
  const read = await readMediaSFUReply(response);
  if (!response.ok) {
    const { message, code } = readMediaSFURefusal(read, response.status);
    return refusal(code || `HTTP_${response.status}`, message, response.status);
  }
  const answer = readPersonalSignAssistAnswer(read.body);
  return answer ? { ok: true, ...answer } : refusal('SIGN_ASSIST_BAD_REPLY', 'Unexpected reply from MediaSFU.', response.status);
};

/**
 * Turns this participant's "Sign for me" and/or "Caption my signing" on or off. Send at least one of the two; both
 * `false` turns personal sign assist off (billing stops at once). Resolves the answer or `{ ok: false, code, message,
 * status }`; never throws on a refusal.
 */
export const requestPersonalSignAssistOnMediaSFU: RequestPersonalSignAssistType = async (options) => {
  const body: Record<string, boolean> = {};
  if (typeof options?.signForMe === 'boolean') body.signForMe = options.signForMe;
  if (typeof options?.captionMySigning === 'boolean') body.captionMySigning = options.captionMySigning;
  if (!Object.keys(body).length) return refusal('SIGN_ASSIST_INVALID', 'Choose "Sign for me" or "Caption my signing".');
  return callPersonal(options, 'POST', body, options.keepalive);
};

/** Reads this participant's personal sign assist, with fresh view tokens. */
export const getPersonalSignAssistOnMediaSFU: GetPersonalSignAssistType = (options) => callPersonal(options, 'GET');

// ------------------------------------------------------------------------------------------- the private avatar tile

const CRLFCRLF = [13, 10, 13, 10];
/** A part larger than this is not a frame (640x480 JPEG is far smaller); the reader resets instead of growing. */
const MAX_PART_BYTES = 8 * 1024 * 1024;

const indexOfSeq = (buf: Uint8Array, seq: number[], from: number, to: number): number => {
  outer: for (let i = from; i <= to - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (buf[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
};

const latin1 = (buf: Uint8Array, from: number, to: number): string => {
  let s = '';
  for (let i = from; i < to; i++) s += String.fromCharCode(buf[i]);
  return s;
};

/**
 * Parses a `multipart/x-mixed-replace` stream of JPEG parts by their `content-length`. Push chunks as they arrive (split
 * anywhere); `onFrame` gets each whole JPEG. Parts without a content-length are skipped.
 */
export const createSignAvatarFrameParser = (onFrame: (bytes: Uint8Array) => void) => {
  let buf = new Uint8Array(0);
  let start = 0;
  let need = -1; // body bytes still expected for the current part, after its headers
  const push = (chunk: Uint8Array) => {
    if (!chunk || !chunk.length) return;
    const left = buf.length - start;
    const next = new Uint8Array(left + chunk.length);
    next.set(buf.subarray(start), 0);
    next.set(chunk, left);
    buf = next;
    start = 0;
    for (;;) {
      if (need < 0) {
        const end = indexOfSeq(buf, CRLFCRLF, start, buf.length);
        if (end < 0) {
          if (buf.length - start > 64 * 1024) { buf = new Uint8Array(0); start = 0; } // no headers in 64 KB: garbage
          return;
        }
        const match = /content-length:\s*(\d+)/i.exec(latin1(buf, start, end));
        start = end + 4;
        const length = match ? Number(match[1]) : -1;
        if (length < 0 || length > MAX_PART_BYTES) continue; // not a frame part: look for the next headers
        need = length;
      }
      if (buf.length - start < need) return;
      const frame = buf.slice(start, start + need);
      start += need;
      need = -1;
      onFrame(frame);
    }
  };
  return { push };
};

export interface ReadSignAvatarViewOptions {
  /** `personal.avatarView.url`. */
  url: string;
  /** `personal.avatarView.token`. */
  token: string;
  /** Each JPEG frame (about 10 a second). */
  onFrame: (bytes: Uint8Array) => void;
  /** Abort to stop reading. */
  signal?: AbortSignal;
}

/**
 * How reading ended. `ok: true`: the stream ended ("Sign for me" was turned off, or the session ended) or was aborted.
 * Refusals: 401 `AVATAR_TOKEN_REQUIRED` (token expired: read the personal state again for a fresh one), 403
 * `NOT_A_VIEWER` (no longer on), 429 `TOO_MANY_VIEWERS` (at most 2 streams a member).
 */
export type ReadSignAvatarViewResult =
  | { ok: true; ended: 'stream-end' | 'aborted' }
  | { ok: false; code: string; message: string; status: number };

const VIEW_CODES: Record<number, string> = { 401: 'AVATAR_TOKEN_REQUIRED', 403: 'NOT_A_VIEWER', 429: 'TOO_MANY_VIEWERS' };

/**
 * Reads the private "Sign for me" avatar: fetches the view with the Bearer token (an `<img>` cannot send it) and hands
 * each JPEG to `onFrame`. Show it in a private tile, never in the room's grid.
 */
export const readSignAvatarView = async ({ url, token, onFrame, signal }: ReadSignAvatarViewOptions): Promise<ReadSignAvatarViewResult> => {
  if (!url || !token) return { ok: false, code: 'AVATAR_TOKEN_REQUIRED', message: 'No avatar view token.', status: 0 };
  let response: Response;
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
  } catch (e) {
    if (signal?.aborted) return { ok: true, ended: 'aborted' };
    return { ok: false, code: 'SIGN_ASSIST_UNREACHABLE', message: 'Could not reach the signing avatar.', status: 0 };
  }
  if (!response.ok) {
    const read = await readMediaSFUReply(response);
    const { message, code } = readMediaSFURefusal(read, response.status);
    return { ok: false, code: code || VIEW_CODES[response.status] || `HTTP_${response.status}`, message, status: response.status };
  }
  const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader?.();
  if (!reader) return { ok: false, code: 'SIGN_ASSIST_BAD_REPLY', message: 'The avatar view cannot be read here.', status: response.status };
  const parser = createSignAvatarFrameParser(onFrame);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { ok: true, ended: signal?.aborted ? 'aborted' : 'stream-end' };
      if (value) parser.push(value);
    }
  } catch {
    if (signal?.aborted) return { ok: true, ended: 'aborted' };
    return { ok: true, ended: 'stream-end' };
  } finally {
    try { reader.releaseLock(); } catch { /* already released */ }
  }
};
