import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import ModernMediasfuGeneric from './ModernMediasfuGeneric';
import MediasfuGeneric from '../../components/mediasfuComponents/MediasfuGeneric';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({
    matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  }) });
});

test.each([['modern', ModernMediasfuGeneric], ['classic', MediasfuGeneric]] as [string, React.FC<any>][])(
  '%s room: onRoomEnded runs once, when the person is out of the room',
  async (_name, Room) => {
    const ended = jest.fn();
    let latest: any;
    const { unmount } = render(<Room
      useLocalUIMode returnUI={false} connectMediaSFU={false} PrejoinPage={() => null} onRoomEnded={ended}
      sourceParameters={{}} updateSourceParameters={(bag: any) => { latest = bag; }}
    />);
    await waitFor(() => expect(latest?.updateValidated).toBeInstanceOf(Function));
    expect(ended).not.toHaveBeenCalled();
    act(() => latest.updateValidated(false));
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    act(() => latest.updateValidated(false));
    expect(ended).toHaveBeenCalledTimes(1);
    unmount();
  },
);

describe.each([['modern', ModernMediasfuGeneric], ['classic', MediasfuGeneric]] as [string, React.FC<any>][])('%s room without our screens, after the end', (_name, Room) => {
  const leave = async (props: any) => {
    let latest: any;
    let starts = 0;
    const Start = () => { React.useEffect(() => { starts += 1; }, []); return null; };
    const { unmount } = render(<Room
      useLocalUIMode returnUI={false} connectMediaSFU={false} PrejoinPage={Start}
      sourceParameters={{}} updateSourceParameters={(bag: any) => { latest = bag; }} {...props}
    />);
    await waitFor(() => expect(latest?.updateValidated).toBeInstanceOf(Function));
    act(() => latest.updateValidated(false));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    unmount();
    return starts;
  };
  test('never creates another room by itself', async () => {
    expect(await leave({ noUIPreJoinOptions: { action: 'create', userName: 'ava', duration: 30, capacity: 2, eventType: 'conference' } })).toBe(0);
  });
  test('an app that listens for the end decides itself', async () => {
    expect(await leave({ onRoomEnded: () => {}, noUIPreJoinOptions: { action: 'join', meetingID: 'p12345678', userName: 'ava' } })).toBe(0);
  });
  test('an app that only joins comes back in, as before', async () => {
    expect(await leave({ noUIPreJoinOptions: { action: 'join', meetingID: 'p12345678', userName: 'ava' } })).toBe(1);
  });
});
