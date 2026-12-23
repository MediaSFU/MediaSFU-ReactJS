import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MediasfuRoom } from './MediasfuRoom';

// The stand-in keeps the real order: the first page is back on the screen BEFORE the room says that it ended.
let mockSetIn: (value: boolean) => void;
let mockGiven: any;
let mockRooms = 0;
jest.mock('./ModernMediasfuGeneric', () => ({
  __esModule: true,
  default: (props: any) => {
    const react = jest.requireActual('react');
    const [inRoom, setIn] = react.useState(false);
    const was = react.useRef(false);
    mockSetIn = setIn; mockGiven = props;
    react.useEffect(() => { mockRooms += 1; }, []);
    react.useEffect(() => { if (inRoom) was.current = true; else if (was.current) { was.current = false; props.onRoomEnded(); } }, [inRoom]);
    const Page = props.customPreJoinPage;
    return inRoom ? <p>the room</p> : <Page parameters={{}} credentials={{}} />;
  },
}));
let mockStarts: any[] = [];
jest.mock('../misc_components/ModernPreJoinPage', () => ({
  __esModule: true,
  default: (props: any) => {
    jest.requireActual('react').useEffect(() => { mockStarts.push(props.noUIPreJoinOptions?.action ?? 'form'); }, []);
    return null;
  },
}));
beforeEach(() => { mockStarts = []; mockRooms = 0; });

describe.each([['', React.Fragment], [' in StrictMode', React.StrictMode]] as [string, any][])('the end of a room%s', (_n, Around) => {
  const once = Around === React.StrictMode ? 2 : 1; // StrictMode runs every effect of a new part twice, on purpose
  test.each([[undefined, 'create', 'Start a new room'], ['p12345678', 'join', 'Join again']])('room %s: nothing starts by itself, the button starts once in a clean room', (room, action, button) => {
    const ended = jest.fn();
    render(<Around><MediasfuRoom server="/x" name="ava" room={room} onEnded={ended} /></Around>);
    expect(mockStarts).toEqual(Array(once).fill(action));
    act(() => mockSetIn(true));
    expect(screen.getByText('the room')).toBeTruthy();
    act(() => mockSetIn(false));
    expect(mockStarts).toHaveLength(once);
    expect(ended).toHaveBeenCalledTimes(1);
    const rooms = mockRooms;
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(mockStarts).toEqual(Array(2 * once).fill(action));
    expect(mockRooms).toBe(rooms + once);
    // And a second time.
    act(() => mockSetIn(true)); act(() => mockSetIn(false));
    expect(mockStarts).toHaveLength(2 * once);
    expect(ended).toHaveBeenCalledTimes(2);
  });

  test('a join that fails after the page went away is told, and does not start again by itself', () => {
    render(<Around><MediasfuRoom server="/x" name="ava" room="p12345678" /></Around>);
    act(() => mockSetIn(true));
    act(() => { mockSetIn(false); mockGiven.onPreJoinError({ action: 'join', message: 'Failed to join the room.' }); });
    expect(mockStarts).toHaveLength(once);
  });
});
