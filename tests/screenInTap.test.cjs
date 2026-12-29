// Safari, and every browser on an iPad or iPhone, opens the screen picker only directly in a tap. The picker comes first there, and
// nothing is sent before the server has said yes; everywhere else it stays as it was. Run: node tests/screenInTap.test.cjs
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
const fresh = () => { cache.clear(); return { ...load(path.join(src, 'consumers/requestScreenShare.ts')), ...load(path.join(src, 'consumers/startShareScreen.ts')) }; }; // a new page each time

// A browser that opens its picker only directly in a tap, and once per tap (Safari's own rule), or as Chrome does.
const browser = ({ agent, rule = true, refuseWishes = false }) => { const s = { tap: null, used: new WeakSet(), asked: [], stopped: 0, log: [] };
  const mediaDevices = { getDisplayMedia: async (options) => { s.asked.push(options); if (rule && (!s.tap || s.used.has(s.tap))) throw named('InvalidStateError'); if (s.tap) s.used.add(s.tap); if (refuseWishes && options.video !== true) throw named('OverconstrainedError'); s.log.push('picker'); return { getTracks: () => [{ stop: () => { s.stopped += 1; } }] }; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: agent, mediaDevices } }); return s; };
const named = (name) => Object.assign(new Error(name), { name });
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const page = (kit, b, { answer = true, after = 20, over = {} } = {}) => { const p = { alerts: [], sent: 0, shared: [], questions: 0 };
  const parameters = { onWeb: true, shared: false, screenAudioMode: 'off', targetResolution: 'fhd', mediaDevices: navigator.mediaDevices, startShareScreen: kit.startShareScreen, showAlert: ({ message }) => p.alerts.push(message), updateShared: (x) => p.shared.push(x),
    socket: { emit: (event, done) => { assert.equal(event, 'requestScreenShare'); p.questions += 1; if (answer !== null) setTimeout(() => { b.log.push('answer'); done({ allowScreenShare: answer }); }, after); } }, streamSuccessScreen: async () => { b.log.push('sent'); p.sent += 1; }, ...over };
  p.tap = async (ms = 120) => { b.tap = {}; setImmediate(() => { b.tap = null; }); await null; kit.requestScreenShare({ parameters }); await wait(ms); }; return p; };
const cases = {
  'iPad: one tap, the picker comes at once, sent only after the yes': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b); await p.tap(); assert.deepEqual(b.log, ['picker', 'answer', 'sent']); assert.deepEqual(p.alerts, []); assert.deepEqual(p.shared, [true]); assert.equal(b.asked[0].video.width, 1920); },
  'iPad, slow server: still one tap': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { after: 700 }); await p.tap(300); assert.equal(p.sent, 0); await wait(600); assert.equal(p.sent, 1); },
  'iPad, the server says no: nothing is sent, the picture is let go': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { answer: false }); await p.tap(); assert.equal(p.sent, 0); assert.equal(b.stopped, 1); assert.deepEqual(p.alerts, ['You are not allowed to share screen']); assert.deepEqual(p.shared, [false]); },
  'iPad, no answer at all: nothing is sent': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { answer: null }); const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 15000 ? 60 : ms, ...a); await p.tap(200); globalThis.setTimeout = real; assert.equal(p.sent, 0); assert.equal(b.stopped, 1); assert.equal(p.alerts.length, 1); },
  'iPad that refuses the wishes too: the next tap works': async (kit) => { const b = browser({ agent: IPAD, refuseWishes: true }), p = page(kit, b); await p.tap(); assert.deepEqual(p.alerts, ['Tap share once more']); assert.equal(p.sent, 0); await p.tap(); assert.equal(p.sent, 1); assert.deepEqual(b.asked.at(-1), { video: true }); },
  'another browser with the same rule: one message, the next tap works': async (kit) => { const b = browser({ agent: CHROME }), p = page(kit, b); await p.tap(); assert.deepEqual(p.alerts, ['Tap share once more']); assert.equal(p.sent, 0); await p.tap(); assert.equal(p.sent, 1); assert.equal(p.alerts.length, 1); },
  'a computer with Chrome: the server first, as before': async (kit) => { const b = browser({ agent: CHROME, rule: false }), p = page(kit, b); await p.tap(); assert.deepEqual(b.log, ['answer', 'picker', 'sent']); await p.tap(); assert.deepEqual(b.log.slice(3), ['answer', 'picker', 'sent']); },
  'Chrome, the server says no: no picker, as before': async (kit) => { const b = browser({ agent: CHROME, rule: false }), p = page(kit, b, { answer: false }); await p.tap(); assert.deepEqual(b.log, ['answer']); },
  "an app's own start function: called after the yes, as before": async (kit) => { let called = 0; const b = browser({ agent: IPAD }), p = page(kit, b, { over: { startShareScreen: async () => { called += 1; b.log.push('own start'); } } }); await p.tap(); assert.deepEqual(b.log, ['answer', 'own start']); },
};
(async () => { let bad = 0; const log = console.log; for (const [name, run] of Object.entries(cases)) { try { await run(fresh()); log('ok  ', name); } catch (error) { bad += 1; log('FAIL', name, '-', error.message.split('\n').slice(0, 3).join(' ')); } } process.exit(bad ? 1 : 0); })();
