import { isAndroidChrome, withPreferredCameraCodec } from './cameraCodec';

const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 15; V2503) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const DESKTOP_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

const h264 = { kind: 'video', mimeType: 'video/H264' };
const vp8 = { kind: 'video', mimeType: 'video/VP8' };
const device = { rtpCapabilities: { codecs: [{ kind: 'audio', mimeType: 'audio/opus' }, h264, vp8] } };
const params = () => ({ encodings: [{ maxBitrate: 1000000 }] });

test('Android Chrome is detected; other platforms are not', () => {
  expect(isAndroidChrome(ANDROID_CHROME)).toBe(true);
  for (const ua of [ANDROID_FIREFOX, WINDOWS_EDGE, IPHONE_SAFARI, DESKTOP_CHROME]) expect(isAndroidChrome(ua)).toBe(false);
});

test('Android Chrome sends the camera as VP8', () => {
  const out: any = withPreferredCameraCodec(params(), device, ANDROID_CHROME);
  expect(out.codec).toBe(vp8);
  expect(out.encodings).toEqual(params().encodings);
});

test('every other platform keeps the server default (H264 first)', () => {
  for (const ua of [ANDROID_FIREFOX, WINDOWS_EDGE, IPHONE_SAFARI, DESKTOP_CHROME]) {
    const input = params();
    expect(withPreferredCameraCodec(input, device, ua)).toBe(input);
  }
});

test('an explicit codec wins, and a server without VP8 changes nothing', () => {
  const explicit = { ...params(), codec: h264 };
  expect(withPreferredCameraCodec(explicit, device, ANDROID_CHROME)).toBe(explicit);
  const input = params();
  expect(withPreferredCameraCodec(input, { rtpCapabilities: { codecs: [h264] } }, ANDROID_CHROME)).toBe(input);
  expect(withPreferredCameraCodec(input, null, ANDROID_CHROME)).toBe(input);
});
