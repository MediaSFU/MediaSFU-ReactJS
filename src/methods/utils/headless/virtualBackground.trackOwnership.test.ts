import { applyBackgroundBlur, applyVirtualBackground, clearVirtualBackground } from './virtualBackground';

const mockSegmentation: { onResults: ((results: any) => void) | null; options: any[] } = { onResults: null, options: [] };

jest.mock('@mediapipe/selfie_segmentation', () => ({
  SelfieSegmentation: class {
    setOptions(options: any) { mockSegmentation.options.push(options); }
    async initialize() {}
    onResults(handler: (results: any) => void) { mockSegmentation.onResults = handler; }
    async send() {}
    close() {}
  },
}));
jest.mock('./getCurrentParams', () => ({ getCurrentParams: ({ parameters }: any) => parameters }));
jest.mock('./getMediaStreams', () => ({ getLocalVideoStream: ({ parameters }: any) => parameters.localStreamVideo }));

class FakeTrack {
  kind = 'video';
  readyState: MediaStreamTrackState = 'live';
  enabled = true;
  private count = 0;
  constructor(public id: string) {}
  clone() { return new FakeTrack(`${this.id}-clone-${++this.count}`); }
  stop() { this.readyState = 'ended'; }
  // An upright phone: settings stay landscape while frames arrive portrait.
  getSettings() { return { width: 1280, height: 720 }; }
  addEventListener() {}
  removeEventListener() {}
}

class FakeStream {
  constructor(private tracks: FakeTrack[]) {}
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks; }
  removeTrack(track: FakeTrack) { this.tracks = this.tracks.filter((entry) => entry !== track); }
  addTrack(track: FakeTrack) { this.tracks.push(track); }
}

let canvases: any[] = [];

beforeEach(() => {
  canvases = [];
  mockSegmentation.onResults = null;
  mockSegmentation.options = [];
  (global as any).MediaStream = FakeStream;
  Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: () => 1 });
  Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, value: () => {} });
  const canvas = () => canvases[canvases.push({
    width: 0, height: 0,
    getContext: () => ({
      save() {}, restore() {}, clearRect() {}, drawImage() {}, createPattern() { return null; }, fillRect() {},
    }),
    captureStream: () => new FakeStream([new FakeTrack('processed')]),
  }) - 1];
  const video = () => ({
    autoplay: false, muted: false, playsInline: false, readyState: 4, srcObject: null,
    videoWidth: 720, videoHeight: 1280,
    play: () => Promise.resolve(),
    addEventListener() {}, removeEventListener() {},
  });
  // Keep the real document's visibility listeners used by the frame loop.
  jest.spyOn(document, 'createElement').mockImplementation(((tag: string) => tag === 'video' ? video() : canvas()) as any);
});

afterEach(() => jest.restoreAllMocks());

test('keeps a live segmentation input and raw restoration track when producer replacement stops the old track', async () => {
  const raw = new FakeTrack('raw');
  const camera = new FakeStream([raw]);
  let current = raw;
  const producer = {
    replaceTrack: jest.fn(async ({ track }: { track: FakeTrack }) => {
      current.stop();
      current = track;
    }),
  };
  const parameters: any = {
    localStreamVideo: camera,
    videoProducer: producer,
    updateVirtualStream: (value: any) => { parameters.virtualStream = value; },
    updateProcessedStream: (value: any) => { parameters.processedStream = value; },
    updateKeepBackground: (value: boolean) => { parameters.keepBackground = value; },
  };

  const applied = await applyVirtualBackground({ parameters, image: null });
  expect(applied).toMatchObject({ ok: true });
  expect(raw.readyState).toBe('ended');
  expect(camera.getVideoTracks()[0].readyState).toBe('live');
  expect(camera.getVideoTracks()[0]).not.toBe(raw);
  expect(current).toBe(applied.stream?.getVideoTracks()[0]);
  expect(parameters.keepBackground).toBe(true);

  const restored = await clearVirtualBackground({ parameters });
  expect(restored.ok).toBe(true);
  expect(producer.replaceTrack).toHaveBeenLastCalledWith({ track: camera.getVideoTracks()[0] });
  expect(current).toBe(camera.getVideoTracks()[0]);
  expect(current.readyState).toBe('live');
  expect(parameters.keepBackground).toBe(false);
});

test('applies background blur through the same processed-track lifecycle', async () => {
  const camera = new FakeStream([new FakeTrack('blur-raw')]);
  const parameters: any = {
    localStreamVideo: camera,
    updateVirtualStream: (value: any) => { parameters.virtualStream = value; },
    updateProcessedStream: (value: any) => { parameters.processedStream = value; },
    updateKeepBackground: (value: boolean) => { parameters.keepBackground = value; },
  };

  const applied = await applyBackgroundBlur({ parameters, publish: false });
  expect(applied).toMatchObject({ ok: true });
  expect(applied.stream?.getVideoTracks()[0]?.id).toBe('processed');
  expect(parameters.keepBackground).toBe(true);
  await clearVirtualBackground({ parameters });
});

test('publishes at the delivered portrait frame size and follows rotation', async () => {
  const camera = new FakeStream([new FakeTrack('upright')]);
  const parameters: any = {
    localStreamVideo: camera,
    updateVirtualStream: () => {},
    updateProcessedStream: () => {},
    updateKeepBackground: () => {},
  };

  const applied = await applyBackgroundBlur({ parameters, publish: false });
  expect(applied).toMatchObject({ ok: true });
  const output = canvases[canvases.length - 1];
  expect([output.width, output.height]).toEqual([720, 1280]);
  expect(mockSegmentation.options).toEqual([{ modelSelection: 0, selfieMode: false }]);

  mockSegmentation.onResults!({ image: { width: 1280, height: 720 }, segmentationMask: {} });
  expect([output.width, output.height]).toEqual([1280, 720]);
  expect(mockSegmentation.options[mockSegmentation.options.length - 1]).toEqual({ modelSelection: 1, selfieMode: false });

  const optionCalls = mockSegmentation.options.length;
  mockSegmentation.onResults!({ image: { width: 1280, height: 720 }, segmentationMask: {} });
  expect(mockSegmentation.options).toHaveLength(optionCalls);
  await clearVirtualBackground({ parameters });
});
