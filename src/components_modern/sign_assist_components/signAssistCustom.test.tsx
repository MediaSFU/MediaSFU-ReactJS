import React from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { EventEmitter } from 'events';
import { renderWithOverride } from '../../components/mediasfuComponents/overrideHelpers';
import { ModernSignAssistNotice } from './ModernSignAssistNotice';
import { ModernSignAssistPanel, type SignAssistPanelViewProps } from './ModernSignAssistPanel';
import { ModernSignAssistSwitch } from './ModernSignAssistSwitch';
import { resolveSignAssistUi } from './signAssistOptions';
import { useSignAssist, useSignAssistCaptions } from './useSignAssist';

const joined = (over: Record<string, unknown> = {}) => ({
  success: true as const,
  data: {
    signAssist: {
      state: 'joined', room: 'smu12345678', minutes: 3, chargedUsd: 0.66, ratePerMinuteUsd: 0.22, maxMinutes: 15,
      avatar: true, signers: ['host01'], voice: false, stopReason: null, startedAt: null, endedAt: null, ...over,
    },
  } as any,
});
const base = { roomName: 'smu12345678', apiUserName: 'sampleusr', apiKey: 'a'.repeat(64), refreshSeconds: 0 };

test('showMoney: false hides the price, the charge, the credit cover and the billing notes', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} options={{ showMoney: false }} />);
  await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
  const panel = screen.getByTestId('sign-assist-panel');
  expect(panel).toHaveTextContent('Minutes so far');
  expect(panel).not.toHaveTextContent('$');
  expect(panel.querySelector('[data-row=charged]')).toBeNull();
  expect(panel.querySelector('[data-row=rate]')).toBeNull();
  expect(panel.querySelector('[data-row=creditCovers]')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Stop assistant' }));
  expect(panel).toHaveTextContent('It cannot come back to this room.');
  expect(panel).not.toHaveTextContent('Billing');

  render(<ModernSignAssistSwitch checked={false} onChange={jest.fn()} avatar onAvatarChange={jest.fn()} options={{ showMoney: false }} />);
  expect(screen.getByTestId('sign-assist-switch')).not.toHaveTextContent('sign credit');
});

test('hiddenFields hides single fields', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} options={{ showSignAssistPricing: true, hiddenFields: ['minutes', 'assistant', 'readingSignsOf'] }} />);
  await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
  const panel = screen.getByTestId('sign-assist-panel');
  expect(panel.querySelector('[data-row=minutes]')).toBeNull();
  expect(panel.querySelector('[data-row=readingSignsOf]')).toBeNull();
  expect(panel).not.toHaveTextContent('as capsign');
  expect(panel.querySelector('[data-row=charged]')).not.toBeNull();
});

test('formatMoney shows your own price, labels change the words, extraRows add your rows', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  const formatMoney = jest.fn((usd: number, kind: string) => `€${(usd * 2).toFixed(2)}${kind === 'rate' ? '/min' : ''}`);
  render(
    <ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} options={{
      showSignAssistPricing: true,
      formatMoney,
      labels: { charged: 'Billed to client', pricePerMinute: (p) => p, stop: 'End interpreter' },
      extraRows: (assist) => [{ key: 'plan', label: 'Plan', value: assist.state === 'joined' ? 'Pro interpreter' : '-' }],
    }} />,
  );
  await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
  expect(formatMoney).toHaveBeenCalledWith(0.66, 'charged');
  expect(formatMoney).toHaveBeenCalledWith(0.22, 'rate');
  const panel = screen.getByTestId('sign-assist-panel');
  expect(panel.querySelector('[data-row=charged]')).toHaveTextContent('Billed to client€1.32');
  expect(panel.querySelector('[data-row=rate]')).toHaveTextContent('€0.44/min');
  expect(panel.querySelector('[data-row=plan]')).toHaveTextContent('PlanPro interpreter');
  expect(screen.getByRole('button', { name: 'End interpreter' })).toBeInTheDocument();
});

test('theme, classes and styles reach the parts', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} options={{
    theme: { success: 'rgb(1, 2, 3)' },
    classNames: { panel: 'my-panel', stopButton: 'my-stop' },
    styles: { card: { borderRadius: 2 } },
  }} />);
  await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveStyle({ background: 'rgb(1, 2, 3)' }));
  expect(screen.getByTestId('sign-assist-panel')).toHaveClass('my-panel');
  expect(screen.getByRole('button', { name: 'Stop assistant' })).toHaveClass('my-stop');
});

test('a replaced panel gets the live state and the actions; render null hides it', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  const stop = jest.fn().mockResolvedValue(joined({ state: 'ended', stopReason: 'stopped_by_api' }));
  const Mine = ({ assist }: SignAssistPanelViewProps) => (
    <div data-testid="mine">
      <span>{assist.state}</span>
      <button type="button" onClick={() => { void assist.stop(); }}>my stop</button>
    </div>
  );
  const { unmount } = render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} stopSignAssist={stop}
    overrides={{ signAssistPanel: { component: Mine } }} />);
  await waitFor(() => expect(screen.getByTestId('mine')).toHaveTextContent('joined'));
  expect(screen.queryByTestId('sign-assist-panel')).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'my stop' })); });
  expect(stop).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('mine')).toHaveTextContent('ended');
  unmount();

  const { container } = render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus}
    overrides={{ signAssistPanel: { render: () => null } }} />);
  await waitFor(() => expect(getStatus).toHaveBeenCalledTimes(2));
  expect(container).toBeEmptyDOMElement();
});

test('the pill and the captions can be replaced inside the SDK panel', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  render(<ModernSignAssistPanel {...base} getSignAssistStatus={getStatus} captions={[{ at: 1, speakerName: 'host01', text: 'Hello.' }]}
    overrides={{
      signAssistStatusPill: { render: ({ assist }) => <b data-testid="pill">{assist.state === 'joined' ? 'LIVE' : '…'}</b> },
      signAssistCaptions: { render: () => null },
    }} />);
  await waitFor(() => expect(screen.getByTestId('pill')).toHaveTextContent('LIVE'));
  expect(screen.queryByTestId('sign-assist-captions')).toBeNull();
  expect(screen.getByTestId('sign-assist-panel')).toBeInTheDocument();
});

test('the switch and the refusal can be replaced through the override system, with their state and actions', () => {
  const onChange = jest.fn();
  render(<>{renderWithOverride(
    { render: (p) => <button type="button" onClick={() => p.onChange(!p.checked)}>Interpreter {p.checked ? 'on' : 'off'}</button> },
    ModernSignAssistSwitch, { checked: false, onChange, avatar: true, onAvatarChange: jest.fn() },
  )}</>);
  fireEvent.click(screen.getByRole('button', { name: 'Interpreter off' }));
  expect(onChange).toHaveBeenCalledWith(true);

  render(<ModernSignAssistNotice code="SIGN_CREDITS_REQUIRED" options={{ labels: {
    buyCredit: 'Top up', refusals: { SIGN_CREDITS_REQUIRED: { title: 'Interpreter minutes used up' } } } }} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Interpreter minutes used up');
  expect(screen.getByRole('link', { name: 'Top up' })).toBeInTheDocument();
});

test('useSignAssist: headless state and actions', async () => {
  const getStatus = jest.fn().mockResolvedValue(joined());
  const stop = jest.fn().mockResolvedValue(joined({ state: 'ended', stopReason: 'stopped_by_api' }));
  const { result } = renderHook(() => useSignAssist({ ...base, getSignAssistStatus: getStatus, stopSignAssist: stop }));
  await waitFor(() => expect(result.current.state).toBe('joined'));
  expect(result.current.status?.chargedUsd).toBe(0.66);
  expect(result.current.member).toBe('capsign');
  await act(async () => { await result.current.stop(); });
  expect(result.current.state).toBe('ended');
  expect(result.current.status?.stopReason).toBe('stopped_by_api');

  const none = jest.fn().mockResolvedValue({ success: false, data: { error: 'none', code: 'SIGN_ASSIST_NOT_FOUND', status: 404 } });
  const { result: r2 } = renderHook(() => useSignAssist({ ...base, initial: null, getSignAssistStatus: none }));
  await waitFor(() => expect(r2.current.state).toBe('refused'));
  expect(r2.current.status).toBeNull();
});

test('useSignAssistCaptions: the assistant captions from the room socket', () => {
  const socket = new EventEmitter() as any;
  const { result, unmount } = renderHook(() => useSignAssistCaptions(socket));
  act(() => {
    socket.emit('translation:transcript', { speakerName: 'host01', translatedText: '[ASL] Thank you.' });
    socket.emit('translation:transcript', { speakerName: 'host01', translatedText: '[ASL] (no sign)' });
    socket.emit('translation:transcript', { speakerName: 'guest', translatedText: 'Bonjour' });
  });
  expect(result.current.map((c) => c.text)).toEqual(['Thank you.']);
  unmount();
  expect(socket.listenerCount('translation:transcript')).toBe(0);
});

test('display only: formatMoney never changes the amounts the panel reads', () => {
  const ui = resolveSignAssistUi({ formatMoney: (usd) => `${usd * 10} pts`, showSignAssistPricing: true }, true);
  expect(ui.money(0.22, 'rate')).toBe('2.2 pts');
  expect(ui.money(undefined, 'charged')).toBe('-');
  expect(resolveSignAssistUi({ showMoney: false }).shows('creditCovers')).toBe(false);
});
