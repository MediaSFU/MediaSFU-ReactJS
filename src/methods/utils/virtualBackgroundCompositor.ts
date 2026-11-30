/** Options for composing one segmented camera frame. */
export interface CompositeVirtualBackgroundFrameOptions {
  ctx: CanvasRenderingContext2D;
  segmentationMask: CanvasImageSource;
  sourceImage: CanvasImageSource;
  backgroundImage?: CanvasImageSource | null;
  width: number;
  height: number;
  repeatPattern?: "repeat" | "repeat-x" | "repeat-y" | "no-repeat";
  blurFallbackPixels?: number;
  /** Softens the person's edge. Defaults to a size relative to the frame. */
  maskFeatherPixels?: number;
  /** Override canvas `filter` detection (tests, or a known runtime). */
  canvasFilterSupported?: boolean;
}

/** Stable room-state value used by every web UI surface for background blur. */
export const VIRTUAL_BACKGROUND_BLUR = "blur";
export const DEFAULT_BACKGROUND_BLUR_PIXELS = 16;

export function isVirtualBackgroundBlur(value: unknown): boolean {
  return value === VIRTUAL_BACKGROUND_BLUR;
}

/**
 * The real pixel size of a frame. Phones held upright deliver portrait frames
 * while `track.getSettings()` still reports the landscape capture size, so the
 * canvas must follow the frame itself, never the track settings.
 */
export function getVirtualBackgroundFrameSize(
  source: unknown,
): { width: number; height: number } {
  const frame = source as any;
  if (!frame) return { width: 0, height: 0 };
  const width = Number(frame.videoWidth || frame.displayWidth || frame.naturalWidth || frame.width) || 0;
  const height = Number(frame.videoHeight || frame.displayHeight || frame.naturalHeight || frame.height) || 0;
  return width > 0 && height > 0 ? { width, height } : { width: 0, height: 0 };
}

/**
 * Match the output canvas to the frame being composited. Returns true when the
 * canvas was resized; `captureStream()` tracks follow the new size.
 * `fallbackSource` (usually the camera `<video>`) is used when `source` has no size.
 */
export function syncVirtualBackgroundCanvasSize(
  canvas: { width: number; height: number },
  source: unknown,
  fallbackSource?: unknown,
): boolean {
  let { width, height } = getVirtualBackgroundFrameSize(source);
  if (!width || !height) ({ width, height } = getVirtualBackgroundFrameSize(fallbackSource));
  if (!width || !height || (canvas.width === width && canvas.height === height)) return false;
  canvas.width = width;
  canvas.height = height;
  return true;
}

/** MediaPipe selfie model for a frame shape: 1 (256x144) for landscape, 0 (256x256) otherwise. */
export function selectSegmentationModel(width: number, height: number): 0 | 1 {
  return width > height ? 1 : 0;
}

const segmentationModels = new WeakMap<object, 0 | 1>();

/**
 * Point a MediaPipe SelfieSegmentation instance at the model for this frame
 * shape, calling `setOptions` only when the shape changes. Returns the model.
 */
export function updateSegmentationModelForFrame(
  segmentation: { setOptions: (options: { modelSelection: 0 | 1; selfieMode: boolean }) => unknown } | null | undefined,
  width: number,
  height: number,
): 0 | 1 {
  const model = selectSegmentationModel(width, height);
  if (!segmentation || !width || !height || segmentationModels.get(segmentation) === model) return model;
  segmentationModels.set(segmentation, model);
  segmentation.setOptions({ modelSelection: model, selfieMode: false });
  return model;
}

let canvasFilterSupport: boolean | null = null;

/**
 * Whether 2D canvas `filter` actually blurs. Some iOS Safari versions have no
 * canvas filter, so this paints one pixel and checks that the blur spread it.
 */
export function supportsCanvasFilter(): boolean {
  if (canvasFilterSupport !== null) return canvasFilterSupport;
  canvasFilterSupport = false;
  try {
    if (typeof document === "undefined") return canvasFilterSupport;
    const canvas = document.createElement("canvas");
    canvas.width = 9;
    canvas.height = 9;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | null;
    if (!ctx || !("filter" in ctx)) return canvasFilterSupport;
    ctx.filter = "blur(2px)";
    ctx.fillStyle = "#fff";
    ctx.fillRect(4, 4, 1, 1);
    canvasFilterSupport = ctx.getImageData(1, 4, 1, 1).data[3] > 0;
  } catch {
    canvasFilterSupport = false;
  }
  return canvasFilterSupport;
}

type ScratchCanvas = HTMLCanvasElement | OffscreenCanvas;
const scratchCanvases = new WeakMap<object, ScratchCanvas>();

function getScratchCanvas(owner: object): ScratchCanvas | null {
  let canvas = scratchCanvases.get(owner) || null;
  if (!canvas) {
    if (typeof OffscreenCanvas !== "undefined") canvas = new OffscreenCanvas(1, 1);
    else if (typeof document !== "undefined") canvas = document.createElement("canvas");
    if (canvas) scratchCanvases.set(owner, canvas);
  }
  return canvas;
}

/**
 * Blur without `ctx.filter`: halve the frame a few times on a scratch canvas,
 * then scale it back up with smoothing. Returns false if no scratch canvas exists.
 */
function drawDownscaledBlur(
  ctx: CanvasRenderingContext2D,
  sourceImage: CanvasImageSource,
  width: number,
  height: number,
  blurPixels: number,
): boolean {
  const scratch = getScratchCanvas(ctx);
  const scratchCtx = scratch?.getContext("2d") as CanvasRenderingContext2D | null | undefined;
  if (!scratch || !scratchCtx) return false;
  // Halving down to about 1/(2 x blur) of the frame approximates a Gaussian of that radius.
  const steps = Math.max(1, Math.min(6, Math.round(Math.log2(Math.max(2, blurPixels * 2)))));
  let w = Math.max(1, Math.round(width / 2));
  let h = Math.max(1, Math.round(height / 2));
  // Resizing reallocates the canvas, so only do it when the frame size changes.
  if (scratch.width !== w || scratch.height !== h) {
    scratch.width = w;
    scratch.height = h;
  }
  scratchCtx.imageSmoothingEnabled = true;
  scratchCtx.imageSmoothingQuality = "high";
  scratchCtx.drawImage(sourceImage, 0, 0, w, h);
  for (let i = 1; i < steps; i += 1) {
    const nextW = Math.max(1, Math.round(w / 2));
    const nextH = Math.max(1, Math.round(h / 2));
    scratchCtx.drawImage(scratch as CanvasImageSource, 0, 0, w, h, 0, 0, nextW, nextH);
    w = nextW;
    h = nextH;
  }
  ctx.drawImage(scratch as CanvasImageSource, 0, 0, w, h, 0, 0, width, height);
  return true;
}

/**
 * Paint the segmented person over a replacement background.
 *
 * Keeping this operation in the shared runtime makes headless web adapters and
 * the React SDK use the same compositing contract. It is deliberately not
 * exported from the native entry point; native platforms use their camera
 * processor instead of a browser canvas.
 *
 * Every layer is drawn at (0, 0, width, height): an enlarged or offset copy of
 * the camera behind the person shows up as a second outline.
 */
export function compositeVirtualBackgroundFrame({
  ctx,
  segmentationMask,
  sourceImage,
  backgroundImage = null,
  width,
  height,
  repeatPattern = "repeat",
  blurFallbackPixels = 0,
  maskFeatherPixels,
  canvasFilterSupported,
}: CompositeVirtualBackgroundFrameOptions): void {
  const filterSupported = canvasFilterSupported ?? supportsCanvasFilter();
  const feather = Math.max(0, maskFeatherPixels ?? Math.round(Math.min(width, height) / 240));
  ctx.save();
  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    // The mask arrives at model resolution (256x144 or 256x256); a small blur
    // turns its stair-stepped upscale into a soft edge.
    if (filterSupported && feather > 0) ctx.filter = `blur(${feather}px)`;
    ctx.drawImage(segmentationMask, 0, 0, width, height);
    if (filterSupported) ctx.filter = "none";
    ctx.globalCompositeOperation = "source-in";
    ctx.drawImage(sourceImage, 0, 0, width, height);
    ctx.globalCompositeOperation = "destination-over";
    if (backgroundImage) {
      const pattern = ctx.createPattern(backgroundImage, repeatPattern);
      ctx.fillStyle = pattern || "transparent";
      ctx.fillRect(0, 0, width, height);
    } else if (blurFallbackPixels > 0) {
      if (filterSupported) {
        ctx.filter = `blur(${blurFallbackPixels}px)`;
        ctx.drawImage(sourceImage, 0, 0, width, height);
        ctx.filter = "none";
        // The filtered blur fades out toward the frame border. A downscaled
        // blur underneath fills that strip in place (not an enlarged copy).
        if (!drawDownscaledBlur(ctx, sourceImage, width, height, blurFallbackPixels)) {
          ctx.drawImage(sourceImage, 0, 0, width, height);
        }
      } else if (!drawDownscaledBlur(ctx, sourceImage, width, height, blurFallbackPixels)) {
        ctx.drawImage(sourceImage, 0, 0, width, height);
      }
    }
  } finally {
    if (filterSupported) ctx.filter = "none";
    ctx.globalCompositeOperation = "source-over";
    ctx.restore();
  }
}
