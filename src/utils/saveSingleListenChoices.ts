type ListenAnswer = { success?: boolean; error?: string; remainingSeconds?: number };
type ListenSocket = { emit: (event: string, data: any, ack?: (answer?: ListenAnswer) => void) => unknown };

export interface SaveSingleListenChoicesOptions {
  socket: ListenSocket;
  roomName: string;
  /** The language that was on for everyone, or null. */
  everyone: string | null | undefined;
  /** The languages chosen for single speakers until now: speaker id to language. */
  before: Map<string, string>;
  /** The languages wanted from now on. */
  wanted: Map<string, string>;
  /** How long to wait for the server's answer. Default: 10 seconds. */
  timeoutMs?: number;
}

/**
 * Sends the languages a listener chose for single speakers ("Per Speaker" in the translation settings).
 *
 * If one language was on for everyone, that is turned off first, and only the server's yes counts: without it, the
 * other speakers go on being translated. The server refuses within 30 seconds of the last change; then nothing else is
 * sent, and the error says how long to wait. Turning it off can also end the choices for single speakers, so afterwards
 * every wanted language is sent again.
 */
export const saveSingleListenChoices = async ({
  socket, roomName, everyone, before, wanted, timeoutMs = 10000,
}: SaveSingleListenChoicesOptions): Promise<void> => {
  if (everyone) {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No answer from the server. Please try again.')), timeoutMs);
      socket.emit('translation:setDefaultListenLanguage', { roomName, language: null }, (answer) => {
        clearTimeout(timer);
        if (answer?.success) resolve();
        else reject(new Error(answer?.remainingSeconds
          ? `Please wait ${answer.remainingSeconds} seconds before changing listen language`
          : 'Failed to save settings'));
      });
    });
  }

  wanted.forEach((language, speakerId) => {
    const previous = before.get(speakerId);
    if (previous === language && !everyone) return;
    if (previous && previous !== language) socket.emit('translation:unsubscribe', { roomName, speakerId, language: previous });
    socket.emit('translation:subscribe', { roomName, speakerId, language });
  });
  before.forEach((language, speakerId) => {
    if (!wanted.has(speakerId)) socket.emit('translation:unsubscribe', { roomName, speakerId, language });
  });
};
