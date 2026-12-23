import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ModernSignAssistNotice } from './ModernSignAssistNotice';
import { ModernSignAssistPanel } from './ModernSignAssistPanel';
import { ModernSignAssistSwitch } from './ModernSignAssistSwitch';
import {
  addSignCaption,
  forgetSignAssistRoom,
  isSignAssistCaption,
  readSignAssistRoom,
  rememberSignAssistRoom,
  signAssistRefusalCopy,
  signCaptionText,
} from './signAssistUi';

const status = (over: Record<string, unknown> = {}) => ({
  success: true as const,
  data: {
    signAssist: {
      state: 'joined', room: 'smu12345678', minutes: 3, chargedUsd: 0.66, ratePerMinuteUsd: 0.22, maxMinutes: 15,
      avatar: true, signers: ['host01'], voice: false, stopReason: null, startedAt: null, endedAt: null, ...over,
    },
  } as any,
});
const panelProps = { roomName: 'smu12345678', apiUserName: 'sampleusr', apiKey: 'a'.repeat(64), refreshSeconds: 0 };

describe('refusal wording', () => {
  test.each([
    ['SIGN_CREDITS_REQUIRED', true],
    ['SIGN_ASSIST_NOT_ENABLED', true],
    ['SIGN_ASSIST_UNAVAILABLE', false],
  ])('%s reads plainly; purchase link %s', (code, needsCredit) => {
    const copy = signAssistRefusalCopy(code)!;
    expect(copy.code).toBe(code);
    expect(copy.title.length).toBeGreaterThan(5);
    expect(copy.needsCredit).toBe(needsCredit);
  });

  test('unknown sign codes keep the server message; other codes are not sign assist', () => {
    expect(signAssistRefusalCopy('SIGN_SOMETHING_NEW', 'the server says why')?.message).toBe('the server says why');
    expect(signAssistRefusalCopy('ROOM_FULL')).toBeNull();
    expect(signAssistRefusalCopy(undefined)).toBeNull();
  });

  test('the notice shows the buy link for credit, hides it when the link is null, and offers to go on without', () => {
    const off = jest.fn();
    const { rerender } = render(<ModernSignAssistNotice code="SIGN_CREDITS_REQUIRED" onTurnOff={off} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Not enough sign credit');
    expect(screen.getByRole('link', { name: 'Buy sign credit' })).toHaveAttribute('href', 'https://mediasfu.com/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Create without the assistant' }));
    expect(off).toHaveBeenCalledTimes(1);

    rerender(<ModernSignAssistNotice code="SIGN_CREDITS_REQUIRED" purchaseUrl={null} />);
    expect(screen.queryByRole('link')).toBeNull();

    rerender(<ModernSignAssistNotice code="SIGN_ASSIST_NOT_ENABLED" purchaseUrl="https://example.test/buy" />);
    expect(screen.getByRole('link', { name: 'Open dashboard' })).toHaveAttribute('href', 'https://example.test/buy');

    rerender(<ModernSignAssistNotice code="SIGN_ASSIST_UNAVAILABLE" />);
    expect(screen.getByRole('alert')).toHaveTextContent('not available right now');
    expect(screen.queryByRole('link')).toBeNull();
  });
});

test('the switch turns on and shows the avatar choice', () => {
  const onChange = jest.fn(), onAvatar = jest.fn();
  const { rerender } = render(<ModernSignAssistSwitch checked={false} onChange={onChange} avatar onAvatarChange={onAvatar} />);
  expect(screen.queryByLabelText('Signing avatar (signs what is spoken)')).toBeNull();
  fireEvent.click(screen.getByRole('switch', { name: 'Sign language assistant' }));
  expect(onChange).toHaveBeenCalledWith(true);
  rerender(<ModernSignAssistSwitch checked onChange={onChange} avatar onAvatarChange={onAvatar} />);
  fireEvent.click(screen.getByLabelText('Signing avatar (signs what is spoken)'));
  expect(onAvatar).toHaveBeenCalledWith(false);
});

test('rooms remember what the create answered', () => {
  const listener = jest.fn();
  rememberSignAssistRoom('smu12345678', { state: 'joining', member: 'capsign', ratePerMinuteUsd: 0.22 });
  expect(readSignAssistRoom('smu12345678')?.state).toBe('joining');
  rememberSignAssistRoom('other', undefined);
  expect(readSignAssistRoom('other')).toBeNull();
  forgetSignAssistRoom('smu12345678');
  expect(readSignAssistRoom('smu12345678')).toBeNull();
  expect(listener).not.toHaveBeenCalled();
});

test('only the assistant captions from signing are collected', () => {
  expect(isSignAssistCaption({ translatedText: '[ASL] Thank you.' })).toBe(true);
  expect(isSignAssistCaption({ originalText: '[ASL] signing…' })).toBe(false);
  expect(isSignAssistCaption({ translatedText: '[ASL] (no sign)' })).toBe(false);
  // a word still being fingerspelled (SIGN_BRIDGE_SPELL_LINES) is a status line; the finished word is the caption
  expect(isSignAssistCaption({ translatedText: '[ASL] gabr…' })).toBe(false);
  expect(isSignAssistCaption({ translatedText: '[ASL] gabriela gar…' })).toBe(false);
  expect(isSignAssistCaption({ translatedText: '[ASL] gabriela' })).toBe(true);
  expect(isSignAssistCaption({ translatedText: 'Bonjour' })).toBe(false);
  expect(signCaptionText('[ASL] Where?')).toBe('Where?');
  let list: any[] = [];
  for (let i = 0; i < 45; i += 1) list = addSignCaption(list, { at: i, speakerName: 'host01', text: String(i) });
  expect(list).toHaveLength(40);
  expect(list[39].text).toBe('44');
});

describe('room panel', () => {
  test('shows the joined state, minutes and charge, and stops after a confirm', async () => {
    const getStatus = jest.fn().mockResolvedValue(status());
    const stop = jest.fn().mockResolvedValue(status({ state: 'ended', stopReason: 'stopped_by_api' }));
    render(
      <ModernSignAssistPanel {...panelProps} getSignAssistStatus={getStatus} stopSignAssist={stop} options={{ showSignAssistPricing: true }}
        captions={[{ at: 1, speakerName: 'host01', text: 'Thank you.' }]} />,
    );
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    expect(getStatus).toHaveBeenCalledWith(expect.objectContaining({ roomName: 'smu12345678', apiUserName: 'sampleusr' }));
    expect(screen.getByText('$0.66')).toBeInTheDocument();
    expect(screen.getByText('$0.22 per started minute')).toBeInTheDocument();
    expect(screen.getByTestId('sign-assist-captions')).toHaveTextContent('Thank you.');

    fireEvent.click(screen.getByRole('button', { name: 'Stop assistant' }));
    expect(stop).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Yes, stop it' })); });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'ended');
    expect(screen.getByText('stopped by api')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop assistant' })).toBeNull();
  });

  test('a room without the assistant says so, with the create refusal when there was one', async () => {
    const getStatus = jest.fn().mockResolvedValue({ success: false, data: { error: 'none', code: 'SIGN_ASSIST_NOT_FOUND', status: 404 } });
    render(<ModernSignAssistPanel {...panelProps} getSignAssistStatus={getStatus}
      initial={{ state: 'refused', reason: 'SIGN_ASSIST_UNAVAILABLE' }} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'refused'));
    expect(screen.getByTestId('sign-assist-panel')).toHaveTextContent('not available right now');
    expect(screen.queryByRole('button', { name: 'Stop assistant' })).toBeNull();
  });

  test('other read failures show the server message and code', async () => {
    const getStatus = jest.fn().mockResolvedValue({ success: false, data: { error: 'Unable to read sign assist, busy', code: 'RATE_LIMITED', status: 429 } });
    render(<ModernSignAssistPanel {...panelProps} getSignAssistStatus={getStatus} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('busy (RATE_LIMITED)'));
  });
});
