/**
 * Sign assist in the modern screens (sign-assist-modern-ui-v1, Dec 2026).
 *
 * Plain wording for the codes MediaSFU answers when it refuses the sign-language assistant, what a create answered
 * (so the room can show and stop the assistant), and which room captions came from it. Prices are never set here:
 * the server sends the rate, and the screens only show it.
 */
import type { SignAssistCreateResult, SignAssistLanguage, SignAssistLanguageFields } from '../../@types/types';

/** Where a refusal for credit or access sends people. `null` on a screen hides the link (store builds). */
export const DEFAULT_SIGN_CREDIT_PURCHASE_URL = 'https://mediasfu.com/dashboard';

/** The assistant's participant name in the room. */
export const SIGN_ASSIST_MEMBER = 'capsign';

export interface SignAssistRefusalCopy {
  code: string;
  title: string;
  message: string;
  /** True when sign credit or account access fixes it: the screen offers the purchase link. */
  needsCredit: boolean;
}

const COPY: Record<string, Omit<SignAssistRefusalCopy, 'code'>> = {
  SIGN_CREDITS_REQUIRED: {
    title: 'Not enough sign credit',
    message: 'The sign language assistant is paid from sign credit, separate from meeting minutes. Add sign credit, or create the room without the assistant.',
    needsCredit: true,
  },
  SIGN_CREDITS_TOO_LOW_FOR_LENGTH: {
    title: 'Not enough sign credit for this length',
    message: 'Your sign credit does not cover a room this long. Pick a shorter length, add sign credit, or create the room without the assistant.',
    needsCredit: true,
  },
  SIGN_ASSIST_NOT_ENABLED: {
    title: 'Sign assist is not on for this account',
    message: 'Turn on sign assist from your MediaSFU dashboard, or create the room without the assistant.',
    needsCredit: true,
  },
  SIGN_ASSIST_SUBSCRIPTION_REQUIRED: {
    title: 'Sign assist needs a paid plan',
    message: 'Upgrade from your MediaSFU dashboard, or create the room without the assistant.',
    needsCredit: true,
  },
  SIGN_ASSIST_UNAVAILABLE: {
    title: 'The assistant is not available right now',
    message: 'Try again in a few minutes, or turn the assistant off to create the room now.',
    needsCredit: false,
  },
  SIGN_ASSIST_BUSY: {
    title: 'The assistant is busy',
    message: 'Every assistant is in a room right now. Try again shortly, or create the room without it.',
    needsCredit: false,
  },
  SIGN_ASSIST_KEY_NOT_ALLOWED: {
    title: 'This key cannot ask for the assistant',
    message: 'Sign assist needs your account API key. Sandbox, disposable and widget keys cannot ask for it.',
    needsCredit: false,
  },
  SIGN_ASSIST_PRODUCTION_ONLY: {
    title: 'Sign assist needs a production key',
    message: 'The assistant runs with a production API key only.',
    needsCredit: false,
  },
  SIGN_ASSIST_INVALID: {
    title: 'Check the sign assist settings',
    message: 'Signer names are 2 to 10 letters or digits, starting with a letter, and at most 4.',
    needsCredit: false,
  },
  SIGN_LANGUAGE_NOT_SUPPORTED: {
    title: 'That sign language is not available right now',
    message: 'Pick American Sign Language, or create the room without the assistant.',
    needsCredit: false,
  },
  SIGN_ASSIST_LANGUAGE_UNSUPPORTED: {
    title: 'That output language is not available',
    message: 'Pick another language for the captions and voice from signing.',
    needsCredit: false,
  },
  SIGN_ASSIST_LANGUAGE_UNAVAILABLE: {
    title: 'The language was not changed',
    message: 'The assistant could not switch language just now. Try again.',
    needsCredit: false,
  },
  SIGN_ASSIST_NAME_RESERVED: {
    title: 'That name is reserved',
    message: 'The assistant uses this name in the room. Pick another display name.',
    needsCredit: false,
  },
};

/** The wording for a refusal code, or null when the code is not about sign assist. */
export function signAssistRefusalCopy(code?: string | null, serverMessage?: string | null): SignAssistRefusalCopy | null {
  if (!code) return null;
  const known = COPY[code];
  if (known) return { code, ...known };
  if (!/^SIGN_/.test(code)) return null;
  return { code, title: 'Sign assist was refused', message: serverMessage || 'MediaSFU could not add the assistant.', needsCredit: false };
}

/** The `signAssist` value a create sends from the create screen. */
export interface SignAssistCreateChoice {
  /** Speak what the signers sign into the room (costs extra a minute). Needs at least one signer. */
  voice?: boolean;
  /**
   * Whose signing is read. `undefined` leaves it to MediaSFU: the creating user. Guests are named by the exact name
   * they will join with. An empty list with the avatar on is avatar-only.
   */
  signers?: string[];
  /**
   * The sign language picked from what MediaSFU lists (`getSignAssistLanguagesOnMediaSFU`). Unset sends none: the
   * server default, as does the language MediaSFU marks `default`. A language whose `readsSigning` is false is sent
   * avatar only: no signers and no voice.
   */
  signLanguage?: Pick<SignAssistLanguage, 'code' | 'readsSigning' | 'default'> | null;
  /**
   * The language readings come out in (captions and voice), as a code. Unset or `''` sends none: English. Not sent for a
   * sign language that reads nobody's signing.
   */
  outputLanguage?: string | null;
}

/** The `signAssist` value a create sends: avatar on unless turned off; voice and signers when chosen. */
export function signAssistRequest(
  avatar: boolean, choice: SignAssistCreateChoice = {},
): { avatar: boolean; voice?: boolean; signers?: string[]; signLanguage?: string; outputLanguage?: string } {
  const lang = choice.signLanguage;
  const output = String(choice.outputLanguage || '').trim();
  if (lang && lang.readsSigning === false) return { avatar: true, signers: [], signLanguage: lang.code };
  return {
    ...(lang?.code && !lang.default ? { signLanguage: lang.code } : {}),
    avatar,
    ...(choice.voice ? { voice: true } : {}),
    ...(Array.isArray(choice.signers) ? { signers: Array.from(new Set(choice.signers)) } : {}),
    ...(output ? { outputLanguage: output } : {}),
  };
}

/** A language readings can come out in, as the app offers it (`signAssistOptions.outputLanguages`). */
export interface SignAssistOutputLanguage {
  /** A code such as `'fr'`, `'es'` or `'pt-BR'`; `''` is English. */
  code: string;
  /** For people, for example "French". */
  label: string;
}

const outputKey = (code: string | null | undefined): string => {
  const key = String(code || '').trim().replace(/_/g, '-').toLowerCase();
  return key === 'en' || key.startsWith('en-') ? '' : key; // MediaSFU answers '' for every English form
};

/** The entry of `languages` for this code (any English form matches English), or null. */
export function findOutputLanguage(languages: SignAssistOutputLanguage[] | null | undefined, code?: string | null): SignAssistOutputLanguage | null {
  const key = outputKey(code);
  return (Array.isArray(languages) ? languages : []).find((l) => outputKey(l.code) === key) || null;
}

/** What a screen offers: the app's list, each language once, with English first when the app left it out. Empty when the app gave none. */
export function outputLanguageChoices(languages: SignAssistOutputLanguage[] | null | undefined, english: string): SignAssistOutputLanguage[] {
  const list = (Array.isArray(languages) ? languages : [])
    .filter((l) => l && typeof l.code === 'string' && typeof l.label === 'string')
    .filter((l, i, all) => all.findIndex((x) => outputKey(x.code) === outputKey(l.code)) === i);
  if (!list.length) return [];
  return findOutputLanguage(list, '') ? list : [{ code: '', label: english }, ...list];
}

/** The name people see for an output language: the app's label, else the browser's own name for it, else the code. */
export function outputLanguageLabel(code: string | null | undefined, languages: SignAssistOutputLanguage[] | null | undefined, english: string): string {
  const own = findOutputLanguage(languages, code);
  if (own) return own.label;
  if (!outputKey(code)) return english;
  try {
    const names = new (Intl as any).DisplayNames(undefined, { type: 'language' });
    return names.of(String(code)) || String(code);
  } catch {
    return String(code);
  }
}

/**
 * Whether an assistant reads anyone's signing, as MediaSFU said (status first, then the create answer). False for an
 * avatar-only sign language (BSL): screens hide "Who signs", "Reads signing of" and the captions from signing. Unknown
 * (an older server) counts as true, as before.
 */
export function signAssistReadsSigning(...said: Array<SignAssistLanguageFields | null | undefined>): boolean {
  for (const s of said) if (s && typeof s.readsSigning === 'boolean') return s.readsSigning;
  return true;
}

/** The language in `languages` with this code, else the one marked default, else the first. */
export function pickSignLanguage(languages: SignAssistLanguage[] | null | undefined, code?: string | null): SignAssistLanguage | null {
  const list = Array.isArray(languages) ? languages : [];
  return list.find((l) => l.code === code) || list.find((l) => l.default) || list[0] || null;
}

/** MediaSFU's signer rule: 2-10 letters or digits, starting with a letter. */
export const SIGN_ASSIST_SIGNER_NAME_RE = /^[a-z][a-z0-9]{1,9}$/i;
/** At most this many signers. */
export const SIGN_ASSIST_SIGNER_LIMIT = 4;

/** Why a signer name cannot be added, or null when it can. */
export type SignerNameProblem = 'empty' | 'format' | 'reserved' | 'duplicate' | 'full';

export function signerNameProblem(name: string, current: string[] = [], member = SIGN_ASSIST_MEMBER): SignerNameProblem | null {
  const n = String(name || '').trim();
  if (!n) return 'empty';
  if (!SIGN_ASSIST_SIGNER_NAME_RE.test(n)) return 'format';
  if (n.toLowerCase() === member.toLowerCase()) return 'reserved';
  if (current.some((c) => c.toLowerCase() === n.toLowerCase())) return 'duplicate';
  if (current.length >= SIGN_ASSIST_SIGNER_LIMIT) return 'full';
  return null;
}

/**
 * The signers a create screen sends: the list the host chose, or the host alone when they chose none (`null`) and
 * their name follows the rule. Empty when the host's name cannot be a signer and they chose none.
 */
export function resolveCreateSigners(chosen: string[] | null | undefined, hostName: string): string[] {
  if (Array.isArray(chosen)) return chosen;
  const host = String(hostName || '').trim();
  return SIGN_ASSIST_SIGNER_NAME_RE.test(host) && host.toLowerCase() !== SIGN_ASSIST_MEMBER ? [host] : [];
}

/** Why a create screen's sign assist choice cannot be sent, or null. Mirrors MediaSFU's create rules. */
export function signAssistChoiceProblem(avatar: boolean, voice: boolean, signers: string[]): 'voiceNeedsSigner' | 'nothingToDo' | null {
  if (voice && signers.length === 0) return 'voiceNeedsSigner';
  if (!avatar && signers.length === 0) return 'nothingToDo';
  return null;
}

// ---------------------------------------------------------------- the room's record

const rooms = new Map<string, SignAssistCreateResult>();
const listeners = new Set<() => void>();

/** Keep what a create answered about the assistant, so the room screen can show and stop it. */
export function rememberSignAssistRoom(roomName: string, result: SignAssistCreateResult | null | undefined): void {
  if (!roomName || !result || typeof result !== 'object' || typeof result.state !== 'string') return;
  rooms.set(roomName, result);
  listeners.forEach((fn) => fn());
}

export function readSignAssistRoom(roomName: string | null | undefined): SignAssistCreateResult | null {
  return roomName ? rooms.get(roomName) || null : null;
}

export function forgetSignAssistRoom(roomName: string): void {
  if (rooms.delete(roomName)) listeners.forEach((fn) => fn());
}

export function onSignAssistRoomsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// ---------------------------------------------------------------- captions

export interface SignAssistCaption {
  at: number;
  speakerName: string;
  text: string;
}

/**
 * True for a room caption the assistant wrote from signing (`[ASL] ...`), not a translation, the "signing…" hint,
 * the "(no sign)" filler for a stretch where no sign was read, or a word still being fingerspelled ("gabr…": the
 * letters so far, sent as a status line while it grows; the finished word follows as a caption of its own).
 */
export function isSignAssistCaption(data: { translatedText?: string | null; originalText?: string | null } | null | undefined): boolean {
  const text = String(data?.translatedText || data?.originalText || '');
  return /^\[ASL\]\s*\S/.test(text) && !/^\[ASL\]\s*(signing…?|\(no sign\))\s*$/i.test(text) && !/…\s*$/.test(text);
}

/** The caption without its `[ASL]` marker. */
export function signCaptionText(text: string): string {
  return String(text || '').replace(/^\[ASL\]\s*/, '').trim();
}

/** Add a caption, keeping the newest `max`. */
export function addSignCaption(list: SignAssistCaption[], caption: SignAssistCaption, max = 40): SignAssistCaption[] {
  const next = [...list, caption];
  return next.length > max ? next.slice(-max) : next;
}
