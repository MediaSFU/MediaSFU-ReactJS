import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  createSignAvatarFrameParser,
  getPersonalSignAssistOnMediaSFU,
  readSignAvatarView,
  requestPersonalSignAssistOnMediaSFU,
  type PersonalSignAssistResult,
} from '../../methods/utils/personalSignAssistOnMediaSFU';
import {
  ModernPersonalSignAssistPanel,
  ModernPersonalSignAvatarTile,
  personalSignAssistMessage,
  usePersonalSignAssist,
  type UsePersonalSignAssistOptions,
} from './ModernPersonalSignAssist';
import { resolveSignAssistUi } from './signAssistOptions';

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const part = (body: string, extra = '') => `--frame\r\ncontent-type: image/jpeg\r\n${extra}content-length: ${body.length}\r\n\r\n${body}\r\n`;
const text = (b: Uint8Array) => String.fromCharCode(...Array.from(b));

const answer = (personal: Record<string, unknown> = {}, signAssist: Record<string, unknown> = {}) => ({
  personal: { member: 'guest7', signForMe: false, captionMySigning: false, readByHost: false, inRoom: false, avatarView: null, captions: null, ...personal },
  signAssist: { state: 'joined', origin: 'personal', avatar: true, signers: [], personalMembers: ['guest7'], ...signAssist },
});
const okResult = (personal: Record<string, unknown> = {}, signAssist: Record<string, unknown> = {}): PersonalSignAssistResult =>
  ({ ok: true, ...(answer(personal, signAssist) as any) });
const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) });
const streamOf = (chunks: Uint8Array[]) => {
  let i = 0;
  return { getReader: () => ({ read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }), releaseLock: () => undefined }) };
};

const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; jest.useRealTimers(); });

describe('the avatar view parser (multipart/x-mixed-replace, by content-length)', () => {
  test('frames come out whole wherever the chunks are split', () => {
    const frames = ['\xff\xd8JPEG-one\r\n\r\n--frame inside\xff\xd9', '\xff\xd8two\xff\xd9', '\xff\xd8three\xff\xd9'];
    const stream = bytes(frames.map((f) => part(f)).join(''));
    for (let size = 1; size <= stream.length; size += 7) {
      const got: string[] = [];
      const parser = createSignAvatarFrameParser((b) => got.push(text(b)));
      for (let i = 0; i < stream.length; i += size) parser.push(stream.subarray(i, i + size));
      expect(got).toEqual(frames);
    }
  });

  test('one chunk with many parts, header case and extra headers, and a part without a length skipped', () => {
    const got: string[] = [];
    const parser = createSignAvatarFrameParser((b) => got.push(text(b)));
    parser.push(bytes(`preamble\r\n${part('a1')}--frame\r\ncontent-type: text/plain\r\n\r\n${part('b2', 'X-Seq: 2\r\n').replace('content-length', 'Content-Length')}`));
    expect(got).toEqual(['a1', 'b2']);
  });
});

describe('the helpers', () => {
  test('request: POST to the personal URL with the room credential, only the fields given', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(200, answer({ signForMe: true })));
    global.fetch = fetchMock as any;
    const result = await requestPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: 's'.repeat(64), signForMe: true, apiBase: 'https://example.test/' });
    expect(fetchMock).toHaveBeenCalledWith('https://example.test/v1/rooms/p0abc123/sign-assist/personal', expect.objectContaining({
      method: 'POST',
      headers: { Authorization: `MediaSFU-Room p0abc123:${'s'.repeat(64)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ signForMe: true }),
    }));
    expect(result).toEqual(expect.objectContaining({ ok: true }));
    expect(result.ok && result.personal.signForMe).toBe(true);
    expect(result.ok && result.signAssist.personalMembers).toEqual(['guest7']);
  });

  test('request: both false turns off; nothing to change is refused before any call; default base', async () => {
    const fetchMock = jest.fn().mockResolvedValue(reply(200, answer()));
    global.fetch = fetchMock as any;
    await requestPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: 'x', signForMe: false, captionMySigning: false });
    expect(fetchMock.mock.calls[0][0]).toBe('https://mediasfu.com/v1/rooms/p0abc123/sign-assist/personal');
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ signForMe: false, captionMySigning: false }));
    const none = await requestPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: 'x' });
    expect(none).toEqual(expect.objectContaining({ ok: false, code: 'SIGN_ASSIST_INVALID', status: 0 }));
    const noSecret = await requestPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: '', signForMe: true });
    expect(noSecret).toEqual(expect.objectContaining({ ok: false, code: 'SIGN_ASSIST_NOT_A_MEMBER' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('a refusal resolves { ok: false, code, message, status }; a network failure too; never throws', async () => {
    global.fetch = jest.fn().mockResolvedValue(reply(403, { error: 'Personal sign assist is off in this room.', code: 'SIGN_ASSIST_PERSONAL_REFUSED' })) as any;
    await expect(requestPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: 'x', captionMySigning: true })).resolves.toEqual({
      ok: false, code: 'SIGN_ASSIST_PERSONAL_REFUSED', message: 'Personal sign assist is off in this room.', status: 403,
    });
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) as any;
    await expect(getPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: 'x' })).resolves.toEqual(
      expect.objectContaining({ ok: false, code: 'SIGN_ASSIST_UNREACHABLE', status: 0 }));
  });

  test('read: GET with the credential and no body; tokens and defaults read from the answer', async () => {
    const view = { url: 'https://bridge.test/api/sign-bridge/sessions/s1/avatar-view', token: 'sav1.p.s', expiresAt: 1764864000000 };
    const fetchMock = jest.fn().mockResolvedValue(reply(200, { personal: { member: 'guest7', signForMe: true, avatarView: view }, signAssist: { state: 'joining' } }));
    global.fetch = fetchMock as any;
    const result = await getPersonalSignAssistOnMediaSFU({ roomName: 'p0abc123', secret: 'x' });
    expect(fetchMock.mock.calls[0][1]).toEqual({ method: 'GET', headers: { Authorization: 'MediaSFU-Room p0abc123:x' } });
    expect(result).toEqual({
      ok: true,
      personal: { member: 'guest7', signForMe: true, captionMySigning: false, readByHost: false, inRoom: false, avatarView: view, captions: null },
      signAssist: { state: 'joining', origin: null, avatar: false, signers: [], personalMembers: [] },
    });
  });

  test('readSignAvatarView: Bearer token, frames to onFrame, and the end of the stream', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, body: streamOf([bytes(part('f1') + part('f2').slice(0, 9)), bytes(part('f2').slice(9))]) });
    global.fetch = fetchMock as any;
    const got: string[] = [];
    const result = await readSignAvatarView({ url: 'https://bridge.test/v', token: 'sav1.p.s', onFrame: (b) => got.push(text(b)) });
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer sav1.p.s' });
    expect(got).toEqual(['f1', 'f2']);
    expect(result).toEqual({ ok: true, ended: 'stream-end' });
  });

  test('readSignAvatarView: refusals by status when the bridge sends no code', async () => {
    for (const [status, code] of [[401, 'AVATAR_TOKEN_REQUIRED'], [403, 'NOT_A_VIEWER'], [429, 'TOO_MANY_VIEWERS']] as const) {
      global.fetch = jest.fn().mockResolvedValue(reply(status, { error: 'no' })) as any;
      await expect(readSignAvatarView({ url: 'u', token: 't', onFrame: jest.fn() })).resolves.toEqual({ ok: false, code, message: 'no', status });
    }
  });
});

function Harness(props: Partial<UsePersonalSignAssistOptions> & { enabled?: boolean }) {
  const assist = usePersonalSignAssist({ enabled: true, roomName: 'p0abc123', secret: 'x', member: 'guest7', retryAfterMs: 0, pollMs: 10, ...props });
  return <ModernPersonalSignAssistPanel assist={assist} />;
}

describe('the participant panel', () => {
  test('toggles show the answer, not the click; no prices anywhere', async () => {
    const getPersonalSignAssist = jest.fn().mockResolvedValue(okResult());
    // The server keeps signForMe off (another seat already covers it) but turns captions on.
    const requestPersonalSignAssist = jest.fn().mockResolvedValue(okResult({ signForMe: true, inRoom: true }));
    render(<Harness getPersonalSignAssist={getPersonalSignAssist} requestPersonalSignAssist={requestPersonalSignAssist} />);
    await waitFor(() => expect(getPersonalSignAssist).toHaveBeenCalledTimes(1));
    const signForMe = screen.getByRole('switch', { name: 'Sign for me' });
    expect(signForMe).toHaveAttribute('aria-checked', 'false');
    await act(async () => { fireEvent.click(signForMe); });
    expect(requestPersonalSignAssist).toHaveBeenCalledWith(expect.objectContaining({ roomName: 'p0abc123', secret: 'x', signForMe: true }));
    expect(signForMe).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('personal-sign-assist-panel')).toHaveTextContent('The room already shows a signing avatar');
    requestPersonalSignAssist.mockResolvedValueOnce(okResult({ signForMe: true, inRoom: true, captionMySigning: false }));
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Caption my signing (beta)' })); });
    expect(screen.getByRole('switch', { name: 'Caption my signing (beta)' })).toHaveAttribute('aria-checked', 'false');
    expect(document.body).not.toHaveTextContent('$');
  });

  test('a refusal keeps the toggle off and shows the participant wording', async () => {
    const requestPersonalSignAssist = jest.fn().mockResolvedValue({ ok: false, code: 'SIGN_ASSIST_PERSONAL_REFUSED', message: 'off', status: 403 });
    render(<Harness getPersonalSignAssist={jest.fn().mockResolvedValue(okResult())} requestPersonalSignAssist={requestPersonalSignAssist} />);
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Caption my signing (beta)' })); });
    expect(screen.getByRole('switch', { name: 'Caption my signing (beta)' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('alert')).toHaveTextContent("The host doesn't allow personal sign assist in this room.");
  });

  test('"starting" is retried once; then the server text', async () => {
    const starting = { ok: false, code: 'SIGN_ASSIST_STARTING', message: 'The assistant is starting.', status: 409 } as const;
    const requestPersonalSignAssist = jest.fn().mockResolvedValueOnce(starting).mockResolvedValueOnce(okResult({ signForMe: true }));
    render(<Harness getPersonalSignAssist={jest.fn().mockResolvedValue(okResult())} requestPersonalSignAssist={requestPersonalSignAssist} pollMs={0} />);
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Sign for me' })); });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Sign for me' })).toHaveAttribute('aria-checked', 'true'));
    expect(requestPersonalSignAssist).toHaveBeenCalledTimes(2);

    requestPersonalSignAssist.mockReset().mockResolvedValue(starting);
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Caption my signing (beta)' })); });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The assistant is starting.'));
    expect(requestPersonalSignAssist).toHaveBeenCalledTimes(2);
  });

  test('while the seat starts, the state is read again until the private view appears', async () => {
    const view = { url: 'https://bridge.test/v', token: 't1', expiresAt: null };
    const getPersonalSignAssist = jest.fn()
      .mockResolvedValueOnce(okResult())
      .mockResolvedValueOnce(okResult({ signForMe: true }, { state: 'joining' }))
      .mockResolvedValue(okResult({ signForMe: true, avatarView: view }, { state: 'joined' }));
    const requestPersonalSignAssist = jest.fn().mockResolvedValue(okResult({ signForMe: true }, { state: 'starting' }));
    render(<Harness getPersonalSignAssist={getPersonalSignAssist} requestPersonalSignAssist={requestPersonalSignAssist} />);
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Sign for me' })); });
    expect(screen.getByTestId('personal-sign-assist-starting')).toHaveTextContent('Starting the sign assistant');
    await waitFor(() => expect(getPersonalSignAssist).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.queryByTestId('personal-sign-assist-starting')).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(getPersonalSignAssist).toHaveBeenCalledTimes(3); // stopped once the view is there
  });

  test('leaving the room turns both off, with the credentials that turned them on', async () => {
    const requestPersonalSignAssist = jest.fn().mockResolvedValue(okResult({ captionMySigning: true }));
    const { rerender } = render(<Harness getPersonalSignAssist={jest.fn().mockResolvedValue(okResult())} requestPersonalSignAssist={requestPersonalSignAssist} />);
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: 'Caption my signing (beta)' })); });
    await act(async () => {
      rerender(<Harness enabled={false} roomName="" secret="" getPersonalSignAssist={jest.fn()} requestPersonalSignAssist={requestPersonalSignAssist} />);
    });
    expect(requestPersonalSignAssist).toHaveBeenLastCalledWith(expect.objectContaining({
      roomName: 'p0abc123', secret: 'x', signForMe: false, captionMySigning: false, keepalive: true,
    }));
  });

  test('a name the assistant cannot use: toggles disabled, a clear note, no call', async () => {
    const getPersonalSignAssist = jest.fn();
    render(<Harness member="guest_7!" getPersonalSignAssist={getPersonalSignAssist} requestPersonalSignAssist={jest.fn()} />);
    expect(screen.getByRole('switch', { name: 'Sign for me' })).toBeDisabled();
    expect(screen.getByTestId('personal-sign-assist-name')).toHaveTextContent('2 to 10 letters or digits');
    await new Promise((r) => setTimeout(r, 20));
    expect(getPersonalSignAssist).not.toHaveBeenCalled();
  });

  test('wording: defaults per code, developer labels win, unknown codes show the server text', () => {
    const ui = resolveSignAssistUi({ labels: { refusals: { SIGN_ASSIST_RATE_LIMITED: { message: 'Slow down.' } } } });
    expect(personalSignAssistMessage({ code: 'SIGN_ASSIST_BUSY', message: 'x' }, ui)).toBe('The sign assistant is busy. Try again in a few minutes.');
    expect(personalSignAssistMessage({ code: 'SIGN_ASSIST_NOT_A_MEMBER', message: 'x' }, ui)).toBe('Join the room first.');
    expect(personalSignAssistMessage({ code: 'SIGN_ASSIST_RATE_LIMITED', message: 'x' }, ui)).toBe('Slow down.');
    expect(personalSignAssistMessage({ code: 'SOMETHING_NEW', message: 'Server says no.' }, ui)).toBe('Server says no.');
  });

  test('hiddenFields hides one toggle', () => {
    const assist = { personal: null, signAssist: null, busy: 'reading', error: null, starting: false, nameProblem: false,
      setSignForMe: jest.fn(), setCaptionMySigning: jest.fn(), refresh: jest.fn(), turnOff: jest.fn() } as any;
    render(<ModernPersonalSignAssistPanel assist={assist} options={{ hiddenFields: ['captionMySigning'] }} />);
    expect(screen.getByRole('switch', { name: 'Sign for me' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Caption my signing (beta)' })).toBeNull();
  });
});

describe('the private tile', () => {
  const urls: string[] = [];
  const revoked: string[] = [];
  beforeEach(() => {
    urls.length = 0; revoked.length = 0;
    (URL as any).createObjectURL = jest.fn(() => { const u = `blob:frame-${urls.length + 1}`; urls.push(u); return u; });
    (URL as any).revokeObjectURL = jest.fn((u: string) => revoked.push(u));
  });

  test('labelled "only you see this", shows the latest frame and revokes the previous one', async () => {
    let push: (b: Uint8Array) => void = () => undefined;
    let finish: (r: any) => void = () => undefined;
    const readView = jest.fn(({ onFrame }) => { push = onFrame; return new Promise((r) => { finish = r; }); });
    const { unmount } = render(<ModernPersonalSignAvatarTile view={{ url: 'u', token: 't', expiresAt: null }} readView={readView as any} />);
    const tile = screen.getByRole('region', { name: 'Sign for me (only you see this)' });
    expect(tile).toHaveTextContent('Waiting for the signing avatar');
    expect(readView).toHaveBeenCalledWith(expect.objectContaining({ url: 'u', token: 't' }));
    act(() => { push(bytes('a')); push(bytes('b')); });
    expect(tile.querySelector('img')).toHaveAttribute('src', 'blob:frame-2');
    expect(revoked).toEqual(['blob:frame-1']);
    await act(async () => { finish({ ok: true, ended: 'stream-end' }); });
    expect(tile).toHaveTextContent('Sign for me stopped.');
    unmount();
    expect(revoked).toEqual(['blob:frame-1', 'blob:frame-2']);
  });

  test('an expired token asks for a fresh one', async () => {
    const onExpired = jest.fn();
    const readView = jest.fn().mockResolvedValue({ ok: false, code: 'AVATAR_TOKEN_REQUIRED', message: 'expired', status: 401 });
    render(<ModernPersonalSignAvatarTile view={{ url: 'u', token: 't', expiresAt: null }} readView={readView} onExpired={onExpired} />);
    await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
  });
});
