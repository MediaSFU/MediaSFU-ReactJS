/**
 * Sign languages (Dec 9 2026): MediaSFU says which sign languages a create can ask for (GET /v1/sign-assist/languages)
 * and, per assistant, whether it reads anyone's signing (`readsSigning`). The screens follow what the server says: an
 * avatar-only language (BSL) gets no "Who signs", voice or captions from signing.
 */
import React from 'react';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useSignAssistLanguages } from './useSignAssist';
import { ModernSignAssistPanel } from './ModernSignAssistPanel';
import { ModernSignAssistSwitch } from './ModernSignAssistSwitch';
import { pickSignLanguage, signAssistReadsSigning, signAssistRequest } from './signAssistUi';
import { getSignAssistLanguagesOnMediaSFU, resolveSignAssistLanguagesApi } from '../../methods/utils/signAssistOnMediaSFU';
import type { SignAssistLanguage } from '../../@types/types';

const ASL: SignAssistLanguage = { code: 'ase', label: 'American Sign Language (ASL)', short: 'ASL', readsSigning: true, default: true };
const BSL: SignAssistLanguage = { code: 'bfi', label: 'British Sign Language (BSL)', short: 'BSL', readsSigning: false };

const status = (over: Record<string, unknown> = {}) => ({
  success: true as const,
  data: {
    signAssist: {
      state: 'joined', room: 'smu12345678', minutes: 3, chargedUsd: 0.66, ratePerMinuteUsd: 0.22, maxMinutes: 15,
      avatar: true, signers: [], voice: false, stopReason: null, startedAt: null, endedAt: null, ...over,
    },
  } as any,
});
const panelProps = { roomName: 'smu12345678', apiUserName: 'sampleusr', apiKey: 'a'.repeat(64), refreshSeconds: 0 };

describe('the room panel follows readsSigning from MediaSFU', () => {
  test('a BSL assistant: no "Who signs", no "Reads signing of", no voice row, no captions from signing; its language shown', async () => {
    const read = jest.fn(async () => status({ signLanguage: 'bfi', signLanguageLabel: BSL.label, readsSigning: false }));
    render(<ModernSignAssistPanel {...panelProps} getSignAssistStatus={read} />);
    await waitFor(() => expect(screen.getByTestId('sign-assist-state')).toHaveAttribute('data-state', 'joined'));
    expect(screen.getByText('British Sign Language (BSL)')).toBeInTheDocument();
    expect(screen.queryByTestId('sign-assist-signers-picker')).toBeNull();
    expect(screen.queryByText('Reads signing of (beta)')).toBeNull();
    expect(screen.queryByText('Speaks signing aloud (beta)')).toBeNull();
    expect(screen.queryByText('Captions from signing (beta)')).toBeNull();
  });

  test('an ASL assistant, and an older server that says nothing, keep every part', async () => {
    for (const over of [{ signLanguage: 'ase', signLanguageLabel: ASL.label, readsSigning: true }, {}]) {
      const read = jest.fn(async () => status({ signers: ['host01'], ...over }));
      const { unmount } = render(<ModernSignAssistPanel {...panelProps} getSignAssistStatus={read} />);
      await waitFor(() => expect(screen.getByTestId('sign-assist-signers-picker')).toBeInTheDocument());
      expect(screen.getByText('Reads signing of (beta)')).toBeInTheDocument();
      expect(screen.getByText('Captions from signing (beta)')).toBeInTheDocument();
      unmount();
    }
  });

  test('readsSigning: the status first, then the create answer; unknown is true', () => {
    expect(signAssistReadsSigning({ readsSigning: false }, { readsSigning: true })).toBe(false);
    expect(signAssistReadsSigning(null, { readsSigning: false })).toBe(false);
    expect(signAssistReadsSigning({}, undefined)).toBe(true);
  });
});

describe('the create switch offers what MediaSFU lists', () => {
  const base = { checked: true, onChange: () => {}, avatar: true, onAvatarChange: () => {}, voice: false, onVoiceChange: () => {},
    signers: null, onSignersChange: () => {}, hostName: 'host01' };

  test('one language (or none read yet): no choice, the switch as before', () => {
    const { rerender } = render(<ModernSignAssistSwitch {...base} signLanguages={[ASL]} onSignLanguageChange={() => {}} />);
    expect(screen.queryByTestId('sign-assist-languages')).toBeNull();
    rerender(<ModernSignAssistSwitch {...base} signLanguages={[]} onSignLanguageChange={() => {}} />);
    expect(screen.queryByTestId('sign-assist-languages')).toBeNull();
    expect(screen.getByText('Who signs')).toBeInTheDocument();
  });

  test('ASL and BSL listed: a choice, ASL picked; picking BSL hides avatar, voice and "Who signs" and says why', () => {
    const pick = jest.fn();
    const { rerender } = render(<ModernSignAssistSwitch {...base} signLanguages={[ASL, BSL]} onSignLanguageChange={pick} />);
    expect(screen.getByRole('radio', { name: ASL.label })).toBeChecked();
    expect(screen.getByText('Who signs')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: BSL.label }));
    expect(pick).toHaveBeenCalledWith('bfi');

    rerender(<ModernSignAssistSwitch {...base} signLanguages={[ASL, BSL]} signLanguage="bfi" onSignLanguageChange={pick} />);
    expect(screen.getByRole('radio', { name: BSL.label })).toBeChecked();
    expect(screen.queryByText('Who signs')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Speak signing aloud/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Signing avatar/ })).toBeNull();
    expect(screen.getByTestId('sign-assist-language-note')).toHaveTextContent('British Sign Language (BSL)');
    expect(screen.queryByTestId('sign-assist-choice-problem')).toBeNull();
  });

  test('the create request: BSL is avatar only; the default language sends nothing new', () => {
    expect(signAssistRequest(false, { voice: true, signers: ['host01'], signLanguage: BSL }))
      .toEqual({ avatar: true, signers: [], signLanguage: 'bfi' });
    expect(signAssistRequest(true, { signers: ['host01'], signLanguage: ASL })).toEqual({ avatar: true, signers: ['host01'] });
    expect(signAssistRequest(true, { signers: ['host01'] })).toEqual({ avatar: true, signers: ['host01'] });
    expect(pickSignLanguage([ASL, BSL], 'bfi')).toBe(BSL);
    expect(pickSignLanguage([ASL, BSL], 'xyz')).toBe(ASL);
    expect(pickSignLanguage([], 'bfi')).toBeNull();
  });
});

describe('getSignAssistLanguagesOnMediaSFU', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  test('the URL: MediaSFU by default, a rooms endpoint becomes its sign-assist route, Community Edition has none', () => {
    expect(resolveSignAssistLanguagesApi(undefined)).toBe('https://mediasfu.com/v1/sign-assist/languages');
    expect(resolveSignAssistLanguagesApi('https://mediasfu.com/v1/rooms/')).toBe('https://mediasfu.com/v1/sign-assist/languages');
    expect(resolveSignAssistLanguagesApi('https://localhost:3000')).toBeNull();
  });

  test('reads the list with the API key; an older MediaSFU (404) is a failure, so no choice is offered', async () => {
    const fetchMock = jest.fn(async () => new Response(JSON.stringify({ signLanguages: [ASL, BSL, { bad: true }] }), { status: 200 }));
    global.fetch = fetchMock as any;
    const ok = await getSignAssistLanguagesOnMediaSFU({ apiUserName: 'sampleusr', apiKey: 'a'.repeat(64) });
    expect(ok).toEqual({ success: true, data: [ASL, BSL] });
    const [url, init] = (fetchMock.mock.calls[0] as unknown) as [string, RequestInit];
    expect(url).toBe('https://mediasfu.com/v1/sign-assist/languages');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer sampleusr:${'a'.repeat(64)}`);

    global.fetch = jest.fn(async () => new Response(JSON.stringify({ error: 'Not found' }), { status: 404 })) as any;
    expect((await getSignAssistLanguagesOnMediaSFU({ apiUserName: 'sampleusr', apiKey: 'a'.repeat(64) })).success).toBe(false);
    expect((await getSignAssistLanguagesOnMediaSFU({ apiUserName: 'x', apiKey: 'short' })).success).toBe(false);
  });
});

describe('useSignAssistLanguages', () => {
  test('reads once, also with an inline loader (a new function every render), and not while off', async () => {
    const calls: number[] = [];
    const { result, rerender } = renderHook(({ enabled }: { enabled: boolean }) => useSignAssistLanguages({
      enabled, apiUserName: 'sampleusr', apiKey: 'a'.repeat(64),
      getSignAssistLanguages: async () => { calls.push(1); return { success: true as const, data: [ASL, BSL] }; },
    }), { initialProps: { enabled: false } });
    expect(calls).toHaveLength(0);
    rerender({ enabled: true });
    await waitFor(() => expect(result.current).toEqual([ASL, BSL]));
    rerender({ enabled: true });
    rerender({ enabled: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(1);
  });
});
