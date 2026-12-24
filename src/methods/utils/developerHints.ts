/**
 * Messages for the developer who is wiring up a room. They never change what the SDK does.
 */

/** Why a room could not be created or joined, given to `onPreJoinError`. */
export interface PreJoinError {
  /** What was being done: creating a room, joining one, or reading the start options. */
  action: 'create' | 'join' | 'start';
  /** A sentence you can show or log. */
  message: string;
  /** The server's refusal code, when it sent one. */
  code?: string;
  /** The HTTP status of a refused request, when there was one. */
  status?: number;
}

/** Called when a room could not be created or joined. */
export type OnPreJoinErrorType = (error: PreJoinError) => void;

const shown = new Set<string>();

/** Writes a hint to the browser console, once per page for each `id`. */
export const hintOnce = (id: string, message: string): void => {
  if (shown.has(id)) return;
  shown.add(id);
  console.warn(`[MediaSFU] ${message}`);
};

/** For tests: forget which hints were shown. */
export const resetDeveloperHints = (): void => shown.clear();

/** Said when a request to MediaSFU Cloud is not even sent, because the two values can't be right. */
export const hintCredentials = (): void =>
  hintOnce(
    'credentials',
    'The room request was not sent: `credentials` is missing or is still a placeholder. `apiUserName` has 6 or more '
      + 'characters and `apiKey` has exactly 64. Copy both from https://mediasfu.com/api-keys. In an app that other '
      + 'people can open, keep the key on your server and pass `createMediaSFURoom` and `joinMediaSFURoom` instead: '
      + 'https://mediasfu.com/docs/usage/secure-backend-proxy/',
  );

/** Said when `returnUI` is false and nothing says which room to start: the SDK waits, and the page stays empty. */
export const hintHeadlessStart = (): void =>
  hintOnce(
    'headless-start',
    '`returnUI={false}` needs `noUIPreJoinOptions`, or no room starts. To create one: { action: "create", userName, '
      + 'duration, capacity, eventType }. To join one: { action: "join", meetingID, userName }.',
  );

/** Said when a classic room opens its default first page although the app gave it a key, a server or a room to start. */
export const hintFirstPage = (component: string): void =>
  hintOnce(
    `first-page:${component}`,
    `<${component}> opens WelcomePage, which asks for an existing room's token and ignores your key, your own create and `
      + 'join functions, `localLink` and `noUIPreJoinOptions`. For the Create / Join form, import PreJoinPage and pass '
      + 'PrejoinPage={PreJoinPage}, or use ModernMediasfuGeneric.',
  );

/** With no join form on the screen, a failed create or join is told to the app, or else written to the console. */
export const reportPreJoinError = (
  error: PreJoinError,
  { returnUI, onPreJoinError }: { returnUI: boolean; onPreJoinError?: OnPreJoinErrorType },
): void => {
  if (onPreJoinError) {
    onPreJoinError(error);
  } else if (!returnUI) {
    console.error(`[MediaSFU] ${error.message} Pass \`onPreJoinError\` to show this in your own screen.`);
  }
};

const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
};

/** Points out an option that looks like a misspelt one: `credentails`, `returnUi`. Other unknown names are left alone. */
export const hintMisspeltOptions = (component: string, given: object, known: readonly string[]): void => {
  for (const name of Object.keys(given)) {
    if (known.includes(name) || name === 'children') continue;
    const lower = name.toLowerCase();
    const close = known.find((k) => k.toLowerCase() === lower)
      ?? known.find((k) => k.length > 5 && distance(k.toLowerCase(), lower) <= 2);
    if (close) hintOnce(`option:${component}:${name}`, `<${component}> has no option \`${name}\`. Did you mean \`${close}\`?`);
  }
};

/** Every option of the ready-made rooms. */
export const ROOM_OPTION_NAMES: readonly string[] = [
  'config',
  'initialTranslationState',
  'PrejoinPage',
  'localLink',
  'connectMediaSFU',
  'credentials',
  'useLocalUIMode',
  'seedData',
  'useSeed',
  'imgSrc',
  'sourceParameters',
  'updateSourceParameters',
  'onMediaChanged',
  'returnUI',
  'reloadOnExit',
  'leaveOnUnmount',
  'renderUIExternally',
  'simulcastOff',
  'roomCapacity',
  'noUIPreJoinOptions',
  'joinMediaSFURoom',
  'createMediaSFURoom',
  'customVideoCard',
  'customAudioCard',
  'customMiniCard',
  'customPreJoinPage',
  'customComponent',
  'containerStyle',
  'uiOverrides',
  'containerWidthFraction',
  'containerHeightFraction',
  'canUsePersonalTranslation',
  'personalTranslationUsername',
  'enableSignAssist',
  'signCreditPurchaseUrl',
  'getSignAssistStatus',
  'stopSignAssist',
  'signAssistOptions',
  'updateSignAssistSigners',
  'updateSignAssistOutputLanguage',
  'requestPersonalSignAssist',
  'getPersonalSignAssist',
  'personalSignAssistApiBase',
  'userVoiceClones',
  'optimizeVideoRecord',
  'onPreJoinError',
  'onRoomEnded',
  'onMicrophoneEvent',
];
