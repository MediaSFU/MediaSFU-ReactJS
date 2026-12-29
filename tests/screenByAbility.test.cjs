// Screen sharing depends on what the browser can do: a clear message where it has no picker, one more try where the browser's own
// picker refuses our wishes for the picture, and VP9 only where it can be sent. Run: node tests/screenByAbility.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const cache = new Map();
/** The kit's own source, one file after the other; `navigator` is looked up when the function runs. */
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {}; cache.set(file, exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  new Function('exports', 'require', code)(exports, (name) => { if (!name.startsWith('.')) return require(name); const target = path.resolve(path.dirname(file), name), found = ['.ts', '.tsx'].map((end) => target + end).find(fs.existsSync); return found ? load(found) : {}; });
  return exports;
}
const src = process.env.SRC || path.resolve(__dirname, '../src');
const fresh = () => { cache.clear(); return load(path.join(src, 'consumers/startShareScreen.ts')); }; // a new page each time
const { connectSendTransportScreen } = load(path.join(src, 'consumers/connectSendTransportScreen.ts'));
const refuse = (name) => Object.assign(new Error(name), { name });
const share = async ({ answers = [], own = true, given = true, ...more } = {}) => {
  const seen = { asked: [], alerts: [], streams: [], shared: [] };
  const devices = answers === null ? {} : { getDisplayMedia: async (options) => { seen.asked.push(options); const answer = answers[seen.asked.length - 1]; if (answer instanceof Error) throw answer; return answer ?? 'stream'; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'test', mediaDevices: own ? devices : { other: true } } });
  await fresh().startShareScreen({ parameters: { shared: false, onWeb: true, targetWidth: 1920, targetHeight: 1080, ...(given ? { mediaDevices: devices } : {}), screenAudioMode: 'off',
    showAlert: ({ message }) => seen.alerts.push(message), updateShared: (value) => seen.shared.push(value), streamSuccessScreen: async ({ stream }) => { seen.streams.push(stream); }, ...more } });
  return seen;
};
const WISHES = { video: { width: 1920, height: 1080, frameRate: 30 }, audio: false };
const codecs = (...names) => ({ codecs: names.map((name) => ({ kind: 'video', mimeType: `video/${name}` })) });
const produce = async (device, onWeb) => { let made; const producerTransport = { produce: async (options) => { made = options; return { id: 'p' }; } };
  const parameters = { device, onWeb, screenParams: {}, producerTransport, updateScreenProducer() {}, updateProducerTransport() {} }; parameters.getUpdatedAllParams = () => parameters;
  await connectSendTransportScreen({ stream: { getVideoTracks: () => [{}] }, parameters, targetOption: 'remote' }); return made.codec?.mimeType; };
const cases = {
  'a computer: asked once, with the same wishes as before': async () => { const s = await share(); assert.deepEqual(s, { asked: [WISHES], alerts: [], streams: ['stream'], shared: [true] }); },
  'no picker: a clear message, nothing is shared': async () => { const s = await share({ answers: null }); assert.deepEqual(s.shared, [false]); assert.deepEqual(s.alerts, ["This browser can't share the screen. Update it, or share from a computer."]); },
  'an app that hands over no mediaDevices: the browser is asked': async () => { const s = await share({ given: false }); assert.deepEqual(s.streams, ['stream']); },
  ...Object.fromEntries(['OverconstrainedError', 'TypeError', 'NotSupportedError'].map((name) => [`${name}: one more try without wishes`, async () => { const s = await share({ answers: [refuse(name)] }); assert.deepEqual(s.asked, [WISHES, { video: true }]); assert.deepEqual([s.streams, s.alerts, s.shared], [['stream'], [], [true]]); }])),
  'refused twice: one message, no third try': async () => { const s = await share({ answers: [refuse('OverconstrainedError'), refuse('OverconstrainedError'), 'late'] }); assert.equal(s.asked.length, 2); assert.equal(s.alerts.length, 1); assert.deepEqual(s.shared, [false]); },
  ...Object.fromEntries(['NotAllowedError', 'InvalidStateError', 'AbortError'].map((name) => [`${name}: the answer counts, no second picker`, async () => { const s = await share({ answers: [refuse(name)] }); assert.equal(s.asked.length, 1); assert.equal(s.alerts.length, 1); assert.deepEqual(s.shared, [false]); }])),
  "an app's own picker is not asked twice": async () => { const s = await share({ own: false, answers: [refuse('TypeError')] }); assert.equal(s.asked.length, 1); },
  'VP9 where it can be sent': async () => assert.equal(await produce({ rtpCapabilities: codecs('VP8', 'VP9'), sendRtpCapabilities: codecs('VP8', 'VP9') }, true), 'video/VP9'),
  'VP9 only received: the library chooses': async () => assert.equal(await produce({ rtpCapabilities: codecs('VP8', 'VP9'), sendRtpCapabilities: codecs('VP8', 'H264') }, true), undefined),
  'an older library without the list: as before': async () => assert.equal(await produce({ rtpCapabilities: codecs('VP8', 'VP9') }, true), 'video/VP9'),
  'a phone app: as before': async () => assert.equal(await produce({ rtpCapabilities: codecs('VP9'), sendRtpCapabilities: codecs('VP8') }, false), 'video/VP9'),
};
(async () => { let bad = 0; const log = console.log; for (const [name, run] of Object.entries(cases)) { try { await run(); log('ok  ', name); } catch (error) { bad += 1; log('FAIL', name, '-', error.message.split('\n').slice(0, 2).join(' ')); } } process.exit(bad ? 1 : 0); })();
