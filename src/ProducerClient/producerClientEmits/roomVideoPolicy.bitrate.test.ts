import { cameraBitrateFactor, scaleCameraBitrates } from './roomVideoPolicy';

// Camera bitrate per tier, set by MediaSFU (not an app option). Must match the media server tables
// (DSFU2/mediasoup/incomingBitrateCap.cjs, guest column).
const TOP = { QnHD: 100000, sd: 450000, hd: 1800000, fhd: 2400000, qhd: 8000000 } as const;

const preset = () => ({
  encodings: [{ maxBitrate: 200000 }, { maxBitrate: 400000 }, { maxBitrate: 800000 }],
  codecOptions: { videoGoogleStartBitrate: 320 },
});

test('each tier scales the 800k preset to the MediaSFU table', () => {
  for (const [tier, top] of Object.entries(TOP)) {
    expect(scaleCameraBitrates(preset(), cameraBitrateFactor(tier)).encodings[2].maxBitrate).toBe(top);
  }
});

test('the factor takes no profile and unknown tiers scale like SD', () => {
  expect(cameraBitrateFactor.length).toBe(1);
  expect(cameraBitrateFactor('unknown')).toBe(cameraBitrateFactor('sd'));
  expect(cameraBitrateFactor(undefined)).toBe(cameraBitrateFactor('sd'));
});

test('the start bitrate shrinks with the ladder but never grows', () => {
  expect(scaleCameraBitrates(preset(), cameraBitrateFactor('sd')).codecOptions.videoGoogleStartBitrate).toBe(180);
  expect(scaleCameraBitrates(preset(), cameraBitrateFactor('hd')).codecOptions.videoGoogleStartBitrate).toBe(320);
});
