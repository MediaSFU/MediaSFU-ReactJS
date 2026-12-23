import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ModernSignAssistNotice } from './ModernSignAssistNotice';
import { ModernSignAssistPanel } from './ModernSignAssistPanel';
import { ModernSignAssistSwitch } from './ModernSignAssistSwitch';
import { resolveSignAssistUi } from './signAssistOptions';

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

describe('no prices unless the app turns them on (showSignAssistPricing)', () => {
  test('by default the resolver hides every amount and keeps the plain wording', () => {
    const ui = resolveSignAssistUi(undefined);
    expect(['rate', 'charged', 'voiceRate'].map((f) => ui.shows(f as any))).toEqual([false, false, false]);
    expect(['minutes', 'creditCovers', 'billingNote', 'voice', 'signersPicker'].every((f) => ui.shows(f as any))).toBe(true);
    const on = resolveSignAssistUi({ showSignAssistPricing: true });
    expect(['rate', 'charged', 'voiceRate'].every((f) => on.shows(f as any))).toBe(true);
    // showMoney: false still hides the billing wording too
    const none = resolveSignAssistUi({ showSignAssistPricing: true, showMoney: false });
    expect(['rate', 'charged', 'voiceRate', 'creditCovers', 'billingNote'].some((f) => none.shows(f as any))).toBe(false);
  });

  test('the room panel shows no amount by default: no rate, no charge; voice, minutes and Stop stay', async () => {
    render(<ModernSignAssistPanel {...base} getSignAssistStatus={jest.fn().mockResolvedValue(joined())} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    const panel = screen.getByTestId('sign-assist-panel');
    expect(panel).not.toHaveTextContent('$');
    expect(panel.querySelector('[data-row=rate]')).toBeNull();
    expect(panel.querySelector('[data-row=charged]')).toBeNull();
    expect(panel.querySelector('[data-row=minutes]')).toHaveTextContent('3');
    expect(panel.querySelector('[data-row=voice]')).toHaveTextContent('on');
    expect(screen.getByRole('button', { name: 'Stop assistant' })).toBeInTheDocument();
  });

  test('before the first read, the create answer\'s rate is not shown either', () => {
    render(<ModernSignAssistPanel {...base} getSignAssistStatus={() => new Promise(() => undefined)}
      initial={{ state: 'joining', member: 'capsign', ratePerMinuteUsd: 0.22 }} />);
    expect(screen.getByTestId('sign-assist-panel')).not.toHaveTextContent('$');
  });

  test('a signers change says "Saved." with no new price by default, and the price with pricing on', async () => {
    const update = jest.fn().mockResolvedValue(joined({ signers: ['host01', 'guest7'], ratePerMinuteUsd: 0.4 }));
    const { unmount } = render(<ModernSignAssistPanel {...base} getSignAssistStatus={jest.fn().mockResolvedValue(joined())} updateSignAssistSigners={update} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    fireEvent.click(screen.getByRole('button', { name: 'Change who signs' }));
    fireEvent.change(screen.getByLabelText('Signer name'), { target: { value: 'guest7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(screen.getByRole('status')).toHaveTextContent(/^Saved\.$/);
    expect(document.body).not.toHaveTextContent('$');
    unmount();

    render(<ModernSignAssistPanel {...base} getSignAssistStatus={jest.fn().mockResolvedValue(joined())} updateSignAssistSigners={update}
      options={{ showSignAssistPricing: true }} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    expect(screen.getByTestId('sign-assist-panel').querySelector('[data-row=rate]')).toHaveTextContent('$0.25');
    expect(screen.getByTestId('sign-assist-panel').querySelector('[data-row=charged]')).toHaveTextContent('$0.75');
    fireEvent.click(screen.getByRole('button', { name: 'Change who signs' }));
    fireEvent.change(screen.getByLabelText('Signer name'), { target: { value: 'guest7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
    expect(screen.getByRole('status')).toHaveTextContent('$0.40 per started minute');
  });

  test('the create switch: no voice surcharge by default, even with a price hint; the amount with pricing on', () => {
    const props = { checked: true, onChange: jest.fn(), avatar: true, onAvatarChange: jest.fn(), voice: true, onVoiceChange: jest.fn(),
      signers: ['host01'], onSignersChange: jest.fn(), hostName: 'host01' };
    const { rerender } = render(<ModernSignAssistSwitch {...props} options={{ priceHints: { voicePerMinuteUsd: 0.03 } }} />);
    const sw = screen.getByTestId('sign-assist-switch');
    expect(sw).not.toHaveTextContent('$');
    expect(screen.getByTestId('sign-assist-voice-note')).toHaveTextContent('Costs extra per minute.');
    expect(sw).toHaveTextContent('Paid from sign credit, per started minute.');
    expect(screen.getByLabelText('Speak signing aloud (beta)')).toBeChecked();
    rerender(<ModernSignAssistSwitch {...props} options={{ showSignAssistPricing: true, priceHints: { voicePerMinuteUsd: 0.03 } }} />);
    expect(screen.getByTestId('sign-assist-voice-note')).toHaveTextContent('Adds $0.03 a minute.');
  });

  test('refusals stay, with no amounts', () => {
    render(<ModernSignAssistNotice code="SIGN_CREDITS_REQUIRED" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Not enough sign credit');
    expect(screen.getByRole('alert')).not.toHaveTextContent('$');
  });
});
