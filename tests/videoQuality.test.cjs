// The server accepts targetResolution/targetResolutionHost only as "QnHD", "sd", "hd",
// "fhd" or "qhd" (case-sensitive). "qnhd" makes room create fail with
// "Invalid value for targetResolutionHost". Run: node tests/videoQuality.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(relative) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const source = fs.readFileSync(file, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports, console,
    require: (name) => name.startsWith('.')
      ? load(path.relative(root, path.resolve(path.dirname(file), name + '.ts')))
      : require(name),
  }, { filename: file });
  return exports;
}

// Values built inside the vm context have other prototypes, so compare as JSON.
const same = (actual, expected, message) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), message);

const SERVER_TIERS = ['hd', 'sd', 'QnHD', 'fhd', 'qhd'];

// 1. Helper: any case in, server spelling out.
const {
  normalizeVideoQuality, videoQualityRank, withServerVideoQualities, VIDEO_QUALITY_ORDER,
} = load('src/methods/utils/producer/videoQuality.ts');
assert.equal(normalizeVideoQuality('qnhd'), 'QnHD');
assert.equal(normalizeVideoQuality('QNHD'), 'QnHD');
assert.equal(normalizeVideoQuality('QnHD'), 'QnHD');
assert.equal(normalizeVideoQuality('HD'), 'hd');
assert.equal(normalizeVideoQuality(' Fhd '), 'fhd');
assert.equal(normalizeVideoQuality('4k'), undefined);
assert.equal(normalizeVideoQuality(undefined), undefined);
assert.deepEqual([...VIDEO_QUALITY_ORDER], ['QnHD', 'sd', 'hd', 'fhd', 'qhd']);
for (const tier of VIDEO_QUALITY_ORDER) assert.ok(SERVER_TIERS.includes(tier), tier);
assert.equal(videoQualityRank('qnhd'), 0);
assert.equal(videoQualityRank('QnHD'), 0);
assert.equal(videoQualityRank('QHD'), 4);
assert.equal(videoQualityRank('nope'), -1);

const params = { type: 'conference', targetResolution: 'qnhd', targetResolutionHost: 'HD', mediaType: 'video' };
const sent = withServerVideoQualities(params);
same(sent, { type: 'conference', targetResolution: 'QnHD', targetResolutionHost: 'hd', mediaType: 'video' });
assert.equal(params.targetResolution, 'qnhd', 'input object is not changed');
assert.equal(withServerVideoQualities({ targetResolution: 'weird' }).targetResolution, 'weird');

// 2. Room updater: tier lookups match any case (QnHD=5 fps, quarter bitrate).
const { updateRoomParametersClient } = load('src/ProducerClient/producerClientEmits/updateRoomParametersClient.ts');
const preset = {
  encodings: [
    { rid: 'r0', maxBitrate: 200000, scaleResolutionDownBy: 4 },
    { rid: 'r1', maxBitrate: 400000, scaleResolutionDownBy: 2 },
    { rid: 'r2', maxBitrate: 800000 },
  ],
  codecOptions: { videoGoogleStartBitrate: 320 },
};
function roomUpdate(resolution) {
  const output = {};
  const errors = [];
  const target = {
    data: {
      rtpCapabilities: {}, capacity: 6, roomRecvIPs: [], secureCode: '',
      meetingRoomParams: {
        type: 'conference', itemPageLimit: 6, mediaType: 'video',
        targetResolution: resolution, targetResolutionHost: resolution,
        targetOrientation: 'landscape', targetOrientationHost: 'landscape',
      },
      recordingParams: { recordingVideoSupport: false },
    },
    hParams: preset, vParams: preset, islevel: '2', frameRate: 30, screenPageLimit: 4,
    showAlert: (alert) => errors.push(alert),
  };
  const parameters = new Proxy(target, {
    get: (object, key) => key in object ? object[key] :
      String(key).startsWith('update') ? (value) => { output[key] = value; } : undefined,
  });
  updateRoomParametersClient({ parameters });
  assert.equal(errors.length, 0, JSON.stringify(errors));
  return output;
}
// sd has no branch of its own: it keeps the room frame rate (30 here).
const expectedFrameRate = { QnHD: 5, sd: 30, hd: 15, fhd: 20 };
for (const [tier, fps] of Object.entries(expectedFrameRate)) {
  for (const spelling of [tier, tier.toLowerCase(), tier.toUpperCase()]) {
    assert.equal(roomUpdate(spelling).updateFrameRate, fps, `${spelling} -> ${fps} fps`);
  }
}
const lower = roomUpdate('qnhd');
const exact = roomUpdate('QnHD');
same(lower.updateVidCons, { width: { ideal: 320 }, height: { ideal: 180 } });
same(lower.updateVidCons, exact.updateVidCons);
same(lower.updateHParams.encodings.map((e) => e.maxBitrate), exact.updateHParams.encodings.map((e) => e.maxBitrate));
assert.ok(exact.updateHParams.encodings.every((e, i) => e.maxBitrate <= preset.encodings[i].maxBitrate * 0.25 + 1),
  'QnHD keeps a quarter of the preset bitrate');
assert.equal(roomUpdate('QHD').updateFrameRate, roomUpdate('qhd').updateFrameRate);

console.log('videoQuality tests passed');
