import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TranslationSettingsModal } from './TranslationSettingsModal';

// The listening half of the translation settings: from one language for everyone to single speakers.
const open = async (over: Record<string, unknown> = {}, answer: Record<string, unknown> = { success: true }) => {
  const sent: string[] = [];
  const alerts: string[] = [];
  const set = { everyone: jest.fn(), single: jest.fn(), close: jest.fn() };
  const socket = { id: 'me', connected: true, on: () => undefined, off: () => undefined, emit: (event: string, data: any, ack?: (a: unknown) => void) => {
    if (/Listen|subscribe/.test(event)) sent.push(`${event.replace('translation:', '')} ${data.speakerId ?? 'everyone'} ${data.language}`);
    if (event === 'translation:setDefaultListenLanguage') ack?.(answer);
  } };
  await act(async () => { render(<TranslationSettingsModal {...({
    isVisible: true, onClose: set.close, translationConfig: { supportTranslation: true, spokenLanguageMode: 'any', listenLanguageMode: 'any' },
    member: 'ava', islevel: '1', audioProducerId: null, participants: [{ id: 'bob', name: 'bob' }], mySpokenLanguage: 'en', mySpokenLanguageEnabled: false,
    myDefaultOutputLanguage: null, myDefaultListenLanguage: 'es', listenPreferences: new Map([['bob', 'es']]), updateMySpokenLanguage: jest.fn(),
    updateMySpokenLanguageEnabled: jest.fn(), updateMyDefaultOutputLanguage: jest.fn(), updateMyDefaultListenLanguage: set.everyone,
    updateListenPreferences: set.single, socket, roomName: 'r', showAlert: ({ message }: { message: string }) => alerts.push(message), ...over,
  } as any)} />); });
  const save = async () => { await act(async () => { fireEvent.click(screen.getByText(/Apply|Save/)); }); };
  return { sent, alerts, set, save };
};

test('with one language on for everyone, saving something else leaves it on', async () => {
  const w = await open();
  await w.save();
  await waitFor(() => expect(w.set.close).toHaveBeenCalled());
  expect(w.sent).toEqual([]);
  expect(w.set.everyone).not.toHaveBeenCalled();
});

test('to single speakers: everyone goes off first, then the choices go out', async () => {
  const w = await open();
  fireEvent.click(screen.getByText('Listen To'));
  fireEvent.click(screen.getByText('Per Speaker'));
  await w.save();
  await waitFor(() => expect(w.set.close).toHaveBeenCalled());
  expect(w.sent).toEqual(['setDefaultListenLanguage everyone null', 'subscribe bob es']);
  expect(w.set.everyone).toHaveBeenCalledWith(null);
});

test('refused: nothing changes, the window stays open and says how long to wait', async () => {
  const w = await open({}, { success: false, remainingSeconds: 12 });
  fireEvent.click(screen.getByText('Listen To'));
  fireEvent.click(screen.getByText('Per Speaker'));
  await w.save();
  await waitFor(() => expect(w.alerts).toEqual(['Please wait 12 seconds before changing listen language']));
  expect(w.sent).toEqual(['setDefaultListenLanguage everyone null']);
  expect(w.set.everyone).not.toHaveBeenCalled();
  expect(w.set.close).not.toHaveBeenCalled();
});
