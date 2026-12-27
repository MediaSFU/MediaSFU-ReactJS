// translation-off-original-v1 (Dec 2026): when one speaker turned translation off, the client closed EVERY speaker's
// translated voice, and the other speakers' originals stayed paused. Only that speaker's voice may close, and only their
// original audio comes back. Run: node tests/translationOff.test.cjs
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

const { stopConsumingTranslationsOfSpeaker, translationsOfSpeaker, resumeOriginalProducer, stopConsumingTranslation } =
  load('src/consumers/translationConsumerSwitch.ts');
const { translationSpeakerOutputChanged } = load('src/producers/socketReceiveMethods/translationReceiveMethods.ts');

// Ama (mic-a) and Kofi (mic-k) are both heard in French; their originals are paused.
function room() {
  const log = [];
  const entry = (producerId, paused) => {
    const t = {
      producerId, serverConsumerTransportId: `srv-${producerId}`,
      consumer: { kind: 'audio', paused, track: { enabled: !paused }, close: () => log.push(`close ${producerId}`), resume() { this.paused = false; log.push(`resume ${producerId}`); } },
      consumerTransport: { close: () => log.push(`transport ${producerId}`) },
      socket_: { emit: (event, data, ack) => { log.push(`${event} ${data.serverConsumerId}`); ack?.({ resumed: true }); } },
    };
    return t;
  };
  const state = {
    log,
    transports: [entry('mic-a', true), entry('fr-a', false), entry('mic-k', true), entry('fr-k', false)],
    map: { 'mic-a': { fr: 'fr-a' }, 'mic-k': { fr: 'fr-k' } },
    owners: { 'mic-a': 'ama', 'mic-k': 'kofi' },
    active: new Set(['fr-a', 'fr-k']),
    elements: ['fr-a', 'fr-k'],
  };
  state.stop = (speakerId, originalProducerId) => stopConsumingTranslationsOfSpeaker({
    speakerId, originalProducerId, translationProducerMap: state.map, translationSpeakerIds: state.owners,
    updateTranslationProducerMap: (m) => { state.map = m; }, activeTranslationProducerIds: state.active,
    removeTranslationStream: (id) => { state.elements = state.elements.filter((e) => e !== id); },
    consumerTransports: state.transports, updateConsumerTransports: (t) => { state.transports = t; },
  });
  state.off = (data, listenerOverride = null) => translationSpeakerOutputChanged({
    data: { speakerName: 'Ama', inputLanguage: 'en', outputLanguage: null, enabled: false, ...data },
    stopConsumingTranslationForSpeaker: async (id) => { state.stop(id, data.originalProducerId); },
    pauseOriginalProducer: async (id) => { log.push(`pause ${id}`); },
    resumeOriginalProducer: (id) => resumeOriginalProducer({ originalProducerId: id, parameters: { consumerTransports: state.transports } }),
    listenerOverride,
  });
  return state;
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('one speaker off: their voice closes, their original resumes, the other translated voice is untouched', async () => {
  const r = room();
  await r.off({ speakerId: 'ama', originalProducerId: 'mic-a' });
  same(r.log, ['consumer-close srv-fr-a', 'close fr-a', 'transport fr-a', 'consumer-resume srv-mic-a', 'resume mic-a']);
  same(r.transports.map((t) => t.producerId), ['mic-a', 'mic-k', 'fr-k']);
  same(r.map, { 'mic-k': { fr: 'fr-k' } });
  same([...r.active], ['fr-k']);
  same(r.elements, ['fr-k']);
  assert.equal(r.transports.find((t) => t.producerId === 'mic-k').consumer.paused, true, 'Kofi stays translated');
});

test('the speaker is found by id alone when the message names no microphone', () => {
  const r = room();
  same(r.stop('kofi', null), ['mic-k']);
  same(r.transports.map((t) => t.producerId), ['mic-a', 'fr-a', 'mic-k']);
});

test('the voice already closed by the server: the original still resumes', async () => {
  const r = room();
  r.transports = r.transports.filter((t) => t.producerId !== 'fr-a');
  await r.off({ speakerId: 'ama', originalProducerId: 'mic-a' });
  same(r.log, ['consumer-resume srv-mic-a', 'resume mic-a']);
});

test('an unknown speaker closes nothing', () => {
  const r = room();
  same(r.stop('nobody', null), []);
  same(r.log, []);
});

test('a listener who had picked another language is not left with silence', async () => {
  const r = room();
  await r.off({ speakerId: 'ama', originalProducerId: 'mic-a' }, { speakerId: 'ama', wantOriginal: false, preferredLanguage: 'fr' });
  assert.ok(r.log.includes('resume mic-a'));
  assert.ok(!r.log.includes('pause mic-a'));
});

test('unsubscribing from one of two speakers in the same language closes that one', async () => {
  const r = room();
  const original = await stopConsumingTranslation({
    speakerId: 'kofi', language: 'fr', translationProducerMap: translationsOfSpeaker(r.map, r.owners, 'kofi'),
    parameters: { consumerTransports: r.transports, updateConsumerTransports: (t) => { r.transports = t; } },
  });
  assert.equal(original, 'mic-k');
  same(r.transports.map((t) => t.producerId), ['mic-a', 'fr-a', 'mic-k']);
});

test('both room components use the one-speaker stop and record who owns a microphone', () => {
  for (const file of ['src/components_modern/mediasfu_components/ModernMediasfuGeneric.tsx']) {
    const source = fs.readFileSync(path.resolve(root, file), 'utf8');
    assert.match(source, /stopConsumingTranslationForSpeaker: async \(speakerId: string\) => \{\s+stopTranslationsOfSpeaker\(speakerId, data\.originalProducerId\);/, file);
    assert.match(source, /const originals = stopTranslationsOfSpeaker\(data\.speakerId, data\.originalProducerId\);/, file);
    assert.match(source, /translationSpeakerIds\.current\[originalProducerId\] = speakerId;/, file);
    assert.doesNotMatch(source, /Object\.entries\(producerMapCurrent\)/, file);
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); } catch (error) { failed++; console.error(`not ok - ${name}\n${error.stack}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
