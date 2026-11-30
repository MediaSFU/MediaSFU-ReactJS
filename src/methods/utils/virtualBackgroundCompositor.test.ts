import {
  compositeVirtualBackgroundFrame,
  getVirtualBackgroundFrameSize,
  isVirtualBackgroundBlur,
  selectSegmentationModel,
  syncVirtualBackgroundCanvasSize,
  updateSegmentationModelForFrame,
  VIRTUAL_BACKGROUND_BLUR,
} from './virtualBackgroundCompositor';

const mask = { name: 'mask' } as unknown as CanvasImageSource;
const source = { name: 'source' } as unknown as CanvasImageSource;

/** Records every draw with the filter and composite mode in force at the time. */
function fakeContext() {
  const draws: { image: unknown; args: number[]; filter: string; mode: string }[] = [];
  const ctx: any = {
    filter: 'none',
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    save: jest.fn(),
    restore: jest.fn(),
    clearRect: jest.fn(),
    createPattern: jest.fn(() => 'pattern'),
    fillRect: jest.fn(),
    drawImage: jest.fn((image: unknown, ...args: number[]) => {
      draws.push({ image, args, filter: ctx.filter, mode: ctx.globalCompositeOperation });
    }),
  };
  return { ctx, draws };
}

test('recognizes only the stable blur selection value', () => {
  expect(isVirtualBackgroundBlur(VIRTUAL_BACKGROUND_BLUR)).toBe(true);
  expect(isVirtualBackgroundBlur('office.jpg')).toBe(false);
  expect(isVirtualBackgroundBlur(null)).toBe(false);
});

test('reads the delivered frame size, not landscape track settings', () => {
  const uprightVideo = { videoWidth: 720, videoHeight: 1280, width: 1280, height: 720 };
  expect(getVirtualBackgroundFrameSize(uprightVideo)).toEqual({ width: 720, height: 1280 });
  expect(getVirtualBackgroundFrameSize({ videoWidth: 0, videoHeight: 0 })).toEqual({ width: 0, height: 0 });
});

test('an upright 720x1280 source gives a 720x1280 canvas and a size change re-syncs', () => {
  const canvas = { width: 1280, height: 720 };
  expect(syncVirtualBackgroundCanvasSize(canvas, { videoWidth: 720, videoHeight: 1280 })).toBe(true);
  expect(canvas).toEqual({ width: 720, height: 1280 });
  expect(syncVirtualBackgroundCanvasSize(canvas, { videoWidth: 720, videoHeight: 1280 })).toBe(false);
  expect(syncVirtualBackgroundCanvasSize(canvas, { width: 1280, height: 720 })).toBe(true);
  expect(canvas).toEqual({ width: 1280, height: 720 });
  // A result image without a size falls back to the camera video element.
  expect(syncVirtualBackgroundCanvasSize(canvas, {}, { videoWidth: 720, videoHeight: 1280 })).toBe(true);
  expect(canvas).toEqual({ width: 720, height: 1280 });
});

test('chooses the model by frame shape and calls setOptions only on a change', () => {
  expect(selectSegmentationModel(1280, 720)).toBe(1);
  expect(selectSegmentationModel(720, 1280)).toBe(0);
  const segmentation = { setOptions: jest.fn() };
  updateSegmentationModelForFrame(segmentation, 720, 1280);
  updateSegmentationModelForFrame(segmentation, 720, 1280);
  updateSegmentationModelForFrame(segmentation, 1280, 720);
  expect(segmentation.setOptions.mock.calls).toEqual([
    [{ modelSelection: 0, selfieMode: false }],
    [{ modelSelection: 1, selfieMode: false }],
  ]);
});

test('blurs the background in place with no enlarged or offset copy', () => {
  const scratch: any = { width: 1, height: 1, getContext: () => ({ drawImage: jest.fn() }) };
  (global as any).OffscreenCanvas = jest.fn(() => scratch);
  const { ctx, draws } = fakeContext();
  compositeVirtualBackgroundFrame({
    ctx,
    segmentationMask: mask,
    sourceImage: source,
    width: 720,
    height: 1280,
    blurFallbackPixels: 16,
    canvasFilterSupported: true,
  });

  expect(ctx.createPattern).not.toHaveBeenCalled();
  expect(draws).toHaveLength(4);
  draws.forEach((draw) => expect(draw.args.slice(-4)).toEqual([0, 0, 720, 1280]));
  expect(draws[0]).toMatchObject({ image: mask, filter: 'blur(3px)', mode: 'source-over' });
  expect(draws[1]).toMatchObject({ image: source, filter: 'none', mode: 'source-in' });
  expect(draws[2]).toMatchObject({ image: source, filter: 'blur(16px)', mode: 'destination-over' });
  // A downscaled blur fills the border strip the filter fades out, never the sharp frame.
  expect(draws[3]).toMatchObject({ image: scratch, filter: 'none', mode: 'destination-over' });
  expect(ctx.imageSmoothingQuality).toBe('high');
  expect(ctx.filter).toBe('none');
  expect(ctx.globalCompositeOperation).toBe('source-over');
  delete (global as any).OffscreenCanvas;
});

test('falls back to a downscale/upscale blur when canvas filter is unsupported', () => {
  const scratchDraws: unknown[][] = [];
  const scratch: any = {
    width: 1,
    height: 1,
    getContext: () => ({ drawImage: (...args: unknown[]) => scratchDraws.push(args) }),
  };
  (global as any).OffscreenCanvas = jest.fn(() => scratch);
  try {
    const { ctx, draws } = fakeContext();
    compositeVirtualBackgroundFrame({
      ctx,
      segmentationMask: mask,
      sourceImage: source,
      width: 720,
      height: 1280,
      blurFallbackPixels: 16,
      canvasFilterSupported: false,
    });

    expect(draws.every((draw) => draw.filter === 'none')).toBe(true);
    expect(draws).toHaveLength(3);
    expect(draws[2]).toMatchObject({ image: scratch, mode: 'destination-over' });
    expect(draws[2].args).toEqual([0, 0, 23, 40, 0, 0, 720, 1280]);
    expect(scratchDraws[0][0]).toBe(source);
    expect(scratchDraws.length).toBeGreaterThan(1);
  } finally {
    delete (global as any).OffscreenCanvas;
  }
});

test('detects a canvas without a working filter as unsupported', () => {
  jest.isolateModules(() => {
    const getContext = () => ({ fillRect: jest.fn(), getImageData: () => ({ data: [0, 0, 0, 255] }) });
    const spy = jest.spyOn(document, 'createElement').mockReturnValue({ getContext } as any);
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { supportsCanvasFilter } = require('./virtualBackgroundCompositor');
      expect(supportsCanvasFilter()).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});
