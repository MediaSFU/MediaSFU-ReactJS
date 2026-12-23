/**
 * Headless sign assist: the room's assistant state and actions, for a screen of your own (sign-assist-ui-options-v1).
 *
 * The assistant is asked for when the room is created (`signAssist` on create, or the create screen's switch); a room
 * has no in-room start. In the room you can read its state and stop it. Billing is MediaSFU's, on the server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { SignAssistCreateResult, SignAssistLanguage, SignAssistStatus } from '../../@types/types';
import {
  getSignAssistLanguagesOnMediaSFU,
  type GetSignAssistLanguagesType,
  getSignAssistOnMediaSFU,
  stopSignAssistOnMediaSFU,
  updateSignAssistOutputLanguageOnMediaSFU,
  updateSignAssistSignersOnMediaSFU,
  type SignAssistOnMediaSFUResult,
  type SignAssistOnMediaSFUType,
  type UpdateSignAssistOutputLanguageType,
  type UpdateSignAssistSignersType,
} from '../../methods/utils/signAssistOnMediaSFU';
import {
  addSignCaption,
  isSignAssistCaption,
  readSignAssistRoom,
  signAssistRefusalCopy,
  signCaptionText,
  type SignAssistCaption,
  type SignAssistRefusalCopy,
} from './signAssistUi';

export type SignAssistStateKey = 'starting' | 'joining' | 'joined' | 'ended' | 'refused';

export interface UseSignAssistOptions {
  roomName: string;
  apiUserName: string;
  apiKey: string;
  localLink?: string;
  /** What the create answered; defaults to what the create screen remembered for this room. */
  initial?: SignAssistCreateResult | null;
  /** Seconds between status reads while the assistant is in the room. 0 turns reading off. Default 10. */
  refreshSeconds?: number;
  getSignAssistStatus?: SignAssistOnMediaSFUType;
  stopSignAssist?: SignAssistOnMediaSFUType;
  /** Override the signers change (default `updateSignAssistSignersOnMediaSFU`). */
  updateSignAssistSigners?: UpdateSignAssistSignersType;
  /** Override the output language change (default `updateSignAssistOutputLanguageOnMediaSFU`). */
  updateSignAssistOutputLanguage?: UpdateSignAssistOutputLanguageType;
}

/** What a signers change answered: ok, or the refusal (the shown status is kept). */
export type SignAssistSignersResult = { ok: true } | { ok: false; error: { message: string; code?: string } };

/** What an output language change answered: ok, or the refusal (the shown status is kept). */
export type SignAssistOutputLanguageResult = SignAssistSignersResult;

/** The live state and the actions, given to every replaced part. */
export interface SignAssistController {
  roomName: string;
  /** Unknown until the first read, unless the create said so. */
  state: SignAssistStateKey | undefined;
  /** The last status MediaSFU answered, or null (none yet, or no assistant in this room). */
  status: SignAssistStatus | null;
  /** What the create answered. */
  initial: SignAssistCreateResult | null;
  /** The assistant's participant name (`capsign`). */
  member: string;
  /** Why the create refused the assistant, in plain words, when it did. */
  refusal: SignAssistRefusalCopy | null;
  /** A read or stop that failed. */
  error: { message: string; code?: string } | null;
  busy: 'read' | 'stop' | 'signers' | 'outputLanguage' | null;
  /** Read the state now. */
  refresh: () => Promise<void>;
  /** Stop the assistant; it leaves the room and billing stops. It cannot come back to this room. */
  stop: () => Promise<void>;
  /**
   * Change whose signing is read, while the room runs (names as guests join with them; at most 4). The status, with
   * the new rate, comes back on success; on a refusal the shown status stays and the error is returned.
   */
  updateSigners: (signers: string[]) => Promise<SignAssistSignersResult>;
  /**
   * Change the language readings come out in (captions from signing and the spoken voice), while the room runs: a code
   * such as `'fr'`, or `''` for English. The price does not change. On a refusal the shown status stays.
   */
  updateOutputLanguage: (outputLanguage: string) => Promise<SignAssistOutputLanguageResult>;
}

type Seen = { kind: 'status'; status: SignAssistStatus } | { kind: 'none' } | { kind: 'error'; message: string; code?: string };

export function useSignAssist({
  roomName, apiUserName, apiKey, localLink, initial: initialProp, refreshSeconds = 10,
  getSignAssistStatus = getSignAssistOnMediaSFU, stopSignAssist = stopSignAssistOnMediaSFU,
  updateSignAssistSigners = updateSignAssistSignersOnMediaSFU,
  updateSignAssistOutputLanguage = updateSignAssistOutputLanguageOnMediaSFU,
}: UseSignAssistOptions): SignAssistController {
  const [seen, setSeen] = useState<Seen | null>(null);
  const [busy, setBusy] = useState<SignAssistController['busy']>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // one per visit to a room: an answer for a visit that is over is dropped. `changes` counts the changes and stops
  // answered (a read that started before one carries the older state), `ends` the times the assistant was seen ended.
  const visit = useRef({ roomName, changes: 0, ends: 0 });
  if (visit.current.roomName !== roomName) visit.current = { roomName, changes: 0, ends: 0 };
  const initial = initialProp === undefined ? readSignAssistRoom(roomName) : initialProp;

  const apply = useCallback((r: SignAssistOnMediaSFUResult) => {
    if (!alive.current) return;
    if (r.success) {
      const s = (r.data as any)?.signAssist ?? r.data;
      setSeen(s && typeof s.state === 'string' ? { kind: 'status', status: s as SignAssistStatus } : { kind: 'none' });
      return;
    }
    const code = (r.data as any)?.code as string | undefined;
    if (code === 'SIGN_ASSIST_NOT_FOUND') setSeen({ kind: 'none' });
    else setSeen({ kind: 'error', message: (r.data as any)?.error || '', code });
  }, []);

  const call = useCallback(async (which: 'read' | 'stop') => {
    setBusy(which);
    const now = visit.current;
    const { changes, ends } = now;
    const stale = () => visit.current !== now || (which === 'read' && (now.changes !== changes || now.ends !== ends));
    try {
      const fn = which === 'read' ? getSignAssistStatus : stopSignAssist;
      const r = await fn({ roomName, apiUserName, apiKey, localLink });
      if (stale()) return;
      if (which === 'stop' && r.success) now.changes += 1;
      if (r.success && ((r.data as any)?.signAssist ?? r.data)?.state === 'ended') now.ends += 1;
      apply(r);
    } catch {
      if (alive.current && !stale()) setSeen({ kind: 'error', message: '', code: 'UNREACHABLE' });
    } finally {
      if (alive.current) setBusy(null);
    }
  }, [apply, getSignAssistStatus, stopSignAssist, roomName, apiUserName, apiKey, localLink]);

  const change = useCallback(async (
    which: 'signers' | 'outputLanguage', send: () => Promise<SignAssistOnMediaSFUResult>,
  ): Promise<SignAssistSignersResult> => {
    setBusy(which);
    const now = visit.current;
    const { changes, ends } = now;
    try {
      const r = await send();
      if (r.success) {
        if (visit.current === now && now.ends === ends) {
          const alone = now.changes === changes;
          now.changes += 1;
          if (alone) apply(r);
          else void call('read'); // another change was answered meanwhile: ask for the state that has both
        }
        return { ok: true };
      }
      const data = r.data as { error?: string; code?: string };
      return { ok: false, error: { message: data?.error || '', ...(data?.code ? { code: data.code } : {}) } };
    } catch {
      return { ok: false, error: { message: '', code: 'UNREACHABLE' } };
    } finally {
      if (alive.current) setBusy(null);
    }
  }, [apply, call]);

  const updateSigners = useCallback(
    (signers: string[]) => change('signers', () => updateSignAssistSigners({ roomName, apiUserName, apiKey, localLink, signers })),
    [change, updateSignAssistSigners, roomName, apiUserName, apiKey, localLink],
  );
  const updateOutputLanguage = useCallback(
    (outputLanguage: string) => change('outputLanguage',
      () => updateSignAssistOutputLanguage({ roomName, apiUserName, apiKey, localLink, outputLanguage })),
    [change, updateSignAssistOutputLanguage, roomName, apiUserName, apiKey, localLink],
  );

  const refresh = useCallback(() => call('read'), [call]);
  const stop = useCallback(() => call('stop'), [call]);

  useEffect(() => { void refresh(); }, [refresh]);

  const ended = seen?.kind === 'status' && seen.status.state === 'ended';
  useEffect(() => {
    if (!refreshSeconds || ended || seen?.kind === 'none') return undefined;
    const t = setInterval(() => { void refresh(); }, refreshSeconds * 1000);
    return () => clearInterval(t);
  }, [refresh, refreshSeconds, ended, seen?.kind]);

  const status = seen?.kind === 'status' ? seen.status : null;
  const refused = initial?.state === 'refused';
  const state: SignAssistStateKey | undefined = status?.state
    ?? (seen?.kind === 'none' || (!seen && refused) ? 'refused' : (initial?.state as SignAssistStateKey | undefined));
  return {
    roomName,
    state,
    status,
    initial: initial || null,
    member: initial?.member || 'capsign',
    refusal: refused ? signAssistRefusalCopy(initial?.reason) : null,
    error: seen?.kind === 'error' ? { message: seen.message, code: seen.code } : null,
    busy,
    refresh,
    stop,
    updateSigners,
    updateOutputLanguage,
  };
}

export interface UseSignAssistLanguagesOptions {
  /** Read only while true (for example once the create switch is on), so screens without it send nothing. */
  enabled: boolean;
  apiUserName?: string | null;
  apiKey?: string | null;
  /** A MediaSFU Cloud link or rooms endpoint, when not the default. */
  localLink?: string;
  /** Override the read (default `getSignAssistLanguagesOnMediaSFU`). */
  getSignAssistLanguages?: GetSignAssistLanguagesType;
}

/**
 * The sign languages MediaSFU offers now, read once when `enabled` turns true; `[]` until then, and on any failure (the
 * create switch then offers no choice and the server default, American Sign Language, applies).
 */
export function useSignAssistLanguages({
  enabled, apiUserName, apiKey, localLink, getSignAssistLanguages = getSignAssistLanguagesOnMediaSFU,
}: UseSignAssistLanguagesOptions): SignAssistLanguage[] {
  const [languages, setLanguages] = useState<SignAssistLanguage[]>([]);
  const read = useRef('');
  // kept in a ref: an inline override is a new function every render and must not start a new read
  const load = useRef(getSignAssistLanguages);
  load.current = getSignAssistLanguages;
  useEffect(() => {
    const key = `${apiUserName || ''}:${apiKey || ''}:${localLink || ''}`;
    if (!enabled || !apiUserName || !apiKey || read.current === key) return undefined;
    read.current = key;
    let live = true;
    load.current({ apiUserName, apiKey, localLink })
      .then((r) => { if (live && r.success) setLanguages(r.data); })
      .catch(() => { /* no choice offered: the server default applies */ });
    return () => { live = false; read.current = ''; };
  }, [enabled, apiUserName, apiKey, localLink]);
  return languages;
}

/** The assistant's captions from the room socket (`translation:transcript`, `[ASL] ...`), newest last. */
export function useSignAssistCaptions(socket: Socket | null | undefined, max = 40): SignAssistCaption[] {
  const [captions, setCaptions] = useState<SignAssistCaption[]>([]);
  useEffect(() => {
    if (!socket) return undefined;
    const on = (data: { speakerId?: string; speakerName?: string; originalText?: string; translatedText?: string; timestamp?: number }) => {
      if (!isSignAssistCaption(data)) return;
      const text = signCaptionText(data.translatedText || data.originalText || '');
      setCaptions((prev) => addSignCaption(prev, { at: data.timestamp || Date.now(), speakerName: data.speakerName || data.speakerId || '', text }, max));
    };
    socket.on('translation:transcript', on);
    return () => { socket.off('translation:transcript', on); };
  }, [socket, max]);
  return captions;
}
