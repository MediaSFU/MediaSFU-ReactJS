import { captureMicrophone, isUsableMicrophone, isWebKit, markBroken, microphoneTracks, releaseMicrophone } from './microphoneCapture';
import { MicrophoneEvent, renewMicrophone, watchMicrophone } from './microphoneWatch';

const SAFARI = 'Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';
const agent = (value: string) => Object.defineProperty(navigator, 'userAgent', { configurable: true, value });

class Track extends EventTarget {
  kind = 'audio'; enabled = true; muted = false; readyState = 'live'; stops = 0;
  label: string;
  constructor(public id: string, public delivers = true) { super(); this.label = `Mic ${id}`; }
  getSettings() { return { deviceId: 'mic-1', echoCancellation: true }; }
  getConstraints() { return { noiseSuppression: false }; }
  stop() { this.stops += 1; this.readyState = 'ended'; }
}
class Stream {
  constructor(public tracks: Track[] = []) {}
  getTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks; }
  addTrack(track: Track) { if (!this.tracks.includes(track)) this.tracks.push(track); }
  removeTrack(track: Track) { this.tracks = this.tracks.filter((item) => item !== track); }
}

/** A room with one microphone. `next` says what the device hands out from now on. */
const room = async (next: Array<Track | Error> = [], counts = true) => {
  const asked: any[] = [];
  const events: MicrophoneEvent[] = [];
  const first = new Track('first');
  const queue: Array<Track | Error> = [first, ...next];
  let seconds = 0;
  const producer: any = {
    track: first, closed: false, paused: false, replaced: [] as Track[],
    rtpSender: { getStats: async () => new Map([['m', { type: 'media-source', kind: 'audio', ...(counts ? { totalSamplesDuration: seconds } : {}) }]]) },
    replaceTrack: async ({ track }: any) => { if (track.readyState === 'ended') throw new Error('track ended'); producer.replaced.push(track); producer.track = track; },
  };
  const state: any = {
    audioAlreadyOn: true, audioProducer: producer, producerTransport: { connectionState: 'connected' },
    mediaDevices: { getUserMedia: async (constraints: any) => {
      asked.push(constraints);
      const item = queue.length > 1 ? queue.shift()! : queue[0];
      if (item instanceof Error) throw item;
      return new Stream([item]);
    } },
    updateLocalStream: (value: any) => { state.localStream = value; },
    updateLocalStreamAudio: (value: any) => { state.localStreamAudio = value; },
  };
  const stream = await captureMicrophone(state.mediaDevices, { audio: true });
  state.localStream = stream; state.localStreamAudio = stream; asked.length = 0;
  let hidden = false;
  const watch = watchMicrophone({ getRoom: () => state, onEvent: (event) => events.push(event), isHidden: () => hidden });
  /** Time passes; the microphone counts as long as it delivers. */
  const pass = async (ms: number) => {
    for (let done = 0; done < ms; done += 100) {
      if (producer.track.delivers && producer.track.readyState === 'live' && !producer.paused) seconds += 0.1;
      jest.advanceTimersByTime(100);
      for (let i = 0; i < 25; i += 1) await Promise.resolve();
    }
  };
  return { state, producer, first, asked, events, watch, pass, hide: (value: boolean) => { hidden = value; }, names: () => events.map((event) => event.state) };
};

beforeEach(() => { jest.useFakeTimers(); (global as any).MediaStream = Stream; agent(SAFARI); });
afterEach(() => { jest.useRealTimers(); });

test('a frozen microphone is let go completely, taken again, and the others hear it', async () => {
  const fresh = new Track('fresh');
  const r = await room([fresh]);
  await r.pass(20000);
  expect(r.events).toEqual([]);
  r.first.delivers = false;
  await r.pass(12000);
  expect(r.events).toEqual([
    { state: 'stopped', cause: 'no-sound-data', microphone: 'Mic first', secondsWithoutSound: expect.any(Number) },
    { state: 'restarting', cause: 'no-sound-data', attempt: 1, microphone: 'Mic first' },
    { state: 'recovered', cause: 'no-sound-data', attempt: 1, microphone: 'Mic fresh', secondsToResult: expect.any(Number) },
  ]);
  expect(r.events[0].secondsWithoutSound).toBeGreaterThanOrEqual(5);
  expect(r.events[0].secondsWithoutSound).toBeLessThan(8);
  expect(r.events[2].secondsToResult).toBeGreaterThanOrEqual(1);
  expect(r.events[2].secondsToResult).toBeLessThan(3);
  expect(r.first.stops).toBeGreaterThan(0);
  expect(r.producer.track).toBe(fresh);
  expect(r.state.localStream.getAudioTracks()).toEqual([fresh]);
  expect(r.asked).toEqual([{ audio: { deviceId: { ideal: 'mic-1' }, echoCancellation: true, noiseSuppression: false }, video: false }]);
  await r.pass(30000);
  expect(r.events).toHaveLength(3);
});

test('outside Safari exactly the same microphone is taken again, or the usual one when it is gone', async () => {
  agent(CHROME);
  const gone = Object.assign(new Error('gone'), { name: 'OverconstrainedError' });
  for (const [next, asked] of [
    [[new Track('fresh')], [{ exact: 'mic-1' }]],
    [[gone, new Track('fresh')], [{ exact: 'mic-1' }, 'mic-1']],
  ] as Array<[Array<Track | Error>, unknown[]]>) {
    const r = await room(next);
    await r.pass(10000);
    r.first.delivers = false;
    await r.pass(12000);
    expect(r.asked.map(({ audio }) => audio.deviceId)).toEqual(asked);
    expect(r.names()).toEqual(['stopped', 'restarting', 'recovered']);
  }
});

test('the old microphone is stopped BEFORE the new one is asked for', async () => {
  const r = await room([new Track('fresh')]);
  const ask = r.state.mediaDevices.getUserMedia;
  let stopsWhenAsked = -1;
  r.state.mediaDevices.getUserMedia = (constraints: any) => { stopsWhenAsked = r.first.stops; return ask(constraints); };
  await r.pass(4000);
  r.first.delivers = false;
  await r.pass(12000);
  expect(stopsWhenAsked).toBe(1);
});

test('new microphones that are frozen too: three tries, then one clear failure, and a tap that helps', async () => {
  const good = new Track('good');
  const r = await room([new Track('a', false), new Track('b', false), new Track('c', false), good]);
  await r.pass(4000);
  r.first.delivers = false;
  await r.pass(60000);
  expect(r.names()).toEqual(['stopped', 'restarting', 'restarting', 'restarting', 'failed']);
  expect(r.asked).toHaveLength(3);
  expect(r.asked[2].audio.deviceId).toBeUndefined();
  const tapped = r.watch.restart();
  await r.pass(5000);
  await expect(tapped).resolves.toBe(true);
  expect(r.names().slice(5)).toEqual(['restarting', 'recovered']);
  expect(r.producer.track).toBe(good);
});

test('a refused permission is not asked for three times', async () => {
  const r = await room([Object.assign(new Error('no'), { name: 'NotAllowedError' })]);
  await r.pass(4000);
  r.first.delivers = false;
  await r.pass(30000);
  expect(r.asked).toHaveLength(1);
  expect(r.events[r.events.length - 1]).toMatchObject({ state: 'failed', cause: 'no-sound-data', error: 'NotAllowedError' });
});

test('a microphone that the device ends is taken again at once', async () => {
  const r = await room([new Track('fresh')]);
  await r.pass(4000);
  r.first.readyState = 'ended';
  r.first.dispatchEvent(new Event('ended'));
  await r.pass(4000);
  expect(r.names()).toEqual(['stopped', 'restarting', 'recovered']);
  expect(r.events[0].cause).toBe('ended');
});

describe('no false alarm', () => {
  const quiet: [string, (r: any) => void][] = [
    ['muted by the person', (r) => { r.state.audioAlreadyOn = false; r.producer.paused = true; }],
    ['the producer is paused', (r) => { r.producer.paused = true; }],
    ['the page is in the background', (r) => { r.hide(true); }],
    ['the connection is down', (r) => { r.state.producerTransport.connectionState = 'disconnected'; }],
    ['no producer', (r) => { r.state.audioProducer = null; }],
  ];
  test.each(quiet)('%s', async (_name, change) => {
    const r = await room([new Track('fresh')]);
    await r.pass(4000);
    change(r);
    r.first.delivers = false;
    await r.pass(30000);
    expect(r.events).toEqual([]);
    expect(r.asked).toEqual([]);
    expect(r.first.stops).toBe(0);
  });
  test('silence: the samples go on', async () => {
    const r = await room();
    await r.pass(120000);
    expect(r.events).toEqual([]);
  });
  test('a browser that does not count, or always says zero', async () => {
    const none = await room([], false);
    await none.pass(30000);
    expect(none.events).toEqual([]);
    agent(CHROME);
    const zero = await room();
    zero.first.delivers = false;
    await zero.pass(30000);
    expect(zero.events).toEqual([]);
  });
  test('the page itself stood still for a while', async () => {
    const r = await room();
    await r.pass(4000);
    r.first.delivers = false;
    await r.pass(2000);
    jest.setSystemTime(Date.now() + 60000);
    await r.pass(2000);
    expect(r.events).toEqual([]);
  });
  test('held by the device: told, not restarted', async () => {
    const r = await room();
    await r.pass(4000);
    r.first.muted = true; r.first.delivers = false;
    r.first.dispatchEvent(new Event('mute'));
    await r.pass(30000);
    r.first.muted = false; r.first.delivers = true;
    r.first.dispatchEvent(new Event('unmute'));
    await r.pass(10000);
    expect(r.names()).toEqual(['interrupted', 'resumed']);
    expect(r.asked).toEqual([]);
  });
});

test('sound that the app publishes itself is told, never replaced by the microphone', async () => {
  const r = await room([new Track('fresh')]);
  const music = new Track('music');
  r.producer.track = music;
  await r.pass(4000);
  music.delivers = false;
  await r.pass(60000);
  expect(r.names()).toEqual(['stopped']);
  expect(music.stops).toBe(0);
  expect(r.asked).toEqual([]);
});

test('muted during the restart: the new microphone is not taken', async () => {
  const r = await room([new Track('fresh')]);
  await r.pass(4000);
  r.first.delivers = false;
  await r.pass(6300);
  expect(r.names()).toContain('restarting');
  r.state.audioAlreadyOn = false; r.producer.paused = true;
  await r.pass(20000);
  expect(r.asked.length).toBeLessThan(2);
  expect(r.names()).not.toContain('failed');
});

test('after leaving nothing is taken any more', async () => {
  const r = await room([new Track('fresh')]);
  await r.pass(4000);
  r.first.delivers = false;
  r.watch.stop();
  await r.pass(30000);
  expect(r.asked).toEqual([]);
});

test('renew, release and what counts as usable', async () => {
  const fresh = new Track('fresh');
  const r = await room([fresh]);
  expect(isUsableMicrophone(r.first as any)).toBe(true);
  markBroken(r.first as any);
  expect(isUsableMicrophone(r.first as any)).toBe(false);
  const renewed = renewMicrophone(r.state);
  await r.pass(500);
  await renewed;
  expect(r.producer.track).toBe(fresh);
  expect(microphoneTracks(r.state)).toEqual([fresh]);
  releaseMicrophone(r.state);
  expect(fresh.stops).toBe(1);
});

test('which browsers share one capture unit', () => {
  expect(isWebKit(SAFARI)).toBe(true);
  expect(isWebKit('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15')).toBe(true);
  expect(isWebKit(CHROME)).toBe(false);
  expect(isWebKit('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe(false);
});

test('the audio session is set before the first capture, and an own choice stays', async () => {
  const session = { type: 'auto' };
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
  let atCapture = '';
  await captureMicrophone({ getUserMedia: async () => { atCapture = session.type; return new Stream([]) as any; } }, { audio: true });
  expect(atCapture).toBe('play-and-record');
  session.type = 'playback';
  await captureMicrophone({ getUserMedia: async () => new Stream([]) as any }, { audio: true });
  expect(session.type).toBe('playback');
  delete (navigator as any).audioSession;
});

test('the report says what the device tells about its sound', async () => {
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto', state: 'active' } });
  const r = await room([new Track('fresh')]);
  await r.pass(4000);
  r.first.delivers = false;
  await r.pass(12000);
  delete (navigator as any).audioSession;
  expect(r.events[0].audioSession).toBe('play-and-record, active');
});

describe('shortly after a change on an iPad', () => {
  const changes: [string, (r: any) => void][] = [
    ['the own camera goes off', (r) => { r.state.videoAlreadyOn = false; }],
    ['somebody joins and a player starts', (r) => { r.state.participants = [{}, {}]; r.state.audioOnlyStreams = [1]; }],
    ['somebody turns the camera and the microphone off', (r) => { r.state.participants = [{ muted: true, videoOn: false }]; }],
  ];
  const start = async (...next: any[]) => {
    const r = await room(next);
    Object.assign(r.state, { videoAlreadyOn: true, participants: [{ muted: false, videoOn: true }], audioOnlyStreams: [] });
    await r.pass(5000);
    return r;
  };
  test.each(changes)('%s: a frozen microphone is noticed within three and a half seconds', async (_name, change) => {
    const r = await start(new Track('fresh'));
    change(r);
    r.first.delivers = false;
    await r.pass(3500);
    expect(r.names()[0]).toBe('stopped');
    expect(r.events[0].afterChange).toBe(true);
    expect(r.events[0].secondsWithoutSound).toBeLessThan(3.6);
    await r.pass(6000);
    expect(r.names()).toEqual(['stopped', 'restarting', 'recovered']);
  });
  test.each(changes)('%s, and the microphone goes on: nothing happens', async (_name, change) => {
    const r = await start(new Track('fresh'));
    change(r);
    await r.pass(20000);
    expect(r.events).toEqual([]);
  });
  test('a gap of a good second is no reason', async () => {
    const r = await start(new Track('fresh'));
    r.state.videoAlreadyOn = false;
    r.first.delivers = false;
    await r.pass(1500);
    r.first.delivers = true;
    await r.pass(10000);
    expect(r.events).toEqual([]);
  });
  test('later, and in other browsers, the longer time counts', async () => {
    const r = await start(new Track('fresh'));
    r.state.videoAlreadyOn = false;
    await r.pass(12000);
    r.first.delivers = false;
    await r.pass(4500);
    expect(r.events).toEqual([]);
    agent(CHROME);
    const chrome = await start(new Track('fresh'));
    chrome.state.videoAlreadyOn = false;
    chrome.first.delivers = false;
    await chrome.pass(4500);
    expect(chrome.events).toEqual([]);
    await chrome.pass(2500);
    expect(chrome.names()[0]).toBe('stopped');
    expect(chrome.events[0].afterChange).toBeUndefined();
  });
});
