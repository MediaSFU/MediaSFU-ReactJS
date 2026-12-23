import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { updateSignAssistSignersOnMediaSFU } from '../../methods/utils/signAssistOnMediaSFU';
import { ModernSignAssistPanel } from './ModernSignAssistPanel';
import { ModernSignAssistSwitch } from './ModernSignAssistSwitch';
import {
  ModernSignAvatarDock,
  SIGN_AVATAR_DISMISSED_STORAGE_KEY,
  SIGN_AVATAR_DOCK_STORAGE_KEY,
  SignAvatarTileControls,
  getSignAvatarDockState,
  isSignAvatarDismissedIn,
  isSignAvatarParticipant,
  nearestCorner,
  placeSignAvatar,
  readSignAvatarObstacles,
  resetSignAvatarDock,
  signAvatarWidthFor,
} from './ModernSignAvatarDock';
import { resolveCreateSigners, signAssistChoiceProblem, signAssistRequest, signerNameProblem } from './signAssistUi';

const joined = (over: Record<string, unknown> = {}) => ({
  success: true as const,
  data: {
    signAssist: {
      state: 'joined', room: 'smu12345678', minutes: 3, chargedUsd: 0.75, ratePerMinuteUsd: 0.25, maxMinutes: 15,
      avatar: true, signers: ['host01'], voice: true, stopReason: null, startedAt: null, endedAt: null, ...over,
    },
  } as any,
});
const base = { roomName: 'smu12345678', apiUserName: 'sampleusr', apiKey: 'a'.repeat(64), refreshSeconds: 0 };

describe('voice and signers at create', () => {
  test('the request carries voice and the signers chosen; the host alone by default', () => {
    expect(signAssistRequest(true)).toEqual({ avatar: true });
    expect(signAssistRequest(true, { voice: true, signers: ['host01', 'guest7', 'host01'] }))
      .toEqual({ avatar: true, voice: true, signers: ['host01', 'guest7'] });
    expect(resolveCreateSigners(null, 'host01')).toEqual(['host01']);
    expect(resolveCreateSigners(null, 'Jane Doe')).toEqual([]);
    expect(resolveCreateSigners(['guest7'], 'host01')).toEqual(['guest7']);
  });

  test('signer names follow MediaSFU\'s rule, as they are typed', () => {
    expect(signerNameProblem('guest7')).toBeNull();
    expect(signerNameProblem('7guest')).toBe('format');
    expect(signerNameProblem('a')).toBe('format');
    expect(signerNameProblem('elevenchars')).toBe('format');
    expect(signerNameProblem('CapSign')).toBe('reserved');
    expect(signerNameProblem('Host01', ['host01'])).toBe('duplicate');
    expect(signerNameProblem('guest5', ['a1', 'b2', 'c3', 'd4'])).toBe('full');
  });

  test('voice with no signers is refused before sending; so is no avatar and no signers', () => {
    expect(signAssistChoiceProblem(true, true, [])).toBe('voiceNeedsSigner');
    expect(signAssistChoiceProblem(false, false, [])).toBe('nothingToDo');
    expect(signAssistChoiceProblem(true, false, [])).toBeNull(); // avatar only
    expect(signAssistChoiceProblem(true, true, ['guest7'])).toBeNull();
  });

  test('the switch offers "Speak signing aloud" with its price hint, and "Who signs" with guests by their join name', () => {
    const onVoice = jest.fn(), onSigners = jest.fn();
    const { rerender } = render(
      <ModernSignAssistSwitch checked onChange={jest.fn()} avatar onAvatarChange={jest.fn()} voice={false} onVoiceChange={onVoice}
        signers={null} onSignersChange={onSigners} hostName="host01" options={{ showSignAssistPricing: true, priceHints: { voicePerMinuteUsd: 0.03 } }} />,
    );
    expect(screen.getByTestId('sign-assist-voice-note')).toHaveTextContent('Adds $0.03 a minute.');
    fireEvent.click(screen.getByLabelText('Speak signing aloud (beta)'));
    expect(onVoice).toHaveBeenCalledWith(true);
    expect(screen.getByTestId('sign-assist-signers')).toHaveTextContent('host01 (you)');
    expect(screen.getByTestId('sign-assist-signers')).toHaveTextContent('exact name they will join with');

    const input = screen.getByLabelText('Signer name');
    fireEvent.change(input, { target: { value: '9lives' } });
    expect(screen.getByRole('alert')).toHaveTextContent('starting with a letter');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    fireEvent.change(input, { target: { value: 'guest7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onSigners).toHaveBeenCalledWith(['host01', 'guest7']);

    // showMoney: false hides the price; no price known says so without a number
    rerender(<ModernSignAssistSwitch checked onChange={jest.fn()} avatar onAvatarChange={jest.fn()} voice onVoiceChange={onVoice}
      signers={['guest7']} onSignersChange={onSigners} hostName="host01" options={{ showMoney: false }} />);
    expect(screen.getByTestId('sign-assist-voice-note')).not.toHaveTextContent('$');
    rerender(<ModernSignAssistSwitch checked onChange={jest.fn()} avatar onAvatarChange={jest.fn()} voice onVoiceChange={onVoice}
      signers={['guest7']} onSignersChange={onSigners} hostName="host01" />);
    expect(screen.getByTestId('sign-assist-voice-note')).toHaveTextContent('Costs extra per minute.');
  });

  test('voice on with nobody signing shows the refusal on the switch', () => {
    render(<ModernSignAssistSwitch checked onChange={jest.fn()} avatar onAvatarChange={jest.fn()} voice onVoiceChange={jest.fn()}
      signers={[]} onSignersChange={jest.fn()} hostName="host01" />);
    expect(screen.getByTestId('sign-assist-choice-problem')).toHaveTextContent('Speaking aloud needs at least one signer.');
  });
});

describe('updateSignAssistSignersOnMediaSFU', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  test('POSTs the signers and answers the status with the new rate', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true, status: 200, headers: { get: () => 'application/json' },
      text: async () => JSON.stringify({ signAssist: { ...joined().data.signAssist, signers: ['host01', 'guest7'], ratePerMinuteUsd: 0.4 } }),
      json: async () => ({ signAssist: { ...joined().data.signAssist, signers: ['host01', 'guest7'], ratePerMinuteUsd: 0.4 } }),
      clone() { return this; },
    });
    global.fetch = fetchMock as any;
    const r = await updateSignAssistSignersOnMediaSFU({ ...base, signers: ['host01', 'guest7'] });
    expect(fetchMock).toHaveBeenCalledWith('https://mediasfu.com/v1/rooms/smu12345678/sign-assist/signers', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ signers: ['host01', 'guest7'] }),
    }));
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer sampleusr:${'a'.repeat(64)}`);
    expect(r.success && r.data.ratePerMinuteUsd).toBe(0.4);
  });

  test('bad names are refused without a request; server refusals keep their code', async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as any;
    const bad = await updateSignAssistSignersOnMediaSFU({ ...base, signers: ['capsign'] });
    expect(bad.success).toBe(false);
    expect((bad.data as any).code).toBe('SIGN_ASSIST_INVALID');
    expect(fetchMock).not.toHaveBeenCalled();

    const body = { error: 'Invalid params, this assistant speaks what signers sign (voice): list at least one signer', code: 'SIGN_ASSIST_INVALID' };
    fetchMock.mockResolvedValue({ ok: false, status: 400, headers: { get: () => 'application/json' },
      text: async () => JSON.stringify(body), json: async () => body, clone() { return this; } });
    const refused = await updateSignAssistSignersOnMediaSFU({ ...base, signers: [] });
    expect(refused.success).toBe(false);
    expect((refused.data as any).code).toBe('SIGN_ASSIST_INVALID');
    expect((refused.data as any).status).toBe(400);
  });
});

describe('room panel: voice and who signs', () => {
  test('shows voice on and the rate with voice', async () => {
    render(<ModernSignAssistPanel {...base} getSignAssistStatus={jest.fn().mockResolvedValue(joined())} options={{ showSignAssistPricing: true }} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    const panel = screen.getByTestId('sign-assist-panel');
    expect(panel.querySelector('[data-row=voice]')).toHaveTextContent('Speaks signing aloud (beta)on');
    expect(panel.querySelector('[data-row=rate]')).toHaveTextContent('Price (with voice)$0.25 per started minute');
  });

  test('the picker changes signers to someone here and a guest not here yet, then shows the new price', async () => {
    const update = jest.fn().mockResolvedValue(joined({ signers: ['host01', 'guest7', 'late9'], ratePerMinuteUsd: 0.52 }));
    render(<ModernSignAssistPanel {...base} getSignAssistStatus={jest.fn().mockResolvedValue(joined())}
      updateSignAssistSigners={update} hostName="host01" getParticipants={() => ['host01', 'guest7', 'capsign']}
      options={{ showSignAssistPricing: true }} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    fireEvent.click(screen.getByRole('button', { name: 'Change who signs' }));
    const picker = screen.getByTestId('sign-assist-signers-picker');
    expect(within(picker).queryByLabelText('capsign')).toBeNull();
    fireEvent.click(within(picker).getByLabelText('guest7'));
    fireEvent.change(within(picker).getByLabelText('Signer name'), { target: { value: 'late9' } });
    fireEvent.click(within(picker).getByRole('button', { name: 'Add' }));
    await act(async () => { fireEvent.click(within(picker).getByRole('button', { name: 'Save' })); });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ roomName: 'smu12345678', signers: ['host01', 'guest7', 'late9'] }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved. Price from the next minute: $0.52 per started minute.');
    expect(screen.getByTestId('sign-assist-panel').querySelector('[data-row=readingSignsOf]')).toHaveTextContent('host01, guest7, late9');
  });

  test('with voice on, an empty list cannot be saved; a server refusal shows its message and code', async () => {
    const update = jest.fn().mockResolvedValue({ success: false, data: { error: 'Not enough sign credit for this change', code: 'SIGN_CREDITS_REQUIRED', status: 402 } });
    render(<ModernSignAssistPanel {...base} getSignAssistStatus={jest.fn().mockResolvedValue(joined())} updateSignAssistSigners={update} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    fireEvent.click(screen.getByRole('button', { name: 'Change who signs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove host01' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Speaking aloud needs at least one signer.');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Signer name'), { target: { value: 'guest7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('Not enough sign credit for this change (SIGN_CREDITS_REQUIRED)');
  });

  test('the picker hides with hiddenFields and is replaceable', async () => {
    const getStatus = jest.fn().mockResolvedValue(joined());
    const { unmount } = render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} options={{ hiddenFields: ['signersPicker', 'voice'] }} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    expect(screen.queryByTestId('sign-assist-signers-picker')).toBeNull();
    expect(screen.getByTestId('sign-assist-panel').querySelector('[data-row=voice]')).toBeNull();
    unmount();
    render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus}
      overrides={{ signAssistSignersPicker: { render: ({ assist }) => <div data-testid="mine">{assist.status?.signers.join('+')}</div> } }} />);
    await waitFor(() => expect(screen.getByTestId('mine')).toHaveTextContent('host01'));
  });
});

describe('signing avatar dock', () => {
  const stream = {} as MediaStream;
  const realPlay = HTMLMediaElement.prototype.play;
  beforeAll(() => { HTMLMediaElement.prototype.play = jest.fn().mockResolvedValue(undefined); });
  afterAll(() => { HTMLMediaElement.prototype.play = realPlay; });
  beforeEach(() => { localStorage.clear(); resetSignAvatarDock(); });
  afterEach(() => { delete (window as any).documentPictureInPicture; });

  test('the avatar floats by default; it moves and resizes from the keyboard and the choice is remembered', () => {
    expect(isSignAvatarParticipant('CapSign')).toBe(true);
    render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} captions={[{ at: 1, speakerName: 'host01', text: 'Hello.' }]} /></>);
    const frame = screen.getByTestId('sign-avatar-frame');
    expect(frame.parentElement).toBe(document.body);
    expect(screen.getByTestId('sign-avatar-tile-placeholder')).toHaveTextContent('The signing avatar is floating.');
    expect(screen.getByTestId('sign-avatar-captions')).toHaveTextContent('Hello.');
    expect(frame).toHaveAttribute('data-corner', 'br');

    const handle = within(frame).getByRole('group');
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(screen.getByTestId('sign-avatar-frame')).toHaveAttribute('data-corner', 'tl');
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true });
    expect(getSignAvatarDockState().width).toBe(340);
    fireEvent.click(within(frame).getByRole('button', { name: 'Hide captions' }));
    expect(screen.queryByTestId('sign-avatar-captions')).toBeNull();

    const saved = JSON.parse(localStorage.getItem(SIGN_AVATAR_DOCK_STORAGE_KEY) || '{}');
    expect(saved).toEqual({ corner: 'tl', width: 340, captions: false, chosen: true });

    fireEvent.click(within(screen.getByTestId('sign-avatar-tile-placeholder')).getByRole('button', { name: 'Dock signing avatar' }));
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undock signing avatar' })).toBeInTheDocument();
    // docked by hand: the corner button brings it back
    fireEvent.click(screen.getByRole('button', { name: 'Show signing avatar' }));
    expect(screen.getByTestId('sign-avatar-frame')).toBeInTheDocument();
  });

  test('a drag lets go at the nearest corner', () => {
    expect(nearestCorner(100, 100, 1200, 800)).toBe('tl');
    expect(nearestCorner(1100, 700, 1200, 800)).toBe('br');
    expect(nearestCorner(900, 200, 1200, 800)).toBe('tr');
  });

  test("avatarDock: 'grid' keeps it docked (no restore button); allowUndock: false removes the controls", () => {
    const { rerender } = render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} options={{ avatarDock: 'grid' }} roomName="r1" /></>);
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    expect(screen.queryByTestId('sign-avatar-restore')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undock signing avatar' }));
    expect(screen.getByTestId('sign-avatar-frame')).toBeInTheDocument();
    rerender(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} options={{ allowUndock: false }} /></>);
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    expect(screen.queryByTestId('sign-avatar-tile-controls')).toBeNull();
    expect(screen.queryByTestId('sign-avatar-tile-placeholder')).toBeNull();
  });

  test('pop out opens a Document Picture-in-Picture window with the avatar in it', async () => {
    const pipDoc = document.implementation.createHTMLDocument('pip');
    const pipWin: any = { document: pipDoc, addEventListener: jest.fn(), close: jest.fn() };
    (window as any).documentPictureInPicture = { requestWindow: jest.fn().mockResolvedValue(pipWin) };
    render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} /></>);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pop out signing avatar' })); });
    expect((window as any).documentPictureInPicture.requestWindow).toHaveBeenCalled();
    expect(getSignAvatarDockState().mode).toBe('pip');
    expect(pipDoc.body.querySelector('[data-testid=sign-avatar-frame]')).not.toBeNull();
    expect(screen.getByTestId('sign-avatar-tile-placeholder')).toHaveTextContent('in its own window');
    act(() => { (pipDoc.body.querySelector('[aria-label="Bring signing avatar back"]') as HTMLElement).click(); });
    expect(pipWin.close).toHaveBeenCalled();
    expect(getSignAvatarDockState().mode).toBe('floating');
  });

  test('without Document Picture-in-Picture, the avatar video goes picture-in-picture', async () => {
    const pip = jest.fn().mockResolvedValue({});
    const proto = HTMLVideoElement.prototype as any;
    const had = proto.requestPictureInPicture;
    proto.requestPictureInPicture = pip;
    try {
      render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={{} as MediaStream} /></>);
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pop out signing avatar' })); });
      expect(pip).toHaveBeenCalledTimes(1);
      expect(getSignAvatarDockState().mode).toBe('pip');
    } finally { proto.requestPictureInPicture = had; }
  });

  test('the floating frame is replaceable', () => {
    render(<ModernSignAvatarDock stream={stream} options={{ avatarDock: 'floating' }}
      frameOverride={{ render: ({ dock }) => <button type="button" onClick={dock.dock}>my avatar box</button> }} />);
    fireEvent.click(screen.getByRole('button', { name: 'my avatar box' }));
    expect(getSignAvatarDockState().mode).toBe('grid');
  });
});

describe('signing avatar: floating by default, hidden per room, clear of the room', () => {
  const stream = {} as MediaStream;
  const realPlay = HTMLMediaElement.prototype.play;
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  beforeAll(() => { HTMLMediaElement.prototype.play = jest.fn().mockResolvedValue(undefined); });
  afterAll(() => { HTMLMediaElement.prototype.play = realPlay; });
  beforeEach(() => { localStorage.clear(); resetSignAvatarDock(); });
  afterEach(() => {
    (window as any).innerWidth = realW; (window as any).innerHeight = realH;
    document.querySelectorAll('[data-test-obstacle]').forEach((el) => el.remove());
  });

  test('nothing floats until the assistant is in the room; then it floats bottom right, waiting for its video', () => {
    const { rerender } = render(<ModernSignAvatarDock stream={null} present={false} roomName="r1" />);
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    rerender(<ModernSignAvatarDock stream={null} present roomName="r1" />);
    const frame = screen.getByTestId('sign-avatar-frame');
    expect(frame).toHaveAttribute('data-corner', 'br');
    expect(frame).toHaveTextContent('Waiting for the signing avatar');
  });

  test('without a room dock the avatar is a plain grid tile; the cover shows only while the frame does', () => {
    const { rerender } = render(<SignAvatarTileControls />);
    expect(screen.queryByTestId('sign-avatar-tile-placeholder')).toBeNull();
    expect(screen.queryByTestId('sign-avatar-tile-controls')).toBeNull();
    // a dock, but the avatar sends no video yet: nothing floats, and the tile is not covered
    rerender(<><SignAvatarTileControls /><ModernSignAvatarDock stream={null} present={false} roomName="t1" /></>);
    expect(screen.queryByTestId('sign-avatar-tile-placeholder')).toBeNull();
    rerender(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} roomName="t1" /></>);
    expect(screen.getByTestId('sign-avatar-tile-placeholder')).toBeInTheDocument();
  });

  test('hiding it is remembered for that room only; the corner button and the grid tile bring it back', () => {
    const { rerender, unmount } = render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} roomName="roomA" /></>);
    fireEvent.click(within(screen.getByTestId('sign-avatar-frame')).getByRole('button', { name: 'Hide signing avatar' }));
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    expect(getSignAvatarDockState()).toMatchObject({ mode: 'grid', dismissed: true });
    expect(isSignAvatarDismissedIn('roomA')).toBe(true);
    expect(JSON.parse(localStorage.getItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY) || '{}')).toHaveProperty('roomA');
    expect(screen.getByTestId('sign-avatar-restore')).toHaveAccessibleName('Show signing avatar');

    // another room: floating again
    rerender(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} roomName="roomB" /></>);
    expect(screen.getByTestId('sign-avatar-frame')).toBeInTheDocument();
    // back in room A (a new visit): still hidden
    unmount();
    resetStoreOnly();
    render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} roomName="roomA" /></>);
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undock signing avatar' }));
    expect(screen.getByTestId('sign-avatar-frame')).toBeInTheDocument();
    expect(isSignAvatarDismissedIn('roomA')).toBe(false);
  });

  test('the same room configured again keeps where the avatar is', () => {
    const opts = { avatarCaptions: true };
    const { rerender } = render(<ModernSignAvatarDock stream={stream} roomName="r9" options={opts} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hide signing avatar' }));
    rerender(<ModernSignAvatarDock stream={stream} roomName="r9" options={{ ...opts }} />);
    expect(screen.queryByTestId('sign-avatar-frame')).toBeNull();
    fireEvent.click(screen.getByTestId('sign-avatar-restore'));
    rerender(<ModernSignAvatarDock stream={stream} roomName="r9" options={{ ...opts }} />);
    expect(screen.getByTestId('sign-avatar-frame')).toBeInTheDocument();
  });

  test('avatarRestoreButton: false leaves only the grid tile to bring it back', () => {
    render(<><SignAvatarTileControls /><ModernSignAvatarDock stream={stream} roomName="r2" options={{ avatarRestoreButton: false }} /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Hide signing avatar' }));
    expect(screen.queryByTestId('sign-avatar-restore')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undock signing avatar' })).toBeInTheDocument();
  });

  test('placement: above the control bar, beside a side panel, another corner when needed', () => {
    const viewport = { width: 1200, height: 800 };
    expect(placeSignAvatar({ corner: 'br', width: 300, height: 260, viewport })).toEqual({ left: 884, top: 524, corner: 'br', clear: true });
    // a 60px control bar across the bottom: it sits 8px above it
    const bar = { left: 0, top: 740, right: 1200, bottom: 800 };
    expect(placeSignAvatar({ corner: 'br', width: 300, height: 260, viewport, avoid: [bar] })).toMatchObject({ top: 740 - 8 - 260, corner: 'br', clear: true });
    // a full-height side panel on the right: it moves left of it
    const panel = { left: 800, top: 0, right: 1200, bottom: 800 };
    const p = placeSignAvatar({ corner: 'br', width: 300, height: 260, viewport, avoid: [bar, panel] });
    expect(p).toMatchObject({ left: 800 - 8 - 300, top: 472, clear: true });
    // something tall across the bottom: it climbs above it while it still fits on screen
    const strip = { left: 0, top: 300, right: 1200, bottom: 800 };
    expect(placeSignAvatar({ corner: 'br', width: 300, height: 260, viewport, avoid: [strip] })).toMatchObject({ corner: 'br', top: 32, clear: true });
    // a panel down the whole right side and the personal tile beside it: the bottom left corner instead
    const tile = { left: 500, top: 450, right: 800, bottom: 800 };
    const narrow = { width: 1000, height: 800 };
    const rightPanel = { left: 700, top: 0, right: 1000, bottom: 800 };
    expect(placeSignAvatar({ corner: 'br', width: 300, height: 260, viewport: narrow, avoid: [rightPanel, tile] }))
      .toMatchObject({ corner: 'br', left: 192, clear: true });
    const wide = { left: 150, top: 450, right: 800, bottom: 800 };
    expect(placeSignAvatar({ corner: 'br', width: 300, height: 260, viewport: narrow, avoid: [rightPanel, wide] }))
      .toMatchObject({ corner: 'br', top: 450 - 8 - 260, clear: true });
    // a phone with an 85% panel open: nowhere is clear
    const phone = { width: 375, height: 812 };
    const sheet = { left: 56, top: 0, right: 375, bottom: 812 };
    expect(placeSignAvatar({ corner: 'br', width: 173, height: 190, viewport: phone, avoid: [sheet] }).clear).toBe(false);
  });

  test('on a phone the frame is about half the screen wide and drops the corner and size buttons', () => {
    expect(signAvatarWidthFor(300, 375)).toBe(173);
    expect(signAvatarWidthFor(300, 1400)).toBe(300);
    expect(signAvatarWidthFor(560, 320)).toBe(160);
    (window as any).innerWidth = 375; (window as any).innerHeight = 812;
    render(<ModernSignAvatarDock stream={stream} roomName="m1" />);
    const frame = screen.getByTestId('sign-avatar-frame');
    expect(frame.style.width).toBe('173px');
    expect(within(frame).queryByRole('button', { name: 'Move to next corner' })).toBeNull();
    expect(within(frame).getByRole('button', { name: 'Hide signing avatar' })).toBeInTheDocument();
    expect(within(frame).getByRole('button', { name: 'Hide captions' })).toBeInTheDocument();
    // no title text on a phone (the region keeps its name), and bigger buttons
    expect(within(frame).queryByText('Signing avatar')).toBeNull();
    expect(frame).toHaveAccessibleName('Signing avatar');
    expect(within(frame).getByRole('button', { name: 'Hide signing avatar' }).style.height).toBe('36px');
  });

  test('the room screen keeps it clear of the control bar and anything marked data-sign-avatar-avoid', () => {
    (window as any).innerWidth = 1200; (window as any).innerHeight = 800;
    const mark = (cls: string | null, rect: { left: number; top: number; width: number; height: number }) => {
      const el = document.createElement('div');
      if (cls) el.className = cls; else el.setAttribute('data-sign-avatar-avoid', '');
      el.setAttribute('data-test-obstacle', '');
      el.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) } as DOMRect);
      document.body.appendChild(el);
    };
    mark('mediasfu-sub-aspect mediasfu-sub-aspect--visible', { left: 0, top: 760, width: 1200, height: 40 });
    mark(null, { left: 0, top: 600, width: 1200, height: 80 }); // a captions strip
    expect(readSignAvatarObstacles()).toHaveLength(2);
    render(<ModernSignAvatarDock stream={stream} roomName="c1" />);
    const frame = screen.getByTestId('sign-avatar-frame');
    const top = parseFloat(frame.style.top);
    expect(frame.style.bottom).toBe('');
    // the estimated frame (300 wide, 285 high) ends 8px above the captions strip
    expect(top + 285).toBe(600 - 8);
  });
});

/** A new page visit: the in-memory store starts over, the device's saved choices stay. */
function resetStoreOnly() {
  const dock = localStorage.getItem(SIGN_AVATAR_DOCK_STORAGE_KEY);
  const dismissed = localStorage.getItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY);
  resetSignAvatarDock();
  if (dock) localStorage.setItem(SIGN_AVATAR_DOCK_STORAGE_KEY, dock);
  if (dismissed) localStorage.setItem(SIGN_AVATAR_DISMISSED_STORAGE_KEY, dismissed);
}
