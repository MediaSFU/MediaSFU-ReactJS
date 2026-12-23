// mediless-occupied-v1 (Nov 2026): a room with people but no audio or video for 15 minutes gets a server warning to
// every member, then the server ends it 5 minutes later. `meetingTimeRemaining` carries `reason: "mediless-occupied"`,
// and the alert shows in every event type, chat included. Without a reason the booked-duration countdown is unchanged.
// Run: node tests/medialessWarning.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

function load(relative) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.resolve(root, relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const module = { exports: {} };
  vm.runInNewContext(outputText, { module, exports: module.exports, require });
  return module.exports;
}

const { meetingTimeRemaining } = load('src/producers/socketReceiveMethods/meetingTimeRemaining.ts');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
function collect() {
  const alerts = [];
  return { alerts, showAlert: (a) => alerts.push({ ...a }) };
}

test('mediless warning shows in every event type, chat included', async () => {
  for (const eventType of ['chat', 'conference', 'webinar', 'broadcast']) {
    const { alerts, showAlert } = collect();
    await meetingTimeRemaining({ timeRemaining: 300000, showAlert, eventType, reason: 'mediless-occupied' });
    assert.equal(alerts.length, 1, eventType);
    assert.equal(alerts[0].message, 'This room ends in 5:00 unless someone shares audio or video.');
    assert.equal(alerts[0].type, 'danger');
  }
});

test('later ticks show the time left', async () => {
  const { alerts, showAlert } = collect();
  await meetingTimeRemaining({ timeRemaining: 185000, showAlert, eventType: 'chat', reason: 'mediless-occupied' });
  assert.equal(alerts[0].message, 'This room ends in 3:05 unless someone shares audio or video.');
});

test('no reason: the booked-duration countdown as before, none for chat', async () => {
  const a = collect();
  await meetingTimeRemaining({ timeRemaining: 450000, showAlert: a.showAlert, eventType: 'conference' });
  assert.deepEqual(a.alerts, [{ message: 'The event will end in 7:30 minutes.', type: 'success', duration: 3000 }]);
  const b = collect();
  await meetingTimeRemaining({ timeRemaining: 450000, showAlert: b.showAlert, eventType: 'chat' });
  assert.equal(b.alerts.length, 0);
});

test('every room component passes the payload reason through', () => {
  const files = [
    'src/components/mediasfuComponents/MediasfuGeneric.tsx',
    'src/components/mediasfuComponents/MediasfuBroadcast.tsx',
    'src/components/mediasfuComponents/MediasfuChat.tsx',
    'src/components/mediasfuComponents/MediasfuConference.tsx',
    'src/components/mediasfuComponents/MediasfuWebinar.tsx',
    'src/components_modern/mediasfu_components/ModernMediasfuGeneric.tsx',
  ];
  for (const f of files) {
    const src = fs.readFileSync(path.resolve(root, f), 'utf8');
    const at = src.indexOf('"meetingTimeRemaining"');
    assert.ok(at > 0, f);
    const block = src.slice(at, at + 400);
    assert.match(block, /async \(\{ timeRemaining, reason \}/, f);
    assert.match(block, /timeRemaining,\s+reason,/, f);
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); } catch (error) { failed++; console.error(`not ok - ${name}\n`, error); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
