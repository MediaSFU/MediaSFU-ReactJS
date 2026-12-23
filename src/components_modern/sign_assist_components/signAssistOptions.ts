/**
 * How the sign assist screens look and read (sign-assist-ui-options-v1, Dec 2026).
 *
 * Display only. Nothing here changes what MediaSFU charges: the rate, the minutes billed and the sign credit used are
 * decided by MediaSFU on the server. `showSignAssistPricing`, `formatMoney` and `showMoney` change what people see on the
 * screen, nothing else. Prices are hidden unless the app turns them on with `showSignAssistPricing: true`.
 */
import type React from 'react';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import type { SignAssistOutputLanguage } from './signAssistUi';
import type { SignAssistController } from './useSignAssist';

/**
 * Fields a screen can hide. Amounts (rate, charged, voiceRate) are hidden unless `showSignAssistPricing: true`;
 * `showMoney: false` also hides the billing wording (creditCovers, billingNote).
 */
export type SignAssistField =
  | 'assistant' // "as capsign" beside the state
  | 'rate' // price per started minute
  | 'minutes' // minutes so far
  | 'charged' // charged so far
  | 'creditCovers' // how many minutes the held credit covers
  | 'readingSignsOf' // whose signing it reads
  | 'avatar' // the signing avatar on or off
  | 'voice' // speaking signing aloud on or off
  | 'avatarVoice' // hides both the avatar and the voice rows
  | 'stopReason' // why it stopped, once ended
  | 'billingNote' // "Paid from sign credit…" on the switch, "billing stops" on Stop
  | 'voiceRate' // the voice option's extra price on the create switch
  | 'voiceOption' // the "Speak signing aloud" choice on the create switch
  | 'signersChoice' // "Who signs" on the create switch
  | 'signersPicker' // "Who signs" in the room panel (changing signers while the room runs)
  | 'signLanguage' // the "Sign language" row in the room panel
  | 'signLanguageChoice' // the sign language choice on the create switch (shown when MediaSFU offers more than one)
  | 'outputLanguage' // the language readings come out in, in the room panel (shown when it is not English, or the app offers a choice)
  | 'outputLanguageChoice' // the output language choice on the create switch (shown when the app gives `outputLanguages`)
  | 'signForMe' // the participant's "Sign for me" toggle (personal sign assist)
  | 'captionMySigning'; // the participant's "Caption my signing" toggle (personal sign assist)

export const SIGN_ASSIST_MONEY_FIELDS: readonly SignAssistField[] = ['rate', 'charged', 'creditCovers', 'billingNote', 'voiceRate'];

/** The amounts: shown only with `showSignAssistPricing: true`. */
export const SIGN_ASSIST_PRICE_FIELDS: readonly SignAssistField[] = ['rate', 'charged', 'voiceRate'];

/** What a money amount is, for `formatMoney`. */
export type SignAssistMoneyKind = 'rate' | 'charged';

/** Parts that take a class name and a style (and, for the big ones, a `uiOverrides` replacement). */
export type SignAssistPart =
  | 'panel' | 'card' | 'row' | 'stopButton' | 'pill' | 'captions' | 'switch' | 'notice' | 'signersPicker' | 'avatarFrame'
  | 'personalPanel' | 'personalTile';

/** Where the signing avatar is shown: in the video grid, floating over the room, or in its own always-on-top window. */
export type SignAvatarDockMode = 'grid' | 'floating' | 'pip';

export interface SignAssistLabels {
  panelTitle: string;
  stateStarting: string;
  stateJoining: string;
  stateJoined: string;
  stateEnded: string;
  stateRefused: string;
  stateReading: string;
  asMember: (member: string) => string;
  minutes: string;
  charged: string;
  rate: string;
  pricePerMinute: (price: string) => string;
  creditCovers: string;
  minutesValue: (minutes: number) => string;
  readingSignsOf: string;
  avatarOnly: string;
  avatarVoice: string;
  on: string;
  off: string;
  stopped: string;
  refresh: string;
  reading: string;
  stop: string;
  stopping: string;
  confirmStop: string;
  keep: string;
  stopNote: string;
  billingStopNote: string;
  captionsTitle: string;
  captionsEmpty: string;
  noAssistant: string;
  readError: string;
  unreachable: string;
  switchTitle: string;
  switchDescription: string;
  switchBillingNote: string;
  avatarOption: string;
  startsNowOnly: string;
  buyCredit: string;
  openDashboard: string;
  createWithout: string;
  avatar: string;
  voice: string;
  rateWithVoice: string;
  voiceOption: string;
  voiceOptionHelp: string;
  /** The voice option's extra price, when known (`priceHints.voicePerMinuteUsd`). */
  voiceRateNote: (price: string) => string;
  /** The voice option's price note when the price is not known on this screen. */
  voiceRateUnknown: string;
  signersTitle: string;
  signersHint: string;
  /** "Sign language": the create switch's choice and the panel row. */
  signLanguage: string;
  /** Under a language that reads nobody's signing (BSL). */
  avatarOnlyLanguageNote: (label: string) => string;
  /** The language readings come out in: the create switch's choice and the panel row. */
  outputLanguage: string;
  /** "English": what readings come out in unless another language is picked. */
  outputLanguageEnglish: string;
  outputLanguageError: string;
  signerYou: string;
  signerAdd: string;
  signerInputLabel: string;
  signerInputPlaceholder: string;
  signerRemove: (name: string) => string;
  signerFormat: string;
  signerReserved: string;
  signerDuplicate: string;
  signerFull: string;
  voiceNeedsSigner: string;
  nothingToDo: string;
  hostNotSigner: string;
  avatarOnlyNote: string;
  changeSigners: string;
  saveSigners: string;
  savingSigners: string;
  cancel: string;
  inRoomNow: string;
  notHereYet: string;
  /** After a signers change; `price` is the new rate when money is shown. */
  signersSaved: (price?: string) => string;
  signersError: string;
  undockAvatar: string;
  dockAvatar: string;
  popOutAvatar: string;
  popInAvatar: string;
  avatarFrameTitle: string;
  nextCorner: string;
  larger: string;
  smaller: string;
  showAvatarCaptions: string;
  hideAvatarCaptions: string;
  avatarFloating: string;
  avatarPoppedOut: string;
  avatarWaiting: string;
  avatarMoveHint: string;
  /** The floating avatar's close button: it goes back into the grid, and stays there in this room. */
  hideAvatar: string;
  /** The small button that brings a hidden avatar back over the room. */
  showAvatar: string;
  /** Personal sign assist (each participant, for themself). */
  personalTitle: string;
  signForMe: string;
  signForMeHelp: string;
  captionMySigning: string;
  captionMySigningHelp: string;
  personalInRoom: string;
  personalReadByHost: string;
  personalStarting: string;
  personalSaving: string;
  personalTileTitle: string;
  personalTileWaiting: string;
  personalTileEnded: string;
  personalError: string;
  personalNameInvalid: string;
  /** Replace the title or message of a refusal, by code (for example `SIGN_CREDITS_REQUIRED`). */
  refusals: Partial<Record<string, { title?: string; message?: string }>>;
}

export const DEFAULT_SIGN_ASSIST_LABELS: SignAssistLabels = {
  panelTitle: 'Sign language assistant',
  stateStarting: 'Starting',
  stateJoining: 'Joining the room',
  stateJoined: 'In the room',
  stateEnded: 'Ended',
  stateRefused: 'Not in this room',
  stateReading: 'Reading…',
  asMember: (member) => `as ${member}`,
  minutes: 'Minutes so far',
  charged: 'Charged so far',
  rate: 'Price',
  pricePerMinute: (price) => `${price} per started minute`,
  creditCovers: 'Credit covers up to',
  minutesValue: (minutes) => `${minutes} minutes`,
  readingSignsOf: 'Reads signing of (beta)',
  avatarOnly: 'no one (avatar only)',
  avatarVoice: 'Avatar / voice',
  on: 'on',
  off: 'off',
  stopped: 'Stopped',
  refresh: 'Refresh',
  reading: 'Reading…',
  stop: 'Stop assistant',
  stopping: 'Stopping…',
  confirmStop: 'Yes, stop it',
  keep: 'Keep it',
  stopNote: 'The assistant leaves the room. It cannot come back to this room.',
  billingStopNote: 'Billing stops with it.',
  captionsTitle: 'Captions from signing (beta)',
  captionsEmpty: "Captions appear here and on the signer's video while they sign.",
  noAssistant: 'No sign language assistant in this room.',
  readError: 'Could not read the assistant.',
  unreachable: 'Could not reach MediaSFU.',
  switchTitle: 'Sign language assistant',
  switchDescription: 'Signs what is spoken, and captions your signing (beta).',
  switchBillingNote: 'Paid from sign credit, per started minute.',
  avatarOption: 'Signing avatar (signs what is spoken)',
  startsNowOnly: 'The assistant joins rooms that start now. A room scheduled for later is created without it.',
  buyCredit: 'Buy sign credit',
  openDashboard: 'Open dashboard',
  createWithout: 'Create without the assistant',
  avatar: 'Signing avatar',
  voice: 'Speaks signing aloud (beta)',
  rateWithVoice: 'Price (with voice)',
  voiceOption: 'Speak signing aloud (beta)',
  voiceOptionHelp: 'For people who do not sign: what is signed is spoken into the room.',
  voiceRateNote: (price) => `Adds ${price} a minute.`,
  voiceRateUnknown: 'Costs extra per minute.',
  signersTitle: 'Who signs',
  signLanguage: 'Sign language',
  avatarOnlyLanguageNote: (label) => `In ${label} the avatar signs what is said in the room. Signing on camera is not read in this language.`,
  outputLanguage: 'Captions and voice from signing in',
  outputLanguageEnglish: 'English',
  outputLanguageError: 'Could not change the language.',
  signersHint: 'For a guest, type the exact name they will join with.',
  signerYou: '(you)',
  signerAdd: 'Add',
  signerInputLabel: 'Signer name',
  signerInputPlaceholder: 'Name, e.g. guest7',
  signerRemove: (name) => `Remove ${name}`,
  signerFormat: 'Use 2 to 10 letters or digits, starting with a letter.',
  signerReserved: 'That is the assistant\'s own name.',
  signerDuplicate: 'Already listed.',
  signerFull: 'At most 4 signers.',
  voiceNeedsSigner: 'Speaking aloud needs at least one signer.',
  nothingToDo: 'Turn the avatar on or add a signer.',
  hostNotSigner: 'Your name cannot be read as a signer (2 to 10 letters or digits). Add who signs.',
  avatarOnlyNote: 'Nobody listed: the avatar only signs what is spoken.',
  changeSigners: 'Change who signs',
  saveSigners: 'Save',
  savingSigners: 'Saving…',
  cancel: 'Cancel',
  inRoomNow: 'In the room',
  notHereYet: 'Not here yet',
  signersSaved: (price) => (price ? `Saved. Price from the next minute: ${price}.` : 'Saved.'),
  signersError: 'Could not change who signs.',
  undockAvatar: 'Undock signing avatar',
  dockAvatar: 'Dock signing avatar',
  popOutAvatar: 'Pop out signing avatar',
  popInAvatar: 'Bring signing avatar back',
  avatarFrameTitle: 'Signing avatar',
  nextCorner: 'Move to next corner',
  larger: 'Larger',
  smaller: 'Smaller',
  showAvatarCaptions: 'Show captions',
  hideAvatarCaptions: 'Hide captions',
  avatarFloating: 'The signing avatar is floating.',
  avatarPoppedOut: 'The signing avatar is in its own window.',
  avatarWaiting: 'Waiting for the signing avatar…',
  avatarMoveHint: 'Arrow keys move it, Shift and arrows resize it.',
  hideAvatar: 'Hide signing avatar',
  showAvatar: 'Show signing avatar',
  personalTitle: 'Sign assist for me',
  signForMe: 'Sign for me',
  signForMeHelp: 'An avatar signs what is spoken, in a small tile only you see.',
  captionMySigning: 'Caption my signing (beta)',
  captionMySigningHelp: 'Your signing becomes captions for the room.',
  personalInRoom: 'The room already shows a signing avatar. Watch its tile.',
  personalReadByHost: 'The host already captions your signing.',
  personalStarting: 'Starting the sign assistant…',
  personalSaving: 'Saving…',
  personalTileTitle: 'Sign for me (only you see this)',
  personalTileWaiting: 'Waiting for the signing avatar…',
  personalTileEnded: 'Sign for me stopped.',
  personalError: 'Could not change sign assist.',
  personalNameInvalid: 'Sign assist needs a name of 2 to 10 letters or digits, starting with a letter. Join with such a name to use it.',
  refusals: {},
};

/** Colors and shape. Unset tokens follow the SDK theme and dark mode. */
export interface SignAssistTheme {
  accent: string;
  success: string;
  danger: string;
  text: string;
  mutedText: string;
  surface: string;
  border: string;
  radius: number;
  fontFamily?: string;
}

/** A row a developer adds to the panel, after the SDK's rows. */
export interface SignAssistExtraRow {
  key: string;
  label: React.ReactNode;
  value: React.ReactNode;
}

export interface SignAssistUiOptions {
  /** Fields not to show. */
  hiddenFields?: SignAssistField[];
  /**
   * Show prices: the rate per minute, the charge so far, the voice surcharge and the new price after a signers change.
   * Default false: the screens show the controls and plain wording ("Paid from sign credit, per started minute") but no
   * amounts. Display only: MediaSFU's charge is the same either way.
   */
  showSignAssistPricing?: boolean;
  /** `false` also hides the billing wording: the credit cover and "Paid from sign credit…" notes. Default true. */
  showMoney?: boolean;
  /** How an amount in US dollars is shown, for example your own price. Display only: MediaSFU's charge is unchanged. */
  formatMoney?: (amountUsd: number, kind: SignAssistMoneyKind) => string;
  /** Any text, for your wording or another language. */
  labels?: Partial<SignAssistLabels>;
  /** Your own rows, shown after the SDK's rows; they get the live state. */
  extraRows?: (assist: SignAssistController) => SignAssistExtraRow[];
  /** Colors and shape, on top of the SDK theme. */
  theme?: Partial<SignAssistTheme>;
  /** A class name per part, for your own CSS. */
  classNames?: Partial<Record<SignAssistPart, string>>;
  /** A style per part, merged over the SDK's. */
  styles?: Partial<Record<SignAssistPart, React.CSSProperties>>;
  /** Seconds between status reads while the assistant is in the room. 0 turns reading off. Default 10. */
  refreshSeconds?: number;
  /**
   * Prices to show before a room exists (the create switch), for example from your dashboard. Display only: MediaSFU
   * sets the price on the server and the room panel shows the rate it answers.
   */
  priceHints?: { voicePerMinuteUsd?: number };
  /**
   * The language sign readings come out in (captions from signing and the spoken voice), asked for by the create screen:
   * a code such as `'fr'`. Unset is English. It does not change the sign language the avatar signs in.
   */
  outputLanguage?: string;
  /**
   * Languages people can pick for the readings, on the create switch and in the room panel, for example
   * `[{ code: 'fr', label: 'French' }, { code: 'es', label: 'Spanish' }]`. English is added when the list leaves it out.
   * Unset: no choice is shown. MediaSFU refuses a code it does not support.
   */
  outputLanguages?: SignAssistOutputLanguage[];
  /**
   * Where the signing avatar starts: `'floating'` (default), a tile over the room's bottom-right corner that keeps clear
   * of the control bar, the captions and the side panel; `'grid'`, docked in the video grid like a participant; or
   * `'pip'`. Browsers open a picture-in-picture window only on a click, so `'pip'` starts floating with the pop-out
   * button ready. A person who hides the floating avatar keeps it in the grid for that room (remembered on their
   * device); the corner, size and captions they pick are remembered for every room.
   */
  avatarDock?: SignAvatarDockMode;
  /** `false` removes the undock, pop-out and dock controls. Default true. */
  allowUndock?: boolean;
  /** Whether the floating avatar shows its sign captions until the person chooses. Default true. */
  avatarCaptions?: boolean;
  /** After someone hides the floating avatar, a small button in its corner brings it back. Default true. */
  avatarRestoreButton?: boolean;
  /**
   * Personal sign assist: each participant gets "Sign for me" (an avatar in a private tile only they see) and "Caption
   * my signing" (their signing read into the room's captions) in the menu. Default false. Uses the participant's own
   * room credential; the room owner's sign credit pays, and the owner can refuse personal requests on the dashboard.
   * Members never see prices.
   */
  personalSignAssist?: boolean;
}

export interface ResolvedSignAssistUi {
  labels: SignAssistLabels;
  theme: SignAssistTheme;
  /** False for a hidden field. */
  shows: (field: SignAssistField) => boolean;
  money: (amountUsd: unknown, kind: SignAssistMoneyKind) => string;
  className: (part: SignAssistPart) => string | undefined;
  style: (part: SignAssistPart, base?: React.CSSProperties) => React.CSSProperties;
  refusal: (code: string | null | undefined, fallback: { title: string; message: string } | null) => { title: string; message: string } | null;
}

const defaultMoney = (amountUsd: number) => `$${amountUsd.toFixed(2)}`;

export function defaultSignAssistTheme(isDarkMode: boolean): SignAssistTheme {
  return {
    accent: MediasfuColors.primary,
    success: '#16a34a',
    danger: isDarkMode ? '#fca5a5' : '#b91c1c',
    text: isDarkMode ? '#f8fafc' : '#0f172a',
    mutedText: isDarkMode ? 'rgba(248,250,252,0.65)' : 'rgba(15,23,42,0.6)',
    surface: isDarkMode ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.9)',
    border: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
    radius: 12,
  };
}

/** Options and dark mode, resolved once for a screen. */
export function resolveSignAssistUi(options: SignAssistUiOptions | undefined, isDarkMode = true): ResolvedSignAssistUi {
  const o = options || {};
  const hidden = new Set<SignAssistField>(o.hiddenFields || []);
  if (o.showSignAssistPricing !== true) SIGN_ASSIST_PRICE_FIELDS.forEach((f) => hidden.add(f));
  if (o.showMoney === false) SIGN_ASSIST_MONEY_FIELDS.forEach((f) => hidden.add(f));
  if (hidden.has('avatarVoice')) { hidden.add('avatar'); hidden.add('voice'); }
  const labels: SignAssistLabels = { ...DEFAULT_SIGN_ASSIST_LABELS, ...(o.labels || {}),
    refusals: { ...(o.labels?.refusals || {}) } };
  const theme: SignAssistTheme = { ...defaultSignAssistTheme(isDarkMode), ...(o.theme || {}) };
  const format = o.formatMoney || defaultMoney;
  return {
    labels,
    theme,
    shows: (field) => !hidden.has(field),
    money: (amountUsd, kind) => (typeof amountUsd === 'number' && Number.isFinite(amountUsd) ? format(amountUsd, kind) : '-'),
    className: (part) => o.classNames?.[part],
    style: (part, base = {}) => ({ ...base, ...(theme.fontFamily ? { fontFamily: theme.fontFamily } : {}), ...(o.styles?.[part] || {}) }),
    refusal: (code, fallback) => {
      if (!fallback) return null;
      const own = code ? labels.refusals[code] : undefined;
      return own ? { title: own.title ?? fallback.title, message: own.message ?? fallback.message } : fallback;
    },
  };
}
