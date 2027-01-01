import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import ModernMediasfuGeneric from './ModernMediasfuGeneric';
import MediasfuGeneric from '../../components/mediasfuComponents/MediasfuGeneric';
import MediasfuConference from '../../components/mediasfuComponents/MediasfuConference';
import MediasfuWebinar from '../../components/mediasfuComponents/MediasfuWebinar';
import MediasfuBroadcast from '../../components/mediasfuComponents/MediasfuBroadcast';
import MediasfuChat from '../../components/mediasfuComponents/MediasfuChat';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({
    matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  }) });
});

const rooms: [string, React.FC<any>][] = [
  ['modern', ModernMediasfuGeneric], ['generic', MediasfuGeneric], ['conference', MediasfuConference],
  ['webinar', MediasfuWebinar], ['broadcast', MediasfuBroadcast], ['chat', MediasfuChat],
];

describe.each(rooms)('%s room: what your own screens are told', (_name, Room) => {
  const open = async () => {
    const told: any[] = [];
    const room = render(<Room
      useLocalUIMode returnUI={false} connectMediaSFU={false} PrejoinPage={() => null} onRoomEnded={() => {}}
      sourceParameters={{}} updateSourceParameters={(bag: any) => { told.push(bag); }}
    />);
    await waitFor(() => expect(told[told.length - 1]?.updateIsMessagesModalVisible).toBeInstanceOf(Function));
    return { told, ...room };
  };

  test('a handler kept from an earlier drawing tells today\'s state', async () => {
    const { told, unmount } = await open();
    const kept = told[0];
    await act(async () => { told[told.length - 1].updateIsMessagesModalVisible(true); });
    told.length = 0;
    let answer: any;
    await act(async () => { answer = kept.getUpdatedAllParams(); await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(answer.isMessagesModalVisible).toBe(true);
    expect(kept.getCurrentParams?.().isMessagesModalVisible ?? true).toBe(true);
    expect(told.length).toBeGreaterThan(0);
    expect(told.filter((bag) => bag.isMessagesModalVisible !== true)).toHaveLength(0);
    answer.isMessagesModalVisible = 'changed by the caller';
    expect(told[told.length - 1].isMessagesModalVisible).toBe(true);
    unmount();
  });

  test('a new window size never says "not in the room"', async () => {
    const { told, unmount } = await open();
    await waitFor(() => expect(told[told.length - 1].validated).toBe(true));
    told.length = 0;
    for (const width of [900, 500, 1200, 400]) {
      await act(async () => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
        window.dispatchEvent(new Event('resize'));
        await new Promise((resolve) => setTimeout(resolve, 120));
      });
    }
    expect(told.filter((bag) => bag.validated !== true)).toHaveLength(0);
    unmount();
  });
});
