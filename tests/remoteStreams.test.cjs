// Raw sound for apps that record or measure: every remote microphone is listed, also without a picture.
// Run: node tests/remoteStreams.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const file = path.join(__dirname, '../src/methods/utils/headless/getMediaStreams.ts');
const module_ = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(module_, module_.exports, () => ({}));
const { getRemoteAudioStreams, getRemoteVideoStreams } = module_.exports;
const stream = (...kinds) => ({ id: kinds.join('+'), getTracks: () => kinds.map((kind) => ({ kind, readyState: 'live', enabled: true })) });
const ended = { id: 'ended', getTracks: () => [{ kind: 'audio', readyState: 'ended' }] };
const ids = (list) => list.map((one) => one.producerId).join(' ');
const parameters = {
  allAudioStreams: [{ producerId: 'ama-mic', stream: stream('audio') }, { producerId: 'ben-mic', stream: stream('audio', 'video') }, { producerId: 'ama-mic', stream: stream('audio') }, { producerId: 'gone', stream: ended }],
  oldAllStreams: [{ producerId: 'host-cam', stream: stream('video') }],
  allVideoStreams: [{ producerId: 'youyou', stream: stream('video') }, { producerId: 'ama-cam', stream: stream('video') }, { producerId: 'only-sound', stream: stream('audio') }],
};
assert.equal(ids(getRemoteAudioStreams({ parameters })), 'ama-mic ben-mic');
assert.equal(ids(getRemoteVideoStreams({ parameters })), 'host-cam ama-cam');
assert.equal(getRemoteAudioStreams({ parameters: {} }).length, 0);

// In a room: only what the page itself plays.
const sound = (producerId, consumer = {}) => ({ producerId, consumer: { kind: 'audio', paused: false, closed: false, ...consumer } });
const room = {
  member: 'me',
  participants: [{ name: 'me', audioID: 'me-mic' }, { name: 'ama', audioID: 'ama-mic' }, { name: 'ben', audioID: '' }, { name: 'kofi', audioID: 'kofi-mic' }, { name: 'esi', audioID: 'esi-mic' }],
  allAudioStreams: ['me-mic', 'ama-mic', 'ben-mic', 'kofi-mic', 'kofi-fr', 'esi-mic', 'left-mic', 'new-mic'].map((producerId) => ({ producerId, stream: { ...stream('audio'), id: producerId } })),
  audStreamNames: [{ producerId: 'ben-mic', name: 'ben' }],
  consumerTransports: [
    sound('ama-mic'),
    sound('ben-mic'), // muted: no sound id, but the name is kept
    sound('kofi-mic'), sound('kofi-fr'), // translated: the voice plays in place of the original
    sound('esi-mic', { paused: true }), // another breakout room, or silenced by this listener
    sound('new-mic'), // nobody known yet
  ],
  translationProducerMap: { 'kofi-mic': { fr: 'kofi-fr' } }, activeTranslationProducerIds: new Set(['kofi-fr']),
};
const list = () => getRemoteAudioStreams({ parameters: room });
assert.equal(ids(list()), 'ama-mic ben-mic kofi-fr new-mic');
assert.deepEqual(list().map((one) => one.name), ['ama', 'ben', '', '']);
room.consumerTransports[3].consumer.paused = true; // the listener goes back to the original
assert.equal(ids(list()), 'ama-mic ben-mic kofi-mic new-mic');
room.consumerTransports[3].consumer.closed = true; // the translation ended
assert.equal(ids(list()), 'ama-mic ben-mic kofi-mic new-mic');
room.consumerTransports[0].consumer.closed = true; // ama has left
assert.equal(ids(list()), 'ben-mic kofi-mic new-mic');
console.log('remote streams: ok');
