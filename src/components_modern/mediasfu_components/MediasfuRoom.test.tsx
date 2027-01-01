import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import { ROOM_PARTS, ROOM_PRESETS, roomServerFunctions, withoutHidden } from './roomConfig';
import { MediasfuRoom } from './MediasfuRoom';

// The room itself is replaced: here only what MediasfuRoom gives it, and what it shows before and after, counts.
let mockGiven: any;
jest.mock('./ModernMediasfuGeneric', () => ({
  __esModule: true,
  default: (props: any) => {
    mockGiven = props;
    const Page = props.customPreJoinPage;
    return Page ? <Page parameters={{}} credentials={{ apiUserName: '', apiKey: '' }} /> : null;
  },
}));
let mockPages: any[] = [];
jest.mock('../misc_components/ModernPreJoinPage', () => ({
  __esModule: true,
  default: (props: any) => { mockPages.push(props); return props.returnUI ? <p>the form</p> : null; },
}));

const answers: Array<() => unknown> = [];
const asked: Array<{ url: string; init: any }> = [];
const reply = (status: number, body: unknown) => () => ({ ok: status < 300, status, json: async () => body });

beforeEach(() => {
  mockGiven = undefined; mockPages = []; answers.length = 0; asked.length = 0;
  localStorage.clear();
  (global as any).fetch = async (url: string, init: any) => { asked.push({ url, init }); return answers.shift()!(); };
});

describe('MediasfuRoom', () => {
  test('with a name and a room it joins at once', () => {
    render(<MediasfuRoom server="/api/mediasfu" room="p12345678" name="ava" />);
    expect(screen.getByRole('status').textContent).toContain('Joining the room');
    expect(mockPages[0].returnUI).toBe(false);
    expect(mockPages[0].noUIPreJoinOptions).toEqual({ action: 'join', meetingID: 'p12345678', userName: 'ava' });
  });

  test('without a room it creates one of the kind the preset says', () => {
    render(<MediasfuRoom server="/api/mediasfu" name="ava" preset="webinar" newRoom={{ duration: 30 }} />);
    expect(mockPages[0].noUIPreJoinOptions).toEqual({ action: 'create', userName: 'ava', duration: 30, capacity: 10, supportSIP: false, eventType: 'webinar' });
  });

  test('without a name it shows the form, filled with what is known', () => {
    render(<MediasfuRoom server="/api/mediasfu" room="p12345678" preset="broadcast" />);
    expect(screen.getByText('the form')).toBeTruthy();
    expect(mockPages[0].prefill).toEqual({ meetingID: 'p12345678', eventType: 'broadcast' });
  });

  test('a refusal reaches the person and the app; Try again starts again', () => {
    const errors: unknown[] = [];
    render(<MediasfuRoom server="/x" room="p12345678" name="ava" onError={(e) => errors.push(e)} />);
    const error = { action: 'join' as const, message: 'Unable to join room. The room is full.', code: 'ROOM_FULL' };
    act(() => mockPages[mockPages.length - 1].onPreJoinError(error));
    expect(screen.getByRole('alert').textContent).toContain('The room is full.');
    expect(errors).toEqual([error]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status').textContent).toContain('Joining');
  });

  test('after the call it says so, tells the app once, and never joins by itself', () => {
    let ended = 0;
    render(<MediasfuRoom server="/x" room="p12345678" name="ava" onEnded={() => { ended += 1; }} />);
    mockPages = [];
    act(() => mockGiven.onRoomEnded());
    expect(ended).toBe(1);
    expect(mockGiven.reloadOnExit).toBe(false);
    expect(screen.getByRole('status').textContent).toContain('You left the room');
    expect(mockPages).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Join again' }));
    expect(mockPages[0].noUIPreJoinOptions.action).toBe('join');
  });

  test('preset and config are put together, and other options pass through', () => {
    const uiOverrides = { menuModal: { render: () => null } } as never;
    render(<MediasfuRoom server="/x" name="ava" preset="audio" config={{ hide: ['chat'], logo: '/l.svg' }} uiOverrides={uiOverrides} />);
    expect(mockGiven.config.hide).toEqual(expect.arrayContaining(['camera', 'screenShare', 'chat']));
    expect(mockGiven.config.logo).toBe('/l.svg');
    expect(mockGiven.uiOverrides.menuModal).toBe((uiOverrides as any).menuModal);
    expect(JSON.stringify(mockGiven.config)).not.toMatch(/bitrate|price|capacity/i);
  });
});

describe('roomServerFunctions', () => {
  const payload = { action: 'create', userName: 'ava', duration: 60, capacity: 10, eventType: 'conference' } as never;
  const ask = (functions = roomServerFunctions('/api/mediasfu/')) =>
    functions.createMediaSFURoom({ payload, apiUserName: 'never', apiKey: 'sent' });

  test('calls the two routes of the guide and never sends a key', async () => {
    answers.push(reply(200, { success: true, data: { roomName: 'p1' } }), reply(200, { success: true, data: { roomName: 'p1' } }));
    const functions = roomServerFunctions('/api/mediasfu/');
    expect(await ask(functions)).toEqual({ success: true, data: { roomName: 'p1' } });
    await functions.joinMediaSFURoom({ payload: { action: 'join', meetingID: 'p1', userName: 'ben' }, apiUserName: 'never', apiKey: 'sent' } as never);
    expect(asked.map((a) => a.url)).toEqual(['/api/mediasfu/create-room', '/api/mediasfu/join-room']);
    expect(JSON.stringify(asked)).not.toMatch(/never|"sent"|Authorization/);
  });

  test('a lost answer: the same key again, so ONE room; then a new key', async () => {
    const lost = () => { throw new TypeError('Failed to fetch'); };
    answers.push(lost, reply(502, null), reply(200, { success: true, data: { roomName: 'p1' } }), reply(200, { success: true, data: { roomName: 'p2' } }));
    expect((await ask()).success).toBe(false);
    expect((await ask()).success).toBe(false);
    expect((await ask()).success).toBe(true);
    await ask();
    const keys = asked.map((a) => a.init.headers['Idempotency-Key']);
    expect(new Set(keys.slice(0, 3)).size).toBe(1);
    expect(keys[3]).not.toBe(keys[0]);
  });

  test("takes MediaSFU's own answer too, and says what went wrong", async () => {
    answers.push(reply(201, { roomName: 'p9', secret: 's' }), reply(402, { success: false, error: 'No credit', code: 'SIGN_CREDITS_REQUIRED' }), reply(404, null));
    expect(await ask()).toEqual({ success: true, data: { roomName: 'p9', secret: 's' } });
    expect((await ask()).data).toEqual({ error: 'No credit', status: 402, code: 'SIGN_CREDITS_REQUIRED' });
    expect((await ask()).data).toEqual({ error: 'There is no /api/mediasfu/create-room on your server.', status: 404 });
  });

  test('a sign-in token is read at the time of each request', async () => {
    let token = 'one';
    const functions = roomServerFunctions({ url: '/api', headers: () => ({ Authorization: `Bearer ${token}` }), credentials: 'include' });
    answers.push(reply(400, { error: 'x' }), reply(400, { error: 'x' }));
    await ask(functions); token = 'two'; await ask(functions);
    expect(asked.map((a) => a.init.headers.Authorization)).toEqual(['Bearer one', 'Bearer two']);
    expect(asked[0].init.credentials).toBe('include');
  });
});

describe('config', () => {
  test('colors are mixed from two, and everything goes back without them', async () => {
    const names = Object.getOwnPropertyNames(MediasfuColors).filter((n) => typeof (MediasfuColors as any)[n] === 'string');
    const all = () => JSON.stringify([...names.map((n) => (MediasfuColors as any)[n]), ...[true, false].flatMap((d) => [
      MediasfuColors.brandGradient(d), MediasfuColors.oceanGradient(d), MediasfuColors.auroraGradient(d), MediasfuColors.iridescentGradient(d), MediasfuColors.pageGlow(d)])]);
    const before = all();
    MediasfuColors.applyRoomColors({ accent: '#0f766e', background: '#06121a' });
    expect(MediasfuColors.primary).toBe('#0f766e');
    expect(MediasfuColors.backgroundDark).toBe('#06121a');
    expect(MediasfuColors.background).toBe('#F8FAFC');
    expect(all()).not.toMatch(/6366F1|818CF8|3B82F6/i);
    MediasfuColors.applyRoomColors({ accent: '#b45309' });
    expect(MediasfuColors.backgroundDark).toBe('#0F172A');
    MediasfuColors.applyRoomColors({ accent: 'teal' });
    expect(all()).toBe(before);
    MediasfuColors.applyRoomColors();
    expect(all()).toBe(before);
  });

  test('hiding takes out the named buttons only, and nothing hidden gives the same list', async () => {
    const buttons = [{ part: 'camera' }, { part: 'chat' }, {}];
    expect(withoutHidden(buttons, ['camera'])).toEqual([{ part: 'chat' }, {}]);
    expect(withoutHidden(buttons, undefined)).toBe(buttons);
    expect(withoutHidden(buttons, [])).toBe(buttons);
    for (const preset of Object.values(ROOM_PRESETS)) preset.hide.forEach((part) => expect(ROOM_PARTS).toContain(part));
    await waitFor(() => true);
  });

  test('every part names a button of the room, and every named button is a part', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, 'ModernMediasfuGeneric.tsx'), 'utf8');
    const used = new Set([...source.matchAll(/^\s+part: '(\w+)'/gm)].map((m) => m[1]));
    expect([...used].sort()).toEqual([...ROOM_PARTS].sort());
  });
});
