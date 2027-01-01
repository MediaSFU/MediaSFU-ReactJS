import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import ModernMediasfuGeneric from './ModernMediasfuGeneric';
import MediasfuGeneric from '../../components/mediasfuComponents/MediasfuGeneric';
import MediasfuConference from '../../components/mediasfuComponents/MediasfuConference';
import MediasfuWebinar from '../../components/mediasfuComponents/MediasfuWebinar';
import MediasfuBroadcast from '../../components/mediasfuComponents/MediasfuBroadcast';
import MediasfuChat from '../../components/mediasfuComponents/MediasfuChat';

jest.setTimeout(20000);
let mockAnswer: () => Promise<unknown>;
jest.mock('../../ProducerClient/producerClientEmits/joinRoomClient', () => ({ joinRoomClient: () => mockAnswer() }));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({
    matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
  }) });
});
beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

const socket = () => ({ id: 'a', connected: true, on() {}, off() {}, once() {}, emit() {}, disconnect() {}, removeAllListeners() {} });
const create = { action: 'create', userName: 'ava', duration: 30, capacity: 2, eventType: 'conference' };
const join = { action: 'join', meetingID: 'p12345678', userName: 'ava' };

/** Stands in for the join page: the server gave a room, so it opens the room. Every start is one request, and with `create` one bill. */
const run = async (Room: React.FC<any>, props: any) => {
  let starts = 0;
  const Start = ({ parameters }: any) => {
    React.useEffect(() => {
      starts += 1;
      if (starts > 3) return; // enough to see a loop
      parameters.updateSocket(socket());
      parameters.updateApiUserName('p12345678');
      parameters.updateApiToken('a'.repeat(64));
      parameters.updateLink('https://media.mediasfu.com');
      parameters.updateRoomName('p12345678');
      parameters.updateMember('ava');
      parameters.updateValidated(true);
    }, []);
    return null;
  };
  const onRoomEnded = jest.fn();
  const onPreJoinError = jest.fn();
  const { unmount } = render(<Room returnUI={false} PrejoinPage={Start} sourceParameters={{}} updateSourceParameters={() => {}}
    onPreJoinError={onPreJoinError} onRoomEnded={onRoomEnded} {...props} />);
  await waitFor(() => expect(onPreJoinError).toHaveBeenCalled(), { timeout: 3000 });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1300)); });
  unmount();
  return { starts, ended: onRoomEnded.mock.calls.length, problems: onPreJoinError.mock.calls.map(([problem]) => problem) };
};

const rooms: [string, React.FC<any>][] = [
  ['modern', ModernMediasfuGeneric], ['classic', MediasfuGeneric], ['conference', MediasfuConference],
  ['webinar', MediasfuWebinar], ['broadcast', MediasfuBroadcast], ['chat', MediasfuChat],
];

describe.each(rooms)('%s room: the media server does not let the person in', (_name, Room) => {
  test.each([
    ['refuses', 'create', () => Promise.resolve({ success: false, reason: 'The room is full.' }), 'The room is full.'],
    ['says why', 'create', () => Promise.reject(new Error('Host has not joined the room yet.')), 'Host has not joined the room yet.'],
    ['finds a wrong value', 'create', () => Promise.reject({ success: false, reason: 'Invalid roomName' }), 'Invalid roomName'],
    ['answers with something broken', 'create', () => Promise.reject(new TypeError('Cannot read properties of undefined')), 'Failed to join the room. Please check your connection and try again.'],
    ['fails without a word', 'create', () => Promise.reject(undefined), 'Failed to join the room. Please check your connection and try again.'],
    ['does not answer', 'join', () => Promise.reject(new Error('Room server did not respond to the join request.')), 'Room server did not respond to the join request.'],
  ] as const)('%s, action %s: told once, no second start, not the end of a call', async (_how, action, answer, message) => {
    mockAnswer = answer as never;
    const noUIPreJoinOptions = action === 'create' ? create : join;
    // Without onRoomEnded, only the failed join itself can keep the first page away.
    const result = await run(Room, { noUIPreJoinOptions, ...(action === 'create' ? { onRoomEnded: undefined } : {}) });
    expect(result.starts).toBe(1);
    expect(result.ended).toBe(0);
    expect(result.problems).toEqual([{ action: 'join', message }]);
  });

  test('refused, for an app that listens for the end: that event stays silent', async () => {
    mockAnswer = () => Promise.resolve({ success: false, reason: 'No.' });
    const result = await run(Room, { noUIPreJoinOptions: create });
    expect(result).toEqual({ starts: 1, ended: 0, problems: [{ action: 'join', message: 'No.' }] });
  });
});

describe('the app takes the room off the page', () => {
  const stay = async (props: any, Around: any = React.Fragment) => {
    mockAnswer = () => new Promise(() => undefined);
    const line = { ...socket(), connected: props.connected ?? true, disconnect: jest.fn(), removeAllListeners: jest.fn(), emit: jest.fn() };
    const track = { stop: jest.fn() };
    let given: any; let bag: any;
    const Start = ({ parameters }: any) => {
      React.useEffect(() => {
        given = parameters;
        if (props.late) return undefined;
        // As over a network: never in the same moment, and only for the page that stays.
        const timer = setTimeout(() => act(() => { parameters.updateSocket(line); parameters.updateValidated(true); }), 5);
        return () => clearTimeout(timer);
      }, []);
      return null;
    };
    const { unmount } = render(<Around><ModernMediasfuGeneric returnUI={false} PrejoinPage={Start as never} noUIPreJoinOptions={join as never}
      sourceParameters={{}} updateSourceParameters={(next: any) => { bag = next; }} {...props} /></Around>);
    await waitFor(() => expect(bag?.updateLocalStreamAudio).toBeInstanceOf(Function));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    act(() => bag.updateLocalStreamAudio({ getTracks: () => [track] }));
    expect(line.disconnect).not.toHaveBeenCalled();
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (props.late) given.updateSocket(line);
    return { told: line.emit.mock.calls.filter(([event]: any) => event === 'disconnectUser').map(([, data]: any) => data.endRoomOnHostExit), gone: line.disconnect.mock.calls.length > 0, silent: track.stop.mock.calls.length > 0 };
  };
  test.each([['', React.Fragment], [' in StrictMode', React.StrictMode]] as [string, any][])('with leaveOnUnmount%s: connection and microphone stop', async (_n, Around) => {
    expect(await stay({ leaveOnUnmount: true }, Around)).toEqual({ told: [false], gone: true, silent: true });
  });
  test('also while the connection is being retried', async () => {
    expect(await stay({ leaveOnUnmount: true, connected: false })).toEqual({ told: [], gone: true, silent: true });
  });
  test('a connection that arrives afterwards is closed', async () => {
    expect((await stay({ leaveOnUnmount: true, late: true })).gone).toBe(true);
  });
  test('without it the call goes on, as before', async () => {
    expect(await stay({})).toEqual({ told: [], gone: false, silent: false });
  });
});

describe.each(rooms)('%s room: the call ends', (_name, Room) => {
  test.each(['io server disconnect', 'transport close'])('%s: microphone, camera, screen share and transports are released', async (reason) => {
    mockAnswer = () => new Promise(() => undefined);
    const heard: Record<string, Array<(why: string) => unknown>> = {};
    const room = { ...socket(), on: (event: string, run: any) => { (heard[event] ||= []).push(run); } };
    const names = ['updateLocalStream', 'updateLocalStreamAudio', 'updateLocalStreamVideo', 'updateLocalStreamScreen'];
    const stops = names.map(() => jest.fn()); const transport = { close: jest.fn() }; const producer = { close: jest.fn(), pause: jest.fn() };
    let bag: any; let tree: any;
    const Start = ({ parameters }: any) => {
      React.useEffect(() => { parameters.updateSocket(room); parameters.updateApiUserName('p12345678'); parameters.updateApiToken('a'.repeat(64));
        parameters.updateLink('https://media.mediasfu.com'); parameters.updateRoomName('p12345678'); parameters.updateMember('ava'); parameters.updateValidated(true); }, []);
      return null;
    };
    tree = render(<Room returnUI={false} PrejoinPage={Start} noUIPreJoinOptions={join} onRoomEnded={() => {}} sourceParameters={{}} updateSourceParameters={(next: any) => { bag = next; }} />);
    await waitFor(() => expect(bag?.updateLocalStreamAudio).toBeInstanceOf(Function));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)); });
    expect(heard.disconnect?.length).toBeGreaterThan(0);
    await act(async () => {
      names.forEach((name, i) => bag[name]({ getTracks: () => [{ stop: stops[i] }], getAudioTracks: () => [], getVideoTracks: () => [] }));
      bag.updateProducerTransport(transport); bag.updateAudioProducer(producer); bag.updateConsumerTransports([{ consumerTransport: transport, consumer: {} }]);
    });
    // Separate groups begin and end: the call goes on, so nothing is released.
    for (const status of ['started', 'ended']) {
      await act(async () => { for (const run of heard.breakoutRoomUpdated ?? []) await Promise.resolve(run({ forHost: false, newRoom: 1, members: [], breakoutRooms: [], status } as never)).catch(() => undefined); });
    }
    expect(stops.map((stop) => stop.mock.calls.length)).toEqual([0, 0, 0, 0]);
    await act(async () => { heard.disconnect.forEach((run) => run(reason)); await new Promise((resolve) => setTimeout(resolve, 3000)); });
    expect(stops.map((stop) => stop.mock.calls.length > 0)).toEqual([true, true, true, true]);
    expect([transport.close.mock.calls.length, producer.close.mock.calls.length]).toEqual([2, 1]);
    // Nothing of the old call is left, so the next one on the same page asks for a microphone of its own.
    const now = bag.getUpdatedAllParams();
    expect([now.localStream, now.localStreamAudio, now.localStreamVideo, now.audioProducer, now.producerTransport]).toEqual([null, null, null, null, null]);
    expect([now.transportCreated, now.audioAlreadyOn, now.videoAlreadyOn, now.audioPaused]).toEqual([false, false, false, false]);
    await act(async () => tree.unmount());
  });
});
