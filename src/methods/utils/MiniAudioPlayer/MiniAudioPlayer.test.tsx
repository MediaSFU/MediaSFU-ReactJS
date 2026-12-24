import React from 'react';
import { act, render } from '@testing-library/react';
import MiniAudioPlayer from './MiniAudioPlayer';
import { updateParticipantAudioDecibels } from '../../../consumers/updateParticipantAudioDecibels';

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test('a voice that stops arriving no longer looks like speaking', async () => {
  let audioLevel: number | undefined = 0.4;
  let audioDecibels: { name: string; averageLoudness: number }[] = [];
  const room: any = {
    eventType: 'conference', meetingDisplayType: 'media', shared: false, shareScreenStarted: false, dispActiveNames: [],
    adminNameStream: '', participants: [{ name: 'gwen', audioID: 'a', muted: false }], activeSounds: [], autoWave: true,
    updateActiveSounds: jest.fn(), paginatedStreams: [[{ name: 'gwen' }]], currentUserPage: 0, reUpdateInter: jest.fn(),
    updateParticipantAudioDecibels, updateAudioDecibels: (list: any) => { audioDecibels = list; },
    breakOutRoomStarted: false, breakOutRoomEnded: false, limitedBreakRoom: [],
  };
  room.getUpdatedAllParams = () => ({ ...room, audioDecibels });
  const consumer: any = {
    rtpReceiver: { getStats: async () => new Map([['x', { type: 'inbound-rtp', kind: 'audio', audioLevel }]]) },
  };
  render(<MiniAudioPlayer stream={{} as MediaStream} remoteProducerId="a" consumer={consumer} parameters={room} />);
  const seconds = async (count: number) => {
    for (let i = 0; i < count; i++) await act(async () => { jest.advanceTimersByTime(1000); });
  };
  const loudness = () => audioDecibels.find((entry) => entry.name === 'gwen')!.averageLoudness;

  await seconds(5);
  expect(loudness()).toBeGreaterThan(127.5);
  audioLevel = 0;
  await seconds(5);
  expect(loudness()).toBe(127.5);
  // A browser that doesn't tell the level leaves the last one.
  audioLevel = 0.4;
  await seconds(5);
  audioLevel = undefined;
  await seconds(5);
  expect(loudness()).toBeGreaterThan(127.5);
});
