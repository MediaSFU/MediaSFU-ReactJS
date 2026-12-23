/**
 * Camera codec choice for the platform the SDK runs on.
 *
 * The media server lists H264 first, so without a choice the browser sends H264.
 * Chrome on Android encodes H264 in hardware, and some phones' encoders send
 * streams that other browsers show blocky or frozen even with no packet loss
 * (seen Dec 19 2026 on an Android phone watched from Edge on Windows). On Android
 * Chrome the camera therefore sends VP8 when the server offers it. Every other
 * platform keeps the server's default. An explicit `codec` in the video
 * parameters always wins.
 */
export function isAndroidChrome(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  return /Android/i.test(ua) && /Chrome\/\d+/.test(ua) && !/Firefox|FxiOS/i.test(ua);
}

export function withPreferredCameraCodec<T extends object | undefined | null>(
  videoParams: T,
  device: { rtpCapabilities?: { codecs?: Array<{ kind?: string; mimeType?: string }> } } | null | undefined,
  userAgent?: string,
): T {
  if (!videoParams || (videoParams as any).codec) return videoParams;
  if (!isAndroidChrome(userAgent)) return videoParams;
  const vp8 = device?.rtpCapabilities?.codecs?.find(
    (codec) => codec?.kind !== 'audio' && String(codec?.mimeType || '').toLowerCase() === 'video/vp8',
  );
  return vp8 ? ({ ...(videoParams as object), codec: vp8 } as T) : videoParams;
}
