// captions-only-original-v1 (Dec 2026): in a room whose translation is captions only, listeners stopped hearing a speaker
// as soon as that speaker turned translation on, although no translated voice exists. An original is paused only while
// this listener has a translated voice of it. Run: node tests/translationCaptionsOnly.test.cjs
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
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports, console, setTimeout, Intl,
    require: (name) => (name.startsWith('.') ? load(path.relative(root, path.resolve(path.dirname(file), name + '.ts'))) : require(name)),
  }, { filename: file });
  return exports;
}
const same = (actual, expected, message) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), message);

const { connectRecvTransport } = load('src/consumers/connectRecvTransport.ts');
const translationSwitch = load('src/consumers/translationConsumerSwitch.ts');

// Ama speaks with translation to French on. `voice` is her translated voice, when this listener has one.
function room({ voice } = {}) {
  const log = [];
  const socket = { emit: (event, data, ack) => { log.push(event); if (event === 'consumer-resume') ack?.({ resumed: true }); } };
  const original = { kind: 'audio', paused: false, track: { enabled: true }, pause() { this.paused = true; } };
  const parameters = {
    consumerTransports: [{ producerId: 'mic-a', serverConsumerTransportId: 'srv-mic-a', consumer: original, socket_: socket }],
    updateConsumerTransports: () => {},
    participants: [{ name: 'ama', audioID: 'mic-a' }],
    speakerTranslationStates: new Map([['ama', { speakerId: 'ama', outputLanguage: 'fr', originalProducerId: 'mic-a', enabled: true }]]),
    translationProducerMap: voice ? { 'mic-a': { fr: voice } } : {},
    activeTranslationProducerIds: new Set(voice ? [voice] : []),
  };
  return { log, socket, original, parameters };
}

// The listener starts receiving Ama's microphone while her translation is already on (a late joiner).
async function receiveMicrophone(r) {
  const consumer = { kind: 'audio', paused: false, track: {}, pause() { this.paused = true; } };
  const parameters = { ...r.parameters, consumerTransports: [], device: { rtpCapabilities: {} }, consumerResume: async () => {} };
  parameters.getUpdatedAllParams = () => parameters;
  const answered = [];
  const nsock = { emit: (event, data, ack) => {
    r.log.push(event);
    if (event === 'consume') answered.push(ack({ params: { id: 'c1', producerId: 'mic-a', kind: 'audio', rtpParameters: {}, serverConsumerId: 'c1' } }));
    if (event === 'consumer-resume') answered.push(ack({ resumed: true }));
  } };
  await connectRecvTransport({ consumerTransport: { consume: async () => consumer }, remoteProducerId: 'mic-a', serverConsumerTransportId: 't1', nsock, parameters });
  for (let i = 0; i < answered.length; i++) await answered[i];
  await new Promise((resolve) => setTimeout(resolve, 5));
  return consumer;
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('late joiner, captions only: the microphone stays on', async () => {
  const r = room();
  const consumer = await receiveMicrophone(r);
  assert.equal(consumer.paused, false);
  same(r.log, ['consume', 'consumer-resume']);
});

test('late joiner, translated voice already here: the microphone is paused', async () => {
  const r = room({ voice: 'fr-a' });
  const consumer = await receiveMicrophone(r);
  assert.equal(consumer.paused, true);
  same(r.log, ['consume', 'consumer-resume', 'consumer-pause']);
});

test('translation turned on, captions only: the original keeps playing', async () => {
  const r = room();
  await translationSwitch.pauseOriginalIfTranslated({ originalProducerId: 'mic-a', speakerId: 'ama', parameters: r.parameters });
  assert.equal(r.original.paused, false);
  assert.equal(r.original.track.enabled, true);
  same(r.log, []);
});

test('translation turned on, translated voice here: the original is paused', async () => {
  const r = room({ voice: 'fr-a' });
  await translationSwitch.pauseOriginalIfTranslated({ originalProducerId: 'mic-a', speakerId: 'ama', parameters: r.parameters });
  assert.equal(r.original.paused, true);
  same(r.log, ['consumer-pause']);
});

test('a voice that has closed, or another speaker\'s voice, does not silence the original', async () => {
  const closed = room({ voice: 'fr-a' });
  closed.parameters.activeTranslationProducerIds.clear();
  const other = room();
  other.parameters.translationProducerMap = { 'mic-k': { fr: 'fr-k' } };
  other.parameters.activeTranslationProducerIds.add('fr-k');
  for (const r of [closed, other]) {
    await translationSwitch.pauseOriginalIfTranslated({ originalProducerId: 'mic-a', speakerId: 'ama', parameters: r.parameters });
    assert.equal(r.original.paused, false);
  }
});

test('both room components pause on a member update or a speaker change only through that rule', () => {
  for (const file of ['src/components_modern/mediasfu_components/ModernMediasfuGeneric.tsx']) {
    const source = fs.readFileSync(path.resolve(root, file), 'utf8');
    assert.doesNotMatch(source, /await pauseOriginalProducer\(\{\s+originalProducerId: participant\.translationOriginalProducerId/, file);
    assert.equal(source.match(/await pauseOriginalIfTranslated\(\{\s+originalProducerId: participant\.translationOriginalProducerId/g)?.length, 2, file);
    assert.match(source, /pauseOriginalProducer: async \(originalProducerId: string, speakerId: string\) => \{\s+await pauseOriginalIfTranslated\(/, file);
    // The voice is recorded before its original is paused, so an original that arrives in between is paused too.
    const start = source.slice(source.indexOf('startConsumingTranslation: async ('));
    assert.ok(start.indexOf('[language.toLowerCase()]: producerId') < start.indexOf('await signalNewConsumerTransport('), file);
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); } catch (error) { failed++; console.error(`not ok - ${name}\n  ${error.message.split('\n')[0]}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
