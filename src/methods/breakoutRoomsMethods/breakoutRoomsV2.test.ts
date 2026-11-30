// breakout-rooms-v2 (Nov 28 2026): display type kept in state (bug 6), the server-owned timer, client validation.
import { breakoutRoomUpdated } from './breakoutRoomUpdated';
import {
  breakoutRemainingMs,
  clearBreakoutTimer,
  formatBreakoutRemaining,
  getBreakoutTimer,
  setBreakoutTimer,
  validateBreakoutRooms,
} from './breakoutTimer';

function makeParams(overrides: Record<string, any> = {}) {
  const state: Record<string, any> = {
    breakOutRoomStarted: false,
    breakOutRoomEnded: false,
    breakoutRooms: [],
    hostNewRoom: -1,
    islevel: '1',
    participantsAll: [],
    participants: [],
    meetingDisplayType: 'video',
    prevMeetingDisplayType: 'video',
    member: 'me',
    mainRoomsLength: 1,
    currentUserPage: 0,
    paginatedStreams: [],
    updateMainWindow: false,
    ...overrides,
  };
  const params: any = {
    ...state,
    updateBreakoutRooms: jest.fn((v) => { state.breakoutRooms = v; }),
    updateBreakOutRoomStarted: jest.fn((v) => { state.breakOutRoomStarted = v; }),
    updateBreakOutRoomEnded: jest.fn((v) => { state.breakOutRoomEnded = v; }),
    updateHostNewRoom: jest.fn((v) => { state.hostNewRoom = v; }),
    updateMeetingDisplayType: jest.fn((v) => { state.meetingDisplayType = v; }),
    updatePrevMeetingDisplayType: jest.fn((v) => { state.prevMeetingDisplayType = v; }),
    updateParticipantsAll: jest.fn(),
    updateParticipants: jest.fn(),
    onScreenChanges: jest.fn(async () => {}),
    rePort: jest.fn(async () => {}),
    showAlert: jest.fn(),
    updateCurrentUserPage: jest.fn((v) => { state.currentUserPage = v; params.currentUserPage = v; }),
    updateUpdateMainWindow: jest.fn(),
    dispStreams: jest.fn(async () => {}),
    getUpdatedAllParams: () => params,
  };
  // The next event reads the state as the app would hand it over.
  const next = () => ({ ...params, ...state });
  return { params, state, next };
}

afterEach(() => {
  clearBreakoutTimer();
  jest.useRealTimers();
});

test('bug 6: start keeps the display type in state; the end restores it', async () => {
  const { params, state, next } = makeParams({ meetingDisplayType: 'video' });
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: [[{ name: 'ann', breakRoom: 0 }]] }, parameters: params });
  expect(params.updatePrevMeetingDisplayType).toHaveBeenCalledWith('video');
  expect(state.meetingDisplayType).toBe('all');
  const later = next();
  await breakoutRoomUpdated({ data: { status: 'ended', breakoutRooms: [] }, parameters: later });
  expect(later.updateMeetingDisplayType).toHaveBeenLastCalledWith('video');
  expect(state.meetingDisplayType).toBe('video');
});

const rooms = (names: string[][]) => names.map((r, i) => r.map((name) => ({ name, breakRoom: i })));

test('a participant opens their own breakout room page, follows a move, and goes Home at the end', async () => {
  // One main page, then a page per room (as changeVids lays them out).
  const { params, state } = makeParams({ paginatedStreams: [[], [], [], []] });
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: rooms([['ann'], ['me'], ['ben']]) }, parameters: params });
  expect(state.currentUserPage).toBe(2);
  expect(params.dispStreams).toHaveBeenCalledTimes(1);
  expect(params.dispStreams.mock.calls[0][0]).toMatchObject({ ind: 2, breakRoom: 1, inBreakRoom: true });

  // An update that leaves them where they are does not pull them back after they open Home themselves.
  params.currentUserPage = 0;
  params.breakOutRoomStarted = true;
  params.breakoutRooms = state.breakoutRooms;
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: rooms([['ann', 'cat'], ['me'], ['ben']]) }, parameters: params });
  expect(params.currentUserPage).toBe(0);
  expect(params.dispStreams).toHaveBeenCalledTimes(1);

  // Moved to another room: follow them there.
  params.breakoutRooms = state.breakoutRooms;
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: rooms([['ann', 'me'], ['cat'], ['ben']]) }, parameters: params });
  expect(params.currentUserPage).toBe(1);
  expect(params.dispStreams.mock.calls[1][0]).toMatchObject({ ind: 1, breakRoom: 0, inBreakRoom: true });

  await breakoutRoomUpdated({ data: { status: 'ended', breakoutRooms: [] }, parameters: params });
  expect(params.currentUserPage).toBe(0);
});

test('the host keeps their page when the rooms start; a participant in no room stays Home', async () => {
  const host = makeParams({ islevel: '2', paginatedStreams: [[], [], []] });
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: rooms([['me'], ['ben']]) }, parameters: host.params });
  expect(host.params.currentUserPage).toBe(0);
  expect(host.params.dispStreams).not.toHaveBeenCalled();

  const outside = makeParams({ paginatedStreams: [[], [], []] });
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: rooms([['ann'], ['ben']]) }, parameters: outside.params });
  expect(outside.params.currentUserPage).toBe(0);
  expect(outside.params.dispStreams).not.toHaveBeenCalled();
});

test('timer: endsAt is moved onto the client clock with serverNow; a timer-only update touches nothing else', async () => {
  const { params } = makeParams({ breakOutRoomStarted: true });
  const now = Date.now();
  // The client clock is 5 s ahead of the server's.
  await breakoutRoomUpdated({
    data: { status: 'started', breakoutRooms: [[{ name: 'ann', breakRoom: 0 }]], endsAt: now - 5000 + 600000, serverNow: now - 5000, timerSeconds: 600, timerOnly: true },
    parameters: params,
  });
  const remaining = breakoutRemainingMs()!;
  expect(remaining).toBeGreaterThan(598000);
  expect(remaining).toBeLessThanOrEqual(600000);
  expect(getBreakoutTimer().timerSeconds).toBe(600);
  expect(params.onScreenChanges).not.toHaveBeenCalled();
  expect(params.updateBreakoutRooms).not.toHaveBeenCalled();
});

test('timer: the 60 s warning fires once; the end by timer says so and clears the countdown', async () => {
  jest.useFakeTimers();
  const { params, next } = makeParams();
  const now = Date.now();
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: [[{ name: 'ann', breakRoom: 0 }]], endsAt: now + 90000, serverNow: now, timerSeconds: 90 }, parameters: params });
  jest.advanceTimersByTime(29000);
  expect(params.showAlert).not.toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/60 seconds/) }));
  jest.advanceTimersByTime(2000);
  expect(params.showAlert).toHaveBeenCalledWith(expect.objectContaining({ message: 'Returning to the main room in 60 seconds' }));
  const later = next();
  await breakoutRoomUpdated({ data: { status: 'ended', breakoutRooms: [], endReason: 'timer' }, parameters: later });
  expect(later.showAlert).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/time is up/) }));
  expect(breakoutRemainingMs()).toBeNull();
});

test('a deadline inside the warning window schedules no warning; a new deadline replaces the old', async () => {
  jest.useFakeTimers();
  const { params } = makeParams();
  const now = Date.now();
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: [[{ name: 'ann', breakRoom: 0 }]], endsAt: now + 30000, serverNow: now }, parameters: params });
  jest.advanceTimersByTime(40000);
  expect(params.showAlert).not.toHaveBeenCalled();
  await breakoutRoomUpdated({ data: { status: 'started', timerOnly: true, endsAt: Date.now() + 120000, serverNow: Date.now() }, parameters: params });
  jest.advanceTimersByTime(61000);
  expect(params.showAlert).toHaveBeenCalledTimes(1);
});

test('the host gets its room back from the server (hostBreakoutRoom) and from forHost', async () => {
  const { params, state, next } = makeParams({ islevel: '2', breakOutRoomStarted: true });
  await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: [[{ name: 'ann', breakRoom: 0 }], [{ name: 'cat', breakRoom: 1 }]], hostBreakoutRoom: 1 }, parameters: params });
  expect(state.hostNewRoom).toBe(1);
  const later = next();
  await breakoutRoomUpdated({ data: { forHost: true, newRoom: 0 }, parameters: later });
  expect(state.hostNewRoom).toBe(0);
});

test('formatBreakoutRemaining', () => {
  expect(formatBreakoutRemaining(null)).toBe('');
  expect(formatBreakoutRemaining(0)).toBe('0:00');
  expect(formatBreakoutRemaining(61000)).toBe('1:01');
  expect(formatBreakoutRemaining(3723000)).toBe('1:02:03');
  setBreakoutTimer({ endsAt: null });
  expect(breakoutRemainingMs()).toBeNull();
});

test('validateBreakoutRooms: the server\'s rules and reasons', () => {
  const r = (...names: string[]) => names.map((name) => ({ name }));
  expect(validateBreakoutRooms({ rooms: [] })).toEqual({ ok: false, reason: 'Add at least one breakout room' });
  expect(validateBreakoutRooms({ rooms: [r('ann'), []] })).toEqual({ ok: false, reason: 'Room 2 is empty' });
  expect(validateBreakoutRooms({ rooms: [r('ann'), []], allowEmptyRooms: true })).toEqual({ ok: true });
  expect(validateBreakoutRooms({ rooms: [r('ann', 'ben'), r('cat', 'ann')] })).toEqual({ ok: false, reason: 'ann is in both Room 1 and Room 2' });
  expect(validateBreakoutRooms({ rooms: [r('ann', 'ann')] })).toEqual({ ok: false, reason: 'ann is listed twice in Room 1' });
  expect(validateBreakoutRooms({ rooms: [r('ann', 'ben', 'cat')], itemPageLimit: 2 })).toEqual({ ok: false, reason: 'Room 1 has more than 2 participants' });
  expect(validateBreakoutRooms({ rooms: [[], []] })).toEqual({ ok: false, reason: 'Room 1 is empty' });
  expect(validateBreakoutRooms({ rooms: [r('ann'), r('ben')], itemPageLimit: 2 })).toEqual({ ok: true });
});
