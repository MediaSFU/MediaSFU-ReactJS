// breakout-rooms-v2 (Nov 28 2026): the host's timer controls and validation in the modern breakout modal.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ModernBreakoutRoomsModal } from './ModernBreakoutRoomsModal';
import BreakoutRoomsModal from '../../components/breakoutComponents/BreakoutRoomsModal';
import { clearBreakoutTimer, setBreakoutTimer } from '../../methods/breakoutRoomsMethods/breakoutTimer';

afterEach(() => clearBreakoutTimer());

function makeState(overrides: Record<string, any> = {}) {
  const emits: { event: string; payload: any }[] = [];
  const state: any = {
    breakoutRooms: [[{ name: 'ann', breakRoom: 0 }]],
    participants: [{ name: 'ann', islevel: '1', breakRoom: 0 }, { name: 'ben', islevel: '1', breakRoom: null }],
    breakOutRoomStarted: false,
    breakOutRoomEnded: false,
    canStartBreakout: true,
    itemPageLimit: 4,
    roomName: 'r1',
    meetingDisplayType: 'video',
    prevMeetingDisplayType: 'video',
    socket: {
      emit: jest.fn((event: string, payload: any, cb?: (r: any) => void) => {
        emits.push({ event, payload });
        cb?.({ success: true, endsAt: Date.now() + 600000, serverNow: Date.now() });
      }),
    },
    updateBreakoutRooms: jest.fn(),
    updateCanStartBreakout: jest.fn(),
    updateBreakOutRoomStarted: jest.fn(),
    updateBreakOutRoomEnded: jest.fn(),
    updateMeetingDisplayType: jest.fn(),
    updatePrevMeetingDisplayType: jest.fn(),
    updateCurrentRoomIndex: jest.fn(),
    showAlert: jest.fn(),
    ...overrides,
  };
  state.getCurrentParams = () => state;
  state.getUpdatedAllParams = () => state;
  return { state, emits };
}

const renderModern = (state: any) => render(
  <ModernBreakoutRoomsModal isVisible onBreakoutRoomsClose={jest.fn()} parameters={{ ...state }} renderMode="inline" />,
);

test('start sends the chosen timer and keeps the display type for the end (bug 6)', () => {
  const { state, emits } = makeState();
  renderModern(state);
  fireEvent.change(screen.getByLabelText(/Timer/i), { target: { value: '600' } });
  fireEvent.click(screen.getByRole('button', { name: /^Start$/i }));
  const start = emits.find((e) => e.event === 'startBreakout');
  expect(start?.payload.durationSeconds).toBe(600);
  expect(state.updatePrevMeetingDisplayType).toHaveBeenCalledWith('video');
});

test('no timer chosen: start sends no durationSeconds', () => {
  const { state, emits } = makeState();
  renderModern(state);
  fireEvent.click(screen.getByRole('button', { name: /^Start$/i }));
  expect(emits.find((e) => e.event === 'startBreakout')?.payload).not.toHaveProperty('durationSeconds');
});

test('while running: the countdown shows and +5 min asks the server', () => {
  const { state, emits } = makeState({ breakOutRoomStarted: true });
  act(() => { setBreakoutTimer({ endsAt: Date.now() + 125000, serverNow: Date.now() }); });
  renderModern(state);
  expect(screen.getByRole('timer').textContent).toMatch(/^2:0[45]$/);
  fireEvent.click(screen.getByRole('button', { name: /\+5 min/i }));
  expect(emits.find((e) => e.event === 'updateBreakoutTimer')?.payload).toEqual({ roomName: 'r1', addSeconds: 300 });
});

test('save refuses a name in two rooms with its reason; an edit of running rooms may leave one empty', () => {
  const dup = makeState({ breakoutRooms: [[{ name: 'ann', breakRoom: 0 }], [{ name: 'ann', breakRoom: 1 }]] });
  const first = renderModern(dup.state);
  fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
  expect(dup.state.showAlert).toHaveBeenCalledWith(expect.objectContaining({ message: 'ann is in both Room 1 and Room 2', type: 'danger' }));
  first.unmount();

  const edit = makeState({ breakOutRoomStarted: true, breakoutRooms: [[{ name: 'ann', breakRoom: 0 }], []] });
  renderModern(edit.state);
  fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
  expect(edit.state.updateBreakoutRooms).toHaveBeenCalled();
  expect(edit.state.showAlert).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
});

test('classic modal: the timer choice and the display type on start', () => {
  const { state, emits } = makeState({ canStartBreakout: true });
  render(<BreakoutRoomsModal isVisible onBreakoutRoomsClose={jest.fn()} parameters={{ ...state }} />);
  fireEvent.change(screen.getByLabelText(/Timer/i), { target: { value: '900' } });
  const start = screen.getAllByRole("button").find((b) => /Start/i.test(b.textContent || "") && !/Stop/i.test(b.textContent || ""))!;
  fireEvent.click(start);
  const sent = emits.find((e) => e.event === 'startBreakout');
  expect(sent?.payload.durationSeconds).toBe(900);
  expect(state.updatePrevMeetingDisplayType).toHaveBeenCalledWith('video');
});
