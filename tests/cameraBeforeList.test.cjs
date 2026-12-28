// A camera or a shared screen can arrive before the list of participants that names its owner. It appears as soon as the
// list does. Plays the kit's own functions. Run: node tests/cameraBeforeList.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '../src');
const cache = new Map();
const nothing = () => new Proxy(function () {}, { get: (_t, key) => (key === '__esModule' ? true : key === Symbol.toPrimitive ? () => '' : key === 'then' ? undefined : nothing()), apply: () => nothing(), construct: () => nothing() });
const OWN = /(connectRecvTransport|consumerResume|waitingPictures|allMembers|allMembersRest|breakoutRoomUpdated|processConsumerTransports|resumeVoicesAfterGroups|soundOwner|sessionExtras)$/;
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const module = { exports: {} };
  cache.set(file, module.exports);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, console: { ...console, log() {} }, setTimeout, clearTimeout, MediaStream: class { constructor(tracks) { this.tracks = tracks; } getTracks() { return this.tracks; } },
    require: (name) => { const base = path.resolve(path.dirname(file), name), at = ['.ts', '.tsx'].map((end) => base + end).find((one) => fs.existsSync(one)); return name.startsWith('.') && at && OWN.test(base) ? load(at) : nothing(); } });
  return module.exports;
}
const { connectRecvTransport } = load(path.join(root, 'consumers/connectRecvTransport.ts'));
const { consumerResume } = load(path.join(root, 'consumers/consumerResume.tsx'));
const { allMembers } = load(path.join(root, 'producers/socketReceiveMethods/allMembers.ts'));
const { allMembersRest } = load(path.join(root, 'producers/socketReceiveMethods/allMembersRest.ts'));
const { breakoutRoomUpdated } = load(path.join(root, 'methods/breakoutRoomsMethods/breakoutRoomUpdated.ts'));
const { processConsumerTransports } = load(path.join(root, 'consumers/processConsumerTransports.ts'));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** `me` watches; ids: whose camera or screen the list names. */
function room({ viewer = '1' } = {}) {
  const person = (name, islevel, ids) => ({ id: `id-${name}`, name, islevel, isAdmin: islevel === '2', isHost: islevel === '2', muted: true, audioID: '', videoID: ids[name] || '', ScreenID: ids[`${name}-screen`] || '', ScreenOn: !!ids[`${name}-screen`], isBanned: false, isSuspended: false });
  const people = (ids = {}, gone = []) => [person('host', '2', ids), person('ama', '1', ids), person('ben', '1', ids), person('me', viewer, ids)].filter((one) => !gone.includes(one.name));
  let slow = 0;
  const p = {
    participants: people(), participantsAll: [], allVideoStreams: [], allAudioStreams: [], oldAllStreams: [], streamNames: [], audStreamNames: [], audioOnlyStreams: [], remoteScreenStream: [], dispActiveNames: [], requestList: [], waitingRoomList: [], coHostResponsibility: [], coHost: '',
    member: 'me', islevel: viewer, eventType: 'conference', meetingDisplayType: 'media', screenId: '', hostLabel: 'Host', shared: false, shareScreenStarted: false, lock_screen: false, firstAll: false, first_round: false, membersReceived: true, roomRecvIPs: ['x'], consumerTransports: [], socket: { emit() {} }, device: {},
  };
  const calls = ['reorderStreams', 'prepopulateUserMedia', 'onScreenChanges', 'sleep', 'connectIps', 'connectLocalIps', 'rePort', 'getVideos'];
  let bag;
  const read = (now, key) => {
    if (key === 'getUpdatedAllParams') return () => bag();
    if (key === 'consumerResume') return async (options) => { if (slow) await wait(slow); return consumerResume(options); };
    if (key in now) return now[key];
    if (typeof key === 'string' && key.startsWith('update')) return (value) => { p[key[6].toLowerCase() + key.slice(7)] = value; };
    return calls.includes(key) ? async () => [] : undefined;
  };
  bag = () => { const now = { ...p }; return new Proxy(now, { get: read, ownKeys: () => [...Reflect.ownKeys(now)], has: (_t, key) => key in now }); }; // like the page: the values of this moment
  return {
    p,
    slowly: (ms) => { slow = ms; },
    picture: async (id) => {
      const consumer = { kind: 'video', closed: false, paused: false, track: { kind: 'video', id }, appData: {} };
      const nsock = { emit: (event, _data, ack) => (event === 'consume' ? ack({ params: { id: `t-${id}`, producerId: id, kind: 'video', rtpParameters: {}, serverConsumerId: `t-${id}` } }) : ack?.({ resumed: true })) };
      const done = connectRecvTransport({ consumerTransport: { consume: async () => consumer }, remoteProducerId: id, serverConsumerTransportId: `t-${id}`, nsock, parameters: bag() });
      if (!slow) { await done; await wait(5); }
      return consumer;
    },
    list: async (ids, { gone = [], rest = viewer !== '2' } = {}) => { // the host gets allMembers, the others allMembersRest
      const members = people(ids, gone), common = { members, settings: ['allow', 'allow', 'allow', 'allow'], coHoste: '', coHostRes: [], parameters: bag(), consume_sockets: [], apiUserName: '', apiKey: '', apiToken: '' };
      await (rest ? allMembersRest(common) : allMembers({ ...common, requests: [], requestss: [] }));
      await wait(5);
    },
    groups: async (ids) => { await breakoutRoomUpdated({ data: { status: 'started', breakoutRooms: [[{ name: 'ama' }]], members: people(ids) }, parameters: bag() }); await wait(5); },
    off: (id) => { p.consumerTransports.filter((one) => one.producerId === id).forEach((one) => { one.consumer.closed = true; }); p.consumerTransports = p.consumerTransports.filter((one) => one.producerId !== id); },
    cameras: () => [...p.allVideoStreams, ...p.oldAllStreams].map((one) => one.producerId).sort().join(' '),
    screen: () => p.remoteScreenStream.map((one) => one.producerId).join(' '),
  };
}

const cases = {
  'the list first, as usual': async (viewer) => { const r = room({ viewer }); await r.list({ ama: 'ama-1' }); await r.picture('ama-1'); await r.list({ ama: 'ama-1' }); assert.equal(r.cameras(), 'ama-1'); },
  'the camera first, then the list': async (viewer) => { const r = room({ viewer }); await r.picture('ama-1'); assert.equal(r.cameras(), ''); await r.list({}); assert.equal(r.cameras(), '', 'a list without its id'); await r.list({ ama: 'ama-1' }); assert.equal(r.cameras(), 'ama-1'); await r.list({ ama: 'ama-1' }); assert.equal(r.cameras(), 'ama-1', 'only once'); },
  "the host's camera first": async (viewer) => { if (viewer === '2') return; const r = room({ viewer }); await r.picture('host-1'); await r.list({ host: 'host-1' }); assert.equal(r.cameras(), 'host-1'); },
  'two cameras wait': async (viewer) => { const r = room({ viewer }); await r.picture('ama-1'); await r.picture('ben-1'); await r.list({ ben: 'ben-1' }); assert.equal(r.cameras(), 'ben-1'); await r.list({ ama: 'ama-1', ben: 'ben-1' }); assert.equal(r.cameras(), 'ama-1 ben-1'); },
  'two lists at the same moment: shown once': async (viewer) => { const r = room({ viewer }); await r.picture('ama-1'); await Promise.all([r.list({ ama: 'ama-1' }), r.list({ ama: 'ama-1' })]); assert.equal(r.cameras(), 'ama-1'); },
  'the list comes while the picture is being started': async (viewer) => { const r = room({ viewer }); r.slowly(30); await r.picture('ama-1'); await wait(10); r.slowly(0); await r.list({ ama: 'ama-1' }); await wait(60); assert.equal(r.cameras(), 'ama-1'); },
  'turned off while waiting: not shown': async (viewer) => { const r = room({ viewer }); await r.picture('ama-1'); r.off('ama-1'); await r.list({}); await r.list({ ama: 'ama-1' }); assert.equal(r.cameras(), ''); await r.list({ ama: 'ama-2' }); await r.picture('ama-2'); assert.equal(r.cameras(), 'ama-2'); },
  'the person leaves while waiting: forgotten': async (viewer) => { const r = room({ viewer }); await r.picture('ama-1'); await r.list({}, { gone: ['ama'] }); assert.equal(r.cameras(), ''); r.off('ama-1'); await r.list({ ama: 'ama-1' }); assert.equal(r.cameras(), ''); },
  "the host's new list comes with the groups": async (viewer) => { if (viewer !== '2') return; const r = room({ viewer }); await r.picture('ama-1'); await r.groups({ ama: 'ama-1' }); assert.equal(r.cameras(), 'ama-1'); },
  'the page is drawn again just before: the older drawing does not pause the camera that has come': async (viewer) => {
    const drawn = { consumerTransports: ['ama-1', 'ben-1'].map((producerId) => ({ producerId, serverConsumerTransportId: producerId, socket_: { emit: (_event, _data, ack) => ack?.({ resumed: true }) }, consumer: { kind: 'video', paused: false, pause() { this.paused = true; }, resume() { this.paused = false; } } })) };
    const parameters = { remoteScreenStream: [], oldAllStreams: [], newLimitedStreams: [], sleep: ({ ms }) => wait(ms) }; parameters.getUpdatedAllParams = () => parameters;
    const draw = (...ids) => processConsumerTransports({ ...drawn, lStreams_: ids.map((producerId) => ({ producerId })), parameters });
    const older = draw(); await wait(20); const newer = draw('ama-1'); await Promise.all([older, newer]);
    assert.deepEqual(drawn.consumerTransports.map((one) => one.consumer.paused), [false, true], 'ama is drawn, ben is on no page');
    await draw('ben-1'); assert.deepEqual(drawn.consumerTransports.map((one) => one.consumer.paused), [true, false], `the next page (${viewer})`);
  },
  'my own camera stays out': async (viewer) => { const r = room({ viewer }); await r.picture('me-1'); await r.list({ me: 'me-1' }); assert.equal(r.cameras(), ''); },
  'a shared screen first, then the list': async (viewer) => { const r = room({ viewer }); await r.picture('ama-s'); assert.equal(r.screen(), ''); await r.list({ 'ama-screen': 'ama-s' }); assert.equal(r.screen(), 'ama-s'); assert.equal(r.cameras(), ''); },
};
(async () => {
  let failed = 0;
  for (const [name, run] of Object.entries(cases)) for (const viewer of ['1', '2']) {
    try { await run(viewer); console.log(`ok    ${name} (${viewer === '2' ? 'the host' : 'a participant'} watches)`); } catch (error) { failed += 1; console.log(`FAIL  ${name} (${viewer === '2' ? 'the host' : 'a participant'} watches): ${error.message.split('\n').slice(0, 6).join(' ')}`); }
  }
  console.log(failed ? `${failed} failed` : 'camera before the list: ok');
  process.exit(failed ? 1 : 0);
})();
