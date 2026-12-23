/**
 * Extras in, raw out (mediasfu-request-extra-v1, Dec 2026).
 *
 * `extra` lets an app send a field the server supports before this SDK types it; `raw` lets it read a reply field the
 * same way. The server stays the authority that validates both: the SDK only passes them through.
 */

/** Fields to send as they are, beside the typed ones. Typed fields that are set win on a clash. */
export type MediaSFURequestExtra = Record<string, unknown>;

/** The server's whole JSON reply, as received. */
export type MediaSFUReply = Record<string, unknown>;

/**
 * Keys `extra` can never set: what the request is (`action`), who sends it (`userName`), which room it joins
 * (`meetingID`), and the credentials, which travel in the Authorization header and never in the body.
 */
export const MEDIASFU_PROTECTED_REQUEST_KEYS: readonly string[] = [
  'action',
  'userName',
  'meetingID',
  'apiUserName',
  'apiKey',
  'extra',
];

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * The JSON body for a MediaSFU REST call: the typed payload as given, plus each `extra` field the typed payload does
 * not set. Protected keys in `extra` are ignored.
 */
export const buildMediaSFURequestBody = (
  payload: object | null | undefined,
  extra?: MediaSFURequestExtra | null,
): Record<string, unknown> => {
  const { extra: payloadExtra, ...typed } = (payload || {}) as Record<string, unknown> & { extra?: unknown };
  const body: Record<string, unknown> = { ...typed };
  const extras = [payloadExtra, extra];
  for (const source of extras) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (MEDIASFU_PROTECTED_REQUEST_KEYS.includes(key)) continue;
      if (body[key] === undefined) body[key] = value;
    }
  }
  return body;
};

/** A reply read once: its text, its parsed body, and `raw`, a separate copy of the body for the app. */
export interface MediaSFUReplyRead {
  text: string;
  body: unknown;
  raw?: MediaSFUReply;
}

const parse = (text: string): unknown => {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** Reads a fetch reply once, success or refusal. Never throws. */
export const readMediaSFUReply = async (response: Response): Promise<MediaSFUReplyRead> => {
  let text = '';
  const reply = response as unknown as { text?: () => Promise<string>; json?: () => Promise<unknown> };
  if (typeof reply.text === 'function') {
    text = await reply.text.call(response).catch(() => '');
  } else if (typeof reply.json === 'function') {
    const body = await reply.json.call(response).catch(() => undefined);
    text = body === undefined ? '' : JSON.stringify(body);
  }
  const body = parse(text);
  const copy = parse(text);
  return { text, body, raw: isPlainObject(copy) ? copy : undefined };
};

/** The refusal in a reply body: the server's message and code, when it sent them. */
export const readMediaSFURefusal = (
  read: MediaSFUReplyRead,
  status: number,
): { message: string; code?: string } => {
  const body = isPlainObject(read.body) ? read.body : undefined;
  const text = (key: string) => {
    const value = body?.[key];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  };
  // As before: the server's error or message; the reply text when it is JSON without either; else the status.
  const message = (read.body !== undefined && (text('error') || text('message') || text('reason') || read.text)) ||
    `HTTP error! Status: ${status}`;
  const code = text('code');
  return code ? { message, code } : { message };
};
