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
const browser = ({ agent, rule = true, refuseWishes = false, choosing = 0, cancel = false }) => { const s = { tap: null, used: new WeakSet(), asked: [], stopped: 0, log: [] };
  const mediaDevices = { getDisplayMedia: async (options) => { s.asked.push(options); if (rule && (!s.tap || s.used.has(s.tap))) throw named('InvalidStateError'); if (s.tap) s.used.add(s.tap); if (refuseWishes && options.video !== true) throw named('OverconstrainedError'); if (choosing) await wait(choosing); if (cancel && s.asked.length === 1) throw named('NotAllowedError'); s.log.push('picker'); return { getTracks: () => [{ stop: () => { s.stopped += 1; } }] }; } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: agent, mediaDevices } }); return s; };
const named = (name) => Object.assign(new Error(name), { name });
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const page = (kit, b, { answer = true, after = 20, over = {} } = {}) => { const p = { alerts: [], sent: 0, shared: [], questions: 0, gone: [] };
  const parameters = { onWeb: true, shared: false, screenAudioMode: 'off', targetResolution: 'fhd', mediaDevices: navigator.mediaDevices, startShareScreen: kit.startShareScreen, showAlert: ({ message }) => p.alerts.push(message), updateShared: (x) => p.shared.push(x),
    roomName: 'one', islevel: '1', screenshareSetting: 'allow', getUpdatedAllParams: () => { p.broken?.(); return { ...parameters, ...p.now }; },
    socket: { connected: true, once: (event, f) => { p.gone.push(f); }, off: () => {}, emit: (event, done) => { assert.equal(event, 'requestScreenShare'); p.questions += 1; if (answer !== null) setTimeout(() => { b.log.push('answer'); done({ allowScreenShare: answer }); }, after); } }, streamSuccessScreen: async () => { b.log.push('sent'); p.sent += 1; }, ...over };
  p.change = (more) => Object.assign(parameters, more);
  p.leave = (more = {}) => { parameters.socket.connected = false; p.now = more; p.gone.forEach((f) => f()); };
  p.tap = async (ms = 120) => { b.tap = {}; setImmediate(() => { b.tap = null; }); await null; kit.requestScreenShare({ parameters }); await wait(ms); }; return p; };
const cases = {
  'iPad: one tap, the picker comes at once, sent only after the yes': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b); await p.tap(); assert.deepEqual(b.log, ['picker', 'answer', 'sent']); assert.deepEqual(p.alerts, []); assert.deepEqual(p.shared, [true]); assert.equal(b.asked[0].video.width, 1920); },
  'iPad, slow server: still one tap': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { after: 700 }); await p.tap(300); assert.equal(p.sent, 0); await wait(600); assert.equal(p.sent, 1); },
  'iPad, the server says no: nothing is sent, the picture is let go': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { answer: false }); await p.tap(); assert.equal(p.sent, 0); assert.equal(b.stopped, 1); assert.deepEqual(p.alerts, ['You are not allowed to share screen']); assert.deepEqual(p.shared, [false]); },
  'iPad, no answer at all: nothing is sent': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { answer: null }); const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 15000 ? 60 : ms, ...a); await p.tap(200); globalThis.setTimeout = real; assert.equal(p.sent, 0); assert.equal(b.stopped, 1); assert.equal(p.alerts.length, 1); },
  'iPad that refuses the wishes too: the next tap works': async (kit) => { const b = browser({ agent: IPAD, refuseWishes: true }), p = page(kit, b); await p.tap(); assert.deepEqual(p.alerts, ['Tap share once more']); assert.equal(p.sent, 0); await p.tap(); assert.equal(p.sent, 1); assert.deepEqual(b.asked.at(-1), { video: true }); },
  'another browser with the same rule: one message, the next tap works': async (kit) => { const b = browser({ agent: CHROME }), p = page(kit, b); await p.tap(); assert.deepEqual(p.alerts, ['Tap share once more']); assert.equal(p.sent, 0); await p.tap(); assert.equal(p.sent, 1); assert.equal(p.alerts.length, 1); },
  // While the picker is open or the answer is on its way
  'left while the picker is open: let go, not even asked, nothing said or changed': async (kit) => { const b = browser({ agent: IPAD, choosing: 80 }), p = page(kit, b); p.tap(20); await wait(30); p.leave(); await wait(200); assert.deepEqual([p.sent, b.stopped, p.questions, p.alerts, p.shared], [0, 1, 0, [], []]); },
  'left while the answer is on its way: let go at once, nothing said or changed': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { after: 400 }); await p.tap(40); assert.equal(p.questions, 1); p.leave(); await wait(30); assert.equal(b.stopped, 1); await wait(500); assert.deepEqual([p.sent, p.alerts, p.shared], [0, [], []]); },
  'already in another room on the same page: never sent there': async (kit) => { for (const [choosing, at] of [[80, 30], [0, 40]]) { const b = browser({ agent: IPAD, choosing }), p = page(kit, b, { after: 150 }); p.tap(at); await wait(at); p.now = { roomName: 'two', socket: { connected: true } }; await wait(400); assert.deepEqual([p.sent, b.stopped, p.shared], [0, 1, []]); } },
  'the picker is closed after the change to another room: nothing changes there': async (kit) => { const b = browser({ agent: IPAD, choosing: 60, cancel: true }), p = page(kit, b); p.tap(20); await wait(30); p.now = { roomName: 'two', socket: { connected: true } }; await wait(200); assert.deepEqual([p.sent, p.shared, p.alerts], [0, [], []]); },
  "the page's own object changes in place: the room of the tap counts": async (kit) => { const b = browser({ agent: IPAD, choosing: 60 }), p = page(kit, b); p.tap(20); await wait(30); p.change({ roomName: 'two' }); await wait(200); assert.deepEqual([p.sent, b.stopped, p.questions], [0, 1, 0]); },
  'something breaks before sending: the picture is let go': async (kit) => { const b = browser({ agent: IPAD, choosing: 60 }), p = page(kit, b); p.tap(20); await wait(30); let n = 0; p.change({ getUpdatedAllParams: undefined }); p.broken = () => { n += 1; if (n === 1) throw new Error('made up'); }; await wait(200); assert.deepEqual([p.sent, b.stopped], [0, 1]); },
  'the host forbids it meanwhile': async (kit) => { for (const now of [{ screenshareSetting: 'disallow' }, { screenshareSetting: 'approval' }, { adminRestrictSetting: true }, { whiteboardStarted: true }, { breakOutRoomStarted: true }]) { const b = browser({ agent: IPAD, choosing: 60 }), p = page(kit, b); p.tap(20); await wait(30); p.now = now; await wait(200); assert.deepEqual([p.sent, b.stopped, p.alerts], [0, 1, ['You are not allowed to share screen']], JSON.stringify(now)); } },
  'the host is not stopped by their own rule': async (kit) => { const b = browser({ agent: IPAD, choosing: 60 }), p = page(kit, b, { over: { islevel: '2' } }); p.tap(20); await wait(30); p.now = { screenshareSetting: 'disallow' }; await wait(200); assert.equal(p.sent, 1); },
  'somebody else began meanwhile: the room is asked after the choice': async (kit) => { const b = browser({ agent: IPAD, choosing: 80 }), p = page(kit, b); p.tap(20); await wait(40); assert.equal(p.questions, 0); await wait(200); assert.equal(p.questions, 1); assert.equal(p.sent, 1); },
  'the picker is closed: the room was not asked, the button goes back, the next tap works': async (kit) => { const b = browser({ agent: IPAD, cancel: true }), p = page(kit, b); await p.tap(); assert.deepEqual([p.sent, p.questions, p.shared, p.alerts.length], [0, 0, [false], 1]); await p.tap(); assert.deepEqual([p.sent, p.shared], [1, [false, true]]); },
  'a second tap while the first is running: one picker, one screen': async (kit) => { const b = browser({ agent: IPAD, choosing: 60 }), p = page(kit, b, { after: 150 }); p.tap(10); await wait(20); await p.tap(60); await p.tap(400); assert.deepEqual([b.asked.length, p.questions, p.sent, b.stopped], [1, 1, 1, 0]); },
  'the yes comes after the 15 seconds: not sent, the next tap works': async (kit) => { const b = browser({ agent: IPAD }), p = page(kit, b, { after: 200 }); const real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 15000 ? 60 : ms, ...a); await p.tap(400); globalThis.setTimeout = real; assert.deepEqual([p.sent, b.stopped, p.alerts], [0, 1, ['Could not share screen, check and retry']]); await p.tap(400); assert.equal(p.sent, 1); },
  'a computer with Chrome: the server first, as before': async (kit) => { const b = browser({ agent: CHROME, rule: false }), p = page(kit, b); await p.tap(); assert.deepEqual(b.log, ['answer', 'picker', 'sent']); await p.tap(); assert.deepEqual(b.log.slice(3), ['answer', 'picker', 'sent']); },
  'Chrome, the server says no: no picker, as before': async (kit) => { const b = browser({ agent: CHROME, rule: false }), p = page(kit, b, { answer: false }); await p.tap(); assert.deepEqual(b.log, ['answer']); },
  "an app's own start function: called after the yes, as before": async (kit) => { let called = 0; const b = browser({ agent: IPAD }), p = page(kit, b, { over: { startShareScreen: async () => { called += 1; b.log.push('own start'); } } }); await p.tap(); assert.deepEqual(b.log, ['answer', 'own start']); },
};
(async () => { let bad = 0; const log = console.log; for (const [name, run] of Object.entries(cases)) { try { await run(fresh()); log('ok  ', name); } catch (error) { bad += 1; log('FAIL', name, '-', error.message.split('\n').slice(0, 3).join(' ')); } } process.exit(bad ? 1 : 0); })();
