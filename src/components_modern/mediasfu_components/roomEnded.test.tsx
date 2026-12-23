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
