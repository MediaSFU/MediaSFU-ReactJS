/**
 * The language sign readings come out in (signAssist.outputLanguage, live Dec 8 2026): asked for on create, changed while
 * the room runs (POST /v1/rooms/:room/sign-assist/output-language), shown and picked only where MediaSFU says it. An
 * older server says nothing, and the screens then look as before.
 */
import React from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { ModernSignAssistPanel } from './ModernSignAssistPanel';
import { ModernSignAssistSwitch } from './ModernSignAssistSwitch';
import { useSignAssist } from './useSignAssist';
import { outputLanguageChoices, outputLanguageLabel, signAssistRefusalCopy, signAssistRequest } from './signAssistUi';
import { resolveSignAssistApi, updateSignAssistOutputLanguageOnMediaSFU } from '../../methods/utils/signAssistOnMediaSFU';

const creds = { roomName: 'smu12345678', apiUserName: 'sampleusr', apiKey: 'a'.repeat(64) };
const block = (over: Record<string, unknown> = {}) => ({
  state: 'joined', room: 'smu12345678', minutes: 3, chargedUsd: 0.66, ratePerMinuteUsd: 0.22, maxMinutes: 15,
  avatar: true, signers: ['host01'], voice: true, stopReason: null, startedAt: null, endedAt: null, ...over,
});
const answer = (over: Record<string, unknown> = {}) => ({ success: true as const, data: { signAssist: block(over) } as any });
const LANGUAGES = [{ code: 'fr', label: 'French' }, { code: 'es', label: 'Spanish' }];
const ROW = 'Captions and voice from signing in';

describe('updateSignAssistOutputLanguageOnMediaSFU', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });
  const reply = (status: number, body: unknown) => jest.fn(async () => ({
    ok: status < 300, status, statusText: '', headers: { get: () => 'application/json' },
    text: async () => JSON.stringify(body), json: async () => body,
  })) as any;

  test('posts only outputLanguage to the room and answers the status', async () => {
    const f = global.fetch = reply(200, { signAssist: block({ outputLanguage: 'fr' }) });
    const r = await updateSignAssistOutputLanguageOnMediaSFU({ ...creds, outputLanguage: ' fr ' });
    expect(f.mock.calls[0][0]).toBe('https://mediasfu.com/v1/rooms/smu12345678/sign-assist/output-language');
    expect(f.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ outputLanguage: 'fr' });
    expect(r.success && r.data.outputLanguage).toBe('fr');
    await updateSignAssistOutputLanguageOnMediaSFU({ ...creds, outputLanguage: 'fr', extra: { voice: true } } as any);
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ outputLanguage: 'fr' });
  });

  test("'' (English) is sent, not dropped", async () => {
    const f = global.fetch = reply(200, { signAssist: block({ outputLanguage: '' }) });
    const r = await updateSignAssistOutputLanguageOnMediaSFU({ ...creds, outputLanguage: '' });
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ outputLanguage: '' });
    expect(r.success && r.data.outputLanguage).toBe('');
  });

  test('a refusal keeps the code; a missing language and a Community Edition link are not sent', async () => {
    let f = global.fetch = reply(400, { error: 'That language is not supported', code: 'SIGN_ASSIST_LANGUAGE_UNSUPPORTED' });
    const r = await updateSignAssistOutputLanguageOnMediaSFU({ ...creds, outputLanguage: 'xx' });
    expect(r.success).toBe(false);
    expect((r.data as any).code).toBe('SIGN_ASSIST_LANGUAGE_UNSUPPORTED');
    f = global.fetch = reply(200, {});
    const none = await updateSignAssistOutputLanguageOnMediaSFU({ ...creds } as any);
    expect((none.data as any).code).toBe('SIGN_ASSIST_INVALID');
    const ce = await updateSignAssistOutputLanguageOnMediaSFU({ ...creds, outputLanguage: 'fr', localLink: 'http://localhost:3000' });
    expect((ce.data as any).code).toBe('SIGN_ASSIST_UNAVAILABLE');
    expect(f).not.toHaveBeenCalled();
  });

  test('the other sign assist addresses are unchanged', () => {
    expect(resolveSignAssistApi(undefined, 'smu12345678')).toMatch(/\/sign-assist$/);
    expect(resolveSignAssistApi(undefined, 'smu12345678', true)).toMatch(/\/sign-assist\/stop$/);
    expect(resolveSignAssistApi(undefined, 'smu12345678', 'stop')).toMatch(/\/sign-assist\/stop$/);
    expect(resolveSignAssistApi(undefined, 'smu12345678', 'signers')).toMatch(/\/sign-assist\/signers$/);
  });
});

describe('the create', () => {
  test('sends the language when one is chosen, and nothing for English', () => {
    expect(signAssistRequest(true, { signers: ['host01'], outputLanguage: 'fr' })).toEqual({ avatar: true, signers: ['host01'], outputLanguage: 'fr' });
    expect(signAssistRequest(true, { signers: ['host01'], outputLanguage: '' })).toEqual({ avatar: true, signers: ['host01'] });
    expect(signAssistRequest(true, { signers: ['host01'] })).toEqual({ avatar: true, signers: ['host01'] });
  });

  test('a sign language that reads nobody sends none', () => {
    expect(signAssistRequest(true, { signLanguage: { code: 'bfi', readsSigning: false }, outputLanguage: 'fr' }))
      .toEqual({ avatar: true, signers: [], signLanguage: 'bfi' });
  });

  const base = { checked: true, onChange: () => {}, avatar: true, onAvatarChange: () => {}, hostName: 'host01' };
  test('the switch offers a choice only when the app lists languages', () => {
    const pick = jest.fn();
    const { rerender } = render(<ModernSignAssistSwitch {...base} onOutputLanguageChange={pick} />);
    expect(screen.queryByTestId('sign-assist-output-language-choice')).toBeNull();
    rerender(<ModernSignAssistSwitch {...base} onOutputLanguageChange={pick} options={{ outputLanguages: LANGUAGES }} />);
    const select = screen.getByTestId('sign-assist-output-language-choice') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(['English', 'French', 'Spanish']);
    expect(select.value).toBe('');
    fireEvent.change(select, { target: { value: 'fr' } });
    expect(pick).toHaveBeenCalledWith('fr');
    rerender(<ModernSignAssistSwitch {...base} onOutputLanguageChange={pick}
      options={{ outputLanguages: LANGUAGES, hiddenFields: ['outputLanguageChoice'] }} />);
    expect(screen.queryByTestId('sign-assist-output-language-choice')).toBeNull();
  });
});

describe('the room panel', () => {
  const panel = (over: Record<string, unknown>, props: Record<string, unknown> = {}) => render(
    <ModernSignAssistPanel {...creds} refreshSeconds={0} getSignAssistStatus={jest.fn(async () => answer(over))} {...props} />);
  const ready = () => waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));

  test('an older server says nothing: no row and no choice, even with a list', async () => {
    panel({}, { options: { outputLanguages: LANGUAGES } });
    await ready();
    expect(screen.queryByText(ROW)).toBeNull();
    expect(screen.queryByTestId('sign-assist-output-language')).toBeNull();
  });

  test('English without a list looks as before; another language is named', async () => {
    const { unmount } = panel({ outputLanguage: '' });
    await ready();
    expect(screen.queryByText(ROW)).toBeNull();
    unmount();
    panel({ outputLanguage: 'fr' });
    await ready();
    expect(screen.getByText(ROW)).toBeInTheDocument();
    expect(screen.getByText('French')).toBeInTheDocument();
  });

  test('picking one sends it and shows what MediaSFU answered', async () => {
    const update = jest.fn(async () => answer({ outputLanguage: 'es' }));
    panel({ outputLanguage: '' }, { options: { outputLanguages: LANGUAGES }, updateSignAssistOutputLanguage: update });
    await ready();
    fireEvent.change(screen.getByTestId('sign-assist-output-language'), { target: { value: 'es' } });
    await waitFor(() => expect((screen.getByTestId('sign-assist-output-language') as HTMLSelectElement).value).toBe('es'));
    expect(update).toHaveBeenCalledWith({ ...creds, localLink: undefined, outputLanguage: 'es' });
  });

  test('a refusal says so and keeps the language shown', async () => {
    const update = jest.fn(async () => ({ success: false as const, data: { error: 'x', code: 'SIGN_ASSIST_LANGUAGE_UNAVAILABLE' } }));
    panel({ outputLanguage: 'fr' }, { options: { outputLanguages: LANGUAGES }, updateSignAssistOutputLanguage: update });
    await ready();
    fireEvent.change(screen.getByTestId('sign-assist-output-language'), { target: { value: '' } });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(signAssistRefusalCopy('SIGN_ASSIST_LANGUAGE_UNAVAILABLE')!.message));
    expect((screen.getByTestId('sign-assist-output-language') as HTMLSelectElement).value).toBe('fr');
  });

  test('a language that reads nobody, and a hidden field, show none of it', async () => {
    const { unmount } = panel({ outputLanguage: 'fr', readsSigning: false }, { options: { outputLanguages: LANGUAGES } });
    await ready();
    expect(screen.queryByText(ROW)).toBeNull();
    unmount();
    panel({ outputLanguage: 'fr' }, { options: { outputLanguages: LANGUAGES, hiddenFields: ['outputLanguage'] } });
    await ready();
    expect(screen.queryByText(ROW)).toBeNull();
  });
});

describe('answers that arrive late', () => {
  const later = () => { let done: (v: any) => void = () => {}; const p = new Promise<any>((r) => { done = r; }); return { p, done }; };
  const start = (over: Record<string, unknown>) => renderHook((props: any) => useSignAssist({ ...creds, refreshSeconds: 0, ...over, ...props }), { initialProps: {} });

  test('a read that started before a change was answered does not bring the old language back', async () => {
    const reads = [Promise.resolve(answer({ outputLanguage: '' }))];
    const slow = later();
    const getSignAssistStatus = jest.fn(() => reads.shift() ?? slow.p);
    const { result } = start({ getSignAssistStatus, updateSignAssistOutputLanguage: async () => answer({ outputLanguage: 'fr' }) });
    await waitFor(() => expect(result.current.status?.outputLanguage).toBe(''));
    act(() => { void result.current.refresh(); });
    await act(async () => { expect(await result.current.updateOutputLanguage('fr')).toEqual({ ok: true }); });
    await act(async () => { slow.done(answer({ outputLanguage: '' })); });
    expect(result.current.status?.outputLanguage).toBe('fr');
  });

  test('a change answered after a stop, or for a room already left, is dropped', async () => {
    const slow = later();
    const { result } = start({
      getSignAssistStatus: async () => answer({ outputLanguage: '' }),
      stopSignAssist: async () => answer({ state: 'ended' }),
      updateSignAssistOutputLanguage: () => slow.p,
    });
    await waitFor(() => expect(result.current.state).toBe('joined'));
    let sent: Promise<unknown> = Promise.resolve();
    act(() => { sent = result.current.updateOutputLanguage('fr'); });
    await act(async () => { await result.current.stop(); });
    await act(async () => { slow.done(answer({ outputLanguage: 'fr' })); await sent; });
    expect(result.current.state).toBe('ended');

    const slow2 = later();
    const other = start({
      getSignAssistStatus: async (o: any) => answer({ room: o.roomName, outputLanguage: '' }),
      updateSignAssistOutputLanguage: () => slow2.p,
    });
    await waitFor(() => expect(other.result.current.status?.room).toBe('smu12345678'));
    act(() => { sent = other.result.current.updateOutputLanguage('fr'); });
    other.rerender({ roomName: 'smu87654321' });
    await waitFor(() => expect(other.result.current.status?.room).toBe('smu87654321'));
    await act(async () => { slow2.done(answer({ outputLanguage: 'fr' })); await sent; });
    expect(other.result.current.status?.room).toBe('smu87654321');
    expect(other.result.current.status?.outputLanguage).toBe('');
  });

  test('two changes at once end on a fresh read that has both', async () => {
    const signers = later();
    const language = later();
    let now = answer({ outputLanguage: '', signers: ['host01'] });
    const { result } = start({
      getSignAssistStatus: async () => now,
      updateSignAssistSigners: () => signers.p,
      updateSignAssistOutputLanguage: () => language.p,
    });
    await waitFor(() => expect(result.current.status?.signers).toEqual(['host01']));
    act(() => { void result.current.updateOutputLanguage('fr'); void result.current.updateSigners(['ana']); });
    now = answer({ outputLanguage: 'fr', signers: ['ana'] });
    await act(async () => { signers.done(now); });
    await act(async () => { language.done(answer({ outputLanguage: 'fr', signers: ['host01'] })); });
    await waitFor(() => expect(result.current.busy).toBeNull());
    expect(result.current.status?.signers).toEqual(['ana']);
    expect(result.current.status?.outputLanguage).toBe('fr');
  });

  test('an older read that answers after one that said ended is dropped', async () => {
    let next: Promise<any> = Promise.resolve(answer({}));
    const { result } = start({ getSignAssistStatus: () => next });
    await waitFor(() => expect(result.current.state).toBe('joined'));
    const slow = later();
    next = slow.p;
    act(() => { void result.current.refresh(); });
    next = Promise.resolve(answer({ state: 'ended' }));
    await act(async () => { await result.current.refresh(); });
    await act(async () => { slow.done(answer({})); });
    expect(result.current.state).toBe('ended');
  });

  test('a read that says ended wins over a change still on its way, and a failed old read does not hide a change', async () => {
    const slow = later();
    let next: Promise<any> = Promise.resolve(answer({ outputLanguage: '' }));
    const { result } = start({ getSignAssistStatus: () => next, updateSignAssistOutputLanguage: () => slow.p });
    await waitFor(() => expect(result.current.state).toBe('joined'));
    act(() => { void result.current.updateOutputLanguage('fr'); });
    next = Promise.resolve(answer({ state: 'ended' }));
    await act(async () => { await result.current.refresh(); });
    await act(async () => { slow.done(answer({ outputLanguage: 'fr' })); });
    expect(result.current.state).toBe('ended');

    let fail: (e: Error) => void = () => {};
    let read: Promise<any> = Promise.resolve(answer({ outputLanguage: '' }));
    const two = start({ getSignAssistStatus: () => read, updateSignAssistOutputLanguage: async () => answer({ outputLanguage: 'fr' }) });
    await waitFor(() => expect(two.result.current.state).toBe('joined'));
    read = new Promise((_, no) => { fail = no; });
    let reading: Promise<void> = Promise.resolve();
    act(() => { reading = two.result.current.refresh(); });
    await act(async () => { await two.result.current.updateOutputLanguage('fr'); });
    await act(async () => { fail(new Error('offline')); await reading; });
    expect(two.result.current.status?.outputLanguage).toBe('fr');
  });
});

test('a language listed twice is offered once', () => {
  expect(outputLanguageChoices([...LANGUAGES, { code: 'FR', label: 'Français' }], 'English').map((l) => l.label)).toEqual(['English', 'French', 'Spanish']);
});

test('English is added once, and every English form is English', () => {
  expect(outputLanguageChoices(LANGUAGES, 'English').map((l) => l.code)).toEqual(['', 'fr', 'es']);
  expect(outputLanguageChoices([{ code: 'en-GB', label: 'English (UK)' }, ...LANGUAGES], 'English').map((l) => l.code)).toEqual(['en-GB', 'fr', 'es']);
  expect(outputLanguageChoices(undefined, 'English')).toEqual([]);
  expect(outputLanguageLabel('', undefined, 'English')).toBe('English');
  expect(outputLanguageLabel('FR', LANGUAGES, 'English')).toBe('French');
});
