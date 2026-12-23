import type { CreateJoinRoomError, SignAssistLanguage, SignAssistStatus } from '../../@types/types';
import { buildMediaSFURequestBody, readMediaSFURefusal, readMediaSFUReply } from './mediaSFURequest';

/**
 * Sign assist REST helpers (MediaSFU Cloud): read the sign-language assistant's state in a room the account created
 * with `signAssist`, or stop it early. Both use the account's API key, like room create.
 *
 *   GET  /v1/rooms/:roomName/sign-assist        state, minutes and charge so far, and where to read its captions
 *   POST /v1/rooms/:roomName/sign-assist/stop   stop the assistant now; billing stops with it
 *   POST /v1/rooms/:roomName/sign-assist/signers { signers }   change whose signing is read, while the room runs
 *   POST /v1/rooms/:roomName/sign-assist/output-language { outputLanguage }   change the language readings come out in
 *   GET  /v1/sign-assist/languages               the sign languages a create can ask for now
 */

export interface SignAssistOnMediaSFUOptions {
  /** The room's name, as the create answered it (`roomName`). */
  roomName: string;
  apiUserName: string;
  apiKey: string;
  /** A MediaSFU Cloud link, when not the default. Community Edition servers have no sign assistant. */
  localLink?: string;
  /**
   * Stop and signers changes: fields to send in the request body, for server fields this SDK does not type yet. The status read
   * (a GET) sends no body.
   */
  extra?: Record<string, unknown>;
}

export type SignAssistOnMediaSFUResult =
  | { success: true; data: SignAssistStatus; raw?: Record<string, unknown> }
  | { success: false; data: CreateJoinRoomError; raw?: Record<string, unknown> };

export type SignAssistOnMediaSFUType = (options: SignAssistOnMediaSFUOptions) => Promise<SignAssistOnMediaSFUResult>;

const DEFAULT_ROOMS_API = 'https://mediasfu.com/v1/rooms/';
const ROOM_NAME_RE = /^[a-z0-9_-]{4,80}$/i;

/** The sign-assist URL for a room, or null where there is no sign assistant (a Community Edition `localLink`). */
export const resolveSignAssistApi = (
  localLink: string | undefined,
  roomName: string,
  action: boolean | 'stop' | 'signers' | 'output-language' = false,
): string | null => {
  const link = localLink?.trim();
  let base: string;
  if (!link) {
    base = DEFAULT_ROOMS_API;
  } else if (link.includes('mediasfu.com')) {
    const trimmed = link.replace(/\/$/, '');
    base = trimmed.includes('/v1/rooms') ? `${trimmed}/` : `${trimmed}/v1/rooms/`;
  } else {
    return null;
  }
  const tail = action === true || action === 'stop' ? '/stop' : typeof action === 'string' ? `/${action}` : '';
  return `${base}${encodeURIComponent(roomName)}/sign-assist${tail}`;
};

const invalid = (error: string, code?: string): SignAssistOnMediaSFUResult => ({
  success: false,
  data: code ? { error, code } : { error },
});

const callSignAssist = async (
  { roomName, apiUserName, apiKey, localLink, extra }: SignAssistOnMediaSFUOptions,
  action: 'read' | 'stop' | 'signers' | 'output-language',
  fields: Record<string, unknown> = {},
): Promise<SignAssistOnMediaSFUResult> => {
  const verb = action === 'signers' ? 'change the signers of' : action === 'output-language' ? 'change the output language of' : action;
  const post = action !== 'read';
  if (
    !apiUserName ||
    !apiKey ||
    apiUserName === 'yourAPIUSERNAME' ||
    apiKey === 'yourAPIKEY' ||
    apiKey.length !== 64 ||
    apiUserName.length < 6
  ) {
    return invalid('Invalid credentials');
  }
  if (typeof roomName !== 'string' || !ROOM_NAME_RE.test(roomName)) {
    return invalid('Invalid room name');
  }
  const url = resolveSignAssistApi(localLink, roomName, action === 'read' ? false : action);
  if (!url) {
    return invalid('Sign assist is available on MediaSFU Cloud only', 'SIGN_ASSIST_UNAVAILABLE');
  }

  try {
    const body = post ? buildMediaSFURequestBody(fields, extra) : {};
    const response = await fetch(url, {
      method: post ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiUserName}:${apiKey}`,
      },
      ...(post && Object.keys(body).length ? { body: JSON.stringify(body) } : {}),
    });
    const reply = await readMediaSFUReply(response);
    const raw = reply.raw ? { raw: reply.raw } : {};
    const block = (reply.body as { signAssist?: SignAssistStatus } | undefined)?.signAssist;
    if (response.ok && block && typeof block === 'object') {
      return { success: true, data: block, ...raw };
    }
    const refusal = readMediaSFURefusal(reply, response.status);
    const data: CreateJoinRoomError = { error: `Unable to ${verb} sign assist, ${refusal.message}`, status: response.status };
    if (refusal.code) data.code = refusal.code;
    return { success: false, data, ...raw };
  } catch (error) {
    return invalid(`Unable to ${verb} sign assist, ${(error as Error)?.message || 'unknown error'}`);
  }
};

/**
 * Reads the sign-language assistant in a room: its state (`starting`, `joining`, `joined`, `ended`), minutes and charge
 * so far, and `captions` ({ url, token, expiresAt }) for reading its captions in your own player while it is in the room.
 * A room without an assistant answers `code: 'SIGN_ASSIST_NOT_FOUND'`.
 *
 * @example
 * ```typescript
 * const status = await getSignAssistOnMediaSFU({ roomName: created.roomName, apiUserName, apiKey });
 * if (status.success) console.log(status.data.state, status.data.minutes);
 * ```
 */
export const getSignAssistOnMediaSFU: SignAssistOnMediaSFUType = (options) => callSignAssist(options, 'read');

/**
 * Stops the sign-language assistant in a room now; billing stops with it. Answers the final state (`ended`).
 *
 * @example
 * ```typescript
 * const stopped = await stopSignAssistOnMediaSFU({ roomName: created.roomName, apiUserName, apiKey });
 * if (stopped.success) console.log(stopped.data.chargedUsd);
 * ```
 */
export const stopSignAssistOnMediaSFU: SignAssistOnMediaSFUType = (options) => callSignAssist(options, 'stop');

/** A signer: a participant name of 2-10 letters or digits, starting with a letter (MediaSFU's rule). */
export const SIGN_ASSIST_SIGNER_RE = /^[a-z][a-z0-9]{1,9}$/i;
/** At most this many signers per assistant. */
export const SIGN_ASSIST_MAX_SIGNERS = 4;

export interface UpdateSignAssistSignersOptions extends SignAssistOnMediaSFUOptions {
  /**
   * Whose signing the assistant reads from now on: participant names, 2-10 letters or digits starting with a letter,
   * at most 4, never the assistant's own (`capsign`). A guest who has not joined yet can be named by the exact name
   * they will join with. An empty list is avatar-only, refused while the assistant speaks (voice) or has no avatar.
   */
  signers: string[];
}

export type UpdateSignAssistSignersType = (options: UpdateSignAssistSignersOptions) => Promise<SignAssistOnMediaSFUResult>;

/**
 * Changes whose signing the assistant reads while the room runs. MediaSFU answers the status with the new `signers`
 * and the rate in force from the next started minute (more signers cost more a minute). Refusals: 400
 * `SIGN_ASSIST_INVALID` (bad names, or an empty list while voice is on), 402 `SIGN_CREDITS_REQUIRED`, 404
 * `SIGN_ASSIST_NOT_FOUND` or `SIGN_ASSIST_ENDED`, 409 `SIGN_ASSIST_STARTING` or `SIGN_ASSIST_CHANGE_CONFLICT`.
 * Needs the MediaSFU release with `POST /v1/rooms/:roomName/sign-assist/signers` (Dec 2026).
 *
 * @example
 * ```typescript
 * const changed = await updateSignAssistSignersOnMediaSFU({ roomName, signers: ['host01', 'guest7'], apiUserName, apiKey });
 * if (changed.success) console.log(changed.data.signers, changed.data.ratePerMinuteUsd);
 * ```
 */
export const updateSignAssistSignersOnMediaSFU: UpdateSignAssistSignersType = async (options) => {
  const signers = options?.signers;
  if (!Array.isArray(signers) || signers.length > SIGN_ASSIST_MAX_SIGNERS
    || signers.some((s) => typeof s !== 'string' || !SIGN_ASSIST_SIGNER_RE.test(s) || s.toLowerCase() === 'capsign')) {
    return invalid(
      `Invalid params, signers must list 0 to ${SIGN_ASSIST_MAX_SIGNERS} names of 2-10 letters or digits, starting with a letter`,
      'SIGN_ASSIST_INVALID',
    );
  }
  return callSignAssist(options, 'signers', { signers: Array.from(new Set(signers)) });
};

/** MediaSFU takes only `outputLanguage` here, so there is no `extra`. */
export interface UpdateSignAssistOutputLanguageOptions extends Omit<SignAssistOnMediaSFUOptions, 'extra'> {
  /** The language sign readings come out in from now on: a code such as `'fr'`, `'es'` or `'pt-BR'`; `''` is English. */
  outputLanguage: string;
}

export type UpdateSignAssistOutputLanguageType = (options: UpdateSignAssistOutputLanguageOptions) => Promise<SignAssistOnMediaSFUResult>;

/**
 * Changes the language sign readings come out in (captions from signing, the spoken voice and the caption stream) while
 * the room runs. It does not change the sign language the avatar signs in, or the price. MediaSFU answers the status with
 * the new `outputLanguage` (`''` for English). Refusals: 400 `SIGN_ASSIST_LANGUAGE_UNSUPPORTED`, 404
 * `SIGN_ASSIST_NOT_FOUND` or `SIGN_ASSIST_ENDED`, 409 `SIGN_ASSIST_STARTING`, 502 `SIGN_ASSIST_LANGUAGE_UNAVAILABLE`
 * (nothing changed). An older MediaSFU answers 404 without a code: readings stay in English.
 *
 * @example
 * ```typescript
 * const changed = await updateSignAssistOutputLanguageOnMediaSFU({ roomName, outputLanguage: 'fr', apiUserName, apiKey });
 * if (changed.success) console.log(changed.data.outputLanguage);
 * ```
 */
export const updateSignAssistOutputLanguageOnMediaSFU: UpdateSignAssistOutputLanguageType = async (options) => {
  const outputLanguage = options?.outputLanguage;
  if (typeof outputLanguage !== 'string') {
    return invalid("Invalid params, outputLanguage must be a language code, or '' for English", 'SIGN_ASSIST_INVALID');
  }
  const { roomName, apiUserName, apiKey, localLink } = options;
  return callSignAssist({ roomName, apiUserName, apiKey, localLink }, 'output-language', { outputLanguage: outputLanguage.trim() });
};

export interface SignAssistLanguagesOptions {
  apiUserName: string;
  apiKey: string;
  /** A MediaSFU Cloud link, when not the default. Community Edition servers have no sign assistant. */
  localLink?: string;
}

export type SignAssistLanguagesResult =
  | { success: true; data: SignAssistLanguage[] }
  | { success: false; data: CreateJoinRoomError };

export type GetSignAssistLanguagesType = (options: SignAssistLanguagesOptions) => Promise<SignAssistLanguagesResult>;

/** The sign-language list URL, or null where there is no sign assistant (a Community Edition `localLink`). */
export const resolveSignAssistLanguagesApi = (localLink: string | undefined): string | null => {
  const link = localLink?.trim();
  if (!link) return 'https://mediasfu.com/v1/sign-assist/languages';
  if (!link.includes('mediasfu.com')) return null;
  return `${link.replace(/\/$/, '').replace(/\/v1\/rooms$/, '')}/v1/sign-assist/languages`;
};

/**
 * The sign languages a create can ask for now (`signAssist.signLanguage`), as MediaSFU lists them: American Sign
 * Language always, others while MediaSFU offers them. A language with `readsSigning: false` is avatar only. Screens
 * offer only what this answers. An older MediaSFU answers 404: treat that as American Sign Language only.
 *
 * @example
 * ```typescript
 * const langs = await getSignAssistLanguagesOnMediaSFU({ apiUserName, apiKey });
 * if (langs.success) console.log(langs.data.map((l) => l.label));
 * ```
 */
export const getSignAssistLanguagesOnMediaSFU: GetSignAssistLanguagesType = async ({ apiUserName, apiKey, localLink }) => {
  if (!apiUserName || !apiKey || apiUserName === 'yourAPIUSERNAME' || apiKey === 'yourAPIKEY' || apiKey.length !== 64 || apiUserName.length < 6) {
    return { success: false, data: { error: 'Invalid credentials' } };
  }
  const url = resolveSignAssistLanguagesApi(localLink);
  if (!url) return { success: false, data: { error: 'Sign assist is available on MediaSFU Cloud only', code: 'SIGN_ASSIST_UNAVAILABLE' } };
  try {
    const response = await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${apiUserName}:${apiKey}` } });
    const reply = await readMediaSFUReply(response);
    const list = (reply.body as { signLanguages?: unknown } | undefined)?.signLanguages;
    if (response.ok && Array.isArray(list)) {
      const data = list
        .filter((l): l is SignAssistLanguage => !!l && typeof (l as SignAssistLanguage).code === 'string' && typeof (l as SignAssistLanguage).label === 'string')
        .map((l) => ({ code: l.code, label: l.label, ...(l.short ? { short: l.short } : {}), readsSigning: l.readsSigning !== false, ...(l.default ? { default: true } : {}) }));
      return { success: true, data };
    }
    const refusal = readMediaSFURefusal(reply, response.status);
    const data: CreateJoinRoomError = { error: `Unable to read sign languages, ${refusal.message}`, status: response.status };
    if (refusal.code) data.code = refusal.code;
    return { success: false, data };
  } catch (error) {
    return { success: false, data: { error: `Unable to read sign languages, ${(error as Error)?.message || 'unknown error'}` } };
  }
};
