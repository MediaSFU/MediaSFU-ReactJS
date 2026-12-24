// A microphone, camera or screen shows as on only when it is really sent, and a tap before the join is finished isn't lost.
import { createSendTransport } from './createSendTransport';
import { connectSendTransport } from './connectSendTransport';
import { connectSendTransportAudio } from './connectSendTransportAudio';
import { connectSendTransportVideo } from './connectSendTransportVideo';
import { connectSendTransportScreen } from './connectSendTransportScreen';
import { streamSuccessAudio } from './streamSuccessAudio';
import { streamSuccessVideo } from './streamSuccessVideo';
import { streamSuccessScreen } from './streamSuccessScreen';

const sdk = {
  createSendTransport, connectSendTransport, connectSendTransportAudio, connectSendTransportVideo, connectSendTransportScreen,
  streamSuccessAudio, streamSuccessVideo, streamSuccessScreen, resumeSendTransportAudio: async () => undefined,
};
const same = (a, b) => expect(a).toEqual(b);
beforeEach(() => {
  global.MediaStream = Stream;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

class Stream {
  constructor(t = []) { this.t = [...t]; }
  getTracks() { return this.t; }
  getAudioTracks() { return this.t.filter((x) => x.kind === 'audio'); }
  getVideoTracks() { return this.t.filter((x) => x.kind === 'video'); }
  addTrack(x) { if (!this.t.includes(x)) this.t.push(x); }
  removeTrack(x) { this.t = this.t.filter((y) => y !== x); }
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const capture = (kind) => {
  const own = { kind, readyState: 'live', getSettings: () => ({ deviceId: kind }), stop() { this.readyState = 'ended'; } };
  return { own, stream: new Stream([own]) };
};
const upper = (key) => key[0].toUpperCase() + key.slice(1);

/** A room in which only the server, the device and the screen are pretended. */
const room = ({ deviceAt = 0, refuse = '', failProduce = false } = {}) => {
  const asked = [];
  const alerts = [];
  const produced = [];
  const device = {
    rtpCapabilities: { codecs: [{ kind: 'video', mimeType: 'video/VP8' }] },
    createSendTransport: () => ({
      on() {}, close() {}, observer: { on() {}, once() {}, off() {} },
      produce: async ({ track }) => {
        if (failProduce) throw new Error('refused');
        produced.push(track.kind);
        return { id: track.kind, track, closed: false, on() {}, close() {}, resume() {}, rtpSender: { getStats: async () => [] } };
      },
    }),
  };
  const state = {
    audioAlreadyOn: false, videoAlreadyOn: false, screenAlreadyOn: false, shared: false, transportCreated: false, transportCreatedAudio: false,
    transportCreatedVideo: false, localStream: null, localStreamAudio: null, device: null, producerTransport: null, audioProducer: null, videoProducer: null,
  };
  const socket = { id: 's', connected: true, on() {}, off() {}, emit: (event, _data, back) => {
    asked.push(event);
    if (event === 'createWebRtcTransport') setTimeout(() => back({ params: refuse ? { error: refuse } : { id: 't' } }), 20);
  } };
  const base = {
    ...sdk, socket, localSocket: null, islevel: '1', member: 'ava', roomName: 'r', eventType: 'conference', participants: [], aParams: {}, hParams: {}, vParams: {},
    audioParams: {}, showAlert: ({ message }) => alerts.push(message), prepopulateUserMedia: async () => {}, reorderStreams: async () => {}, rePort: async () => {},
    sleep: async () => {}, disconnectSendTransportScreen: async () => {}, stopShareScreen: async () => {},
  };
  const updates = {};
  for (const key of [...Object.keys(state), 'audioParams', 'videoParams', 'defAudioID', 'defVideoID', 'userDefaultAudioInputDevice', 'userDefaultVideoInputDevice',
    'currentFacingMode', 'allowed', 'participants', 'micAction', 'videoAction', 'screenAction', 'localStreamVideo', 'localStreamScreen', 'transportCreatedScreen',
    'screenProducer', 'audioLevel', 'updateMainWindow', 'isScreenboardModalVisible']) updates['update' + upper(key)] = (value) => { state[key] = value; };
  // As in a real room: the values of this moment, not a live view.
  const bag = () => ({ ...base, ...updates, ...state, getUpdatedAllParams: bag, getCurrentParams: undefined });
  if (deviceAt && deviceAt < 5000) setTimeout(() => { state.device = device; }, deviceAt); else if (!deviceAt) state.device = device;
  return { state, asked, alerts, produced, bag };
};
const transports = (r) => r.asked.filter((x) => x === 'createWebRtcTransport').length;

test('a microphone turned on before the join is sent once the room is ready, and shows as on only then', async () => {
  const r = room({ deviceAt: 400 });
  const on = sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() });
  await wait(200);
  same([r.state.audioAlreadyOn, transports(r)], [false, 0]);
  await on;
  same([r.produced, r.state.audioAlreadyOn, r.state.transportCreatedAudio, r.alerts], [['audio'], true, true, []]);
});

test('after the join everything is as before', async () => {
  const r = room();
  await sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() });
  same([r.produced, r.state.audioAlreadyOn, transports(r)], [['audio'], true, 1]);
});

test('microphone and camera turned on early share one connection', async () => {
  const r = room({ deviceAt: 300 });
  await Promise.all([
    sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() }),
    sdk.streamSuccessVideo({ stream: capture('video').stream, parameters: r.bag() }),
  ]);
  same([[...r.produced].sort(), transports(r)], [['audio', 'video'], 1]);
  same([r.state.audioAlreadyOn, r.state.videoAlreadyOn], [true, true]);
});

test('two early taps on the microphone send one microphone', async () => {
  const r = room({ deviceAt: 300 });
  const first = sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() });
  await wait(50);
  await Promise.all([first, sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() })]);
  same([r.produced, r.state.audioAlreadyOn, r.alerts], [['audio'], true, []]);
});

for (const [what, over] of [['refuses the connection', { refuse: 'no' }], ['refuses the media', { failProduce: true }]]) {
  test(`a server that ${what}: nothing shows as on, the capture goes off, one message each`, async () => {
    const r = room(over);
    const video = capture('video');
    await sdk.streamSuccessVideo({ stream: video.stream, parameters: r.bag() });
    same([r.state.videoAlreadyOn, Boolean(r.state.transportCreatedVideo), video.own.readyState, r.alerts.length], [false, false, 'ended', 1]);
    await sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() });
    same([r.state.audioAlreadyOn, Boolean(r.state.transportCreatedAudio), r.state.localStream.getTracks().length, r.alerts.length], [false, false, 0, 2]);
  });
}

test('the next tap after a failure works', async () => {
  const r = room({ refuse: 'no' });
  await sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: r.bag() });
  const again = room();
  again.state.localStream = r.state.localStream;
  await sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: again.bag() });
  same([again.produced, again.state.audioAlreadyOn], [['audio'], true]);
});

test('a person who leaves before the join is ready gets no message, and nothing is sent', async () => {
  const r = room({ deviceAt: 500 });
  const { own, stream } = capture('audio');
  const on = sdk.streamSuccessAudio({ stream, parameters: r.bag() });
  await wait(150);
  own.stop();
  await on;
  await wait(500);
  same([r.produced, r.alerts, r.state.audioAlreadyOn, transports(r)], [[], [], false, 0]);
});

test('a screen that could not be sent does not show as shared; an early one is sent later', async () => {
  const r = room({ refuse: 'no' });
  const { own, stream } = capture('video');
  await sdk.streamSuccessScreen({ stream, parameters: r.bag() });
  same([r.state.shared, r.state.screenAlreadyOn, own.readyState, r.asked.includes('startScreenShare'), r.alerts.length], [false, false, 'ended', false, 1]);
  const fine = room({ deviceAt: 200 });
  await sdk.streamSuccessScreen({ stream: capture('video').stream, parameters: fine.bag() });
  same([fine.state.screenAlreadyOn, fine.produced, fine.alerts], [true, ['video'], []]);
});

test('the demo mode without a server shows the microphone and camera as on at once, as before', async () => {
  const r = room({ deviceAt: 60000 });
  const demo = () => ({ ...r.bag(), localUIMode: true, getUpdatedAllParams: demo });
  await sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: demo() });
  await sdk.streamSuccessVideo({ stream: capture('video').stream, parameters: demo() });
  same([r.state.audioAlreadyOn, r.state.videoAlreadyOn, r.alerts, transports(r)], [true, true, [], 0]);
});

test('a function of the app that returns nothing counts as before', async () => {
  const r = room();
  await sdk.streamSuccessAudio({ stream: capture('audio').stream, parameters: { ...r.bag(), createSendTransport: async () => undefined } });
  same(r.state.audioAlreadyOn, true);
});
