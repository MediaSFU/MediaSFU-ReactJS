// When groups start, the page looks at the sounds twice: at those of the main page, then at those of the own group. Whoever sits in
// my group is heard, however soon the second look follows the first.
// (Same room as in voicesAfterGroups.test.cjs.) During the groups the page
// pauses the voices of the other groups; at the end only the pictures came back. Plays the page's own functions, from
// "started" to "ended". Run: node tests/voicesAfterGroups.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
let players = []; // the audio elements of the page; only the cases with "player" in the name have some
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
    exports, console, setTimeout, clearTimeout, setInterval, clearInterval, Intl,
    document: { querySelectorAll: (which) => (which === 'audio[data-mini-audio-player="true"]' ? players : []), addEventListener() {}, removeEventListener() {} },
    require: (name) => {
      if (!name.startsWith('.')) return require(name);
      const target = path.resolve(path.dirname(file), name);
      return fs.existsSync(`${target}.ts`) ? load(path.relative(root, `${target}.ts`)) : {};
    },
  }, { filename: file });
  return exports;
}
const { breakoutRoomUpdated } = load('src/methods/breakoutRoomsMethods/breakoutRoomUpdated.ts');
const { producerMediaResumed } = load('src/producers/socketReceiveMethods/producerMediaResumed.ts');
const { connectRecvTransport } = load('src/consumers/connectRecvTransport.ts');
const { generatePageContent } = load('src/consumers/generatePageContent.ts');
const { dispStreams } = load('src/consumers/dispStreams.ts');
const { resumePauseStreams } = load('src/consumers/resumePauseStreams.ts');
const { resumePauseAudioStreams } = load('src/consumers/resumePauseAudioStreams.ts');
const { processConsumerTransports } = load('src/consumers/processConsumerTransports.ts');
const { processConsumerTransportsAudio } = load('src/consumers/processConsumerTransportsAudio.ts');
const { pauseOriginalProducer, resumeOriginalProducer } = load('src/consumers/translationConsumerSwitch.ts');
const { setParticipantPlayback } = load('src/methods/utils/headless/sessionExtras.ts');
// The page keeps a sound's name when it knew its owner at once. NAMES=0: it never did (joined while they were muted).
const NAMES = process.env.NAMES !== '0';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One room as this listener's page holds it. voices: extra sounds { id: speaker } (translated voices, screen sound).
function room({ me = 'me', names = ['me', 'ama', 'ben', 'kofi', 'esi'], voices = {}, over = {} } = {}) {
  const people = [...names, 'host'].map((name) => ({ id: `id-${name}`, name, audioID: `${name}-own`, videoID: '', muted: false, isBanned: false, islevel: name === 'host' ? '2' : '1' }));
  let cameras = 0;
  const muted = new Set(); // the server sends nothing of a muted person
  const refused = new Set(); // the server says no
  const slow = new Map(); // the server answers after so many ms; Infinity = never
  const sound = (producerId, name) => {
    const track = { kind: 'audio', enabled: true };
    const consumer = { kind: 'audio', paused: false, closed: false, track, pause() { this.paused = true; track.enabled = false; }, resume() { this.paused = false; track.enabled = true; } };
    const server = { paused: false };
    const socket_ = { emit: (event, _data, ack) => {
      if (event === 'consumer-resume' && refused.has(producerId)) return void ack?.({ resumed: false });
      server.paused = event === 'consumer-pause';
      const late = slow.get(producerId);
      if (late === Infinity) return;
      if (late) setTimeout(() => ack?.({ resumed: true }), late); else ack?.({ resumed: true });
    } };
    return { name, server, producerId, consumer, socket_, serverConsumerTransportId: `t-${producerId}` };
  };
  const consumerTransports = [
    ...people.filter((one) => one.name !== me).map((one) => sound(one.audioID, one.name)),
    ...Object.entries(voices).map(([producerId, name]) => sound(producerId, name)),
  ];
  const nothing = async () => {};
  const p = {
    member: me, islevel: me === 'host' ? '2' : '1', eventType: 'conference', hostLabel: 'host', mainScreenFilled: true, participants: people, ref_participants: people, participantsAll: people,
    consumerTransports, allVideoStreams: [], allAudioStreams: people.map((one) => ({ producerId: one.audioID, name: one.name })), audStreamNames: NAMES ? people.map((one) => ({ producerId: one.audioID, name: one.name })) : [], streamNames: [],
    breakOutRoomStarted: false, breakOutRoomEnded: false, breakoutRooms: [], limitedBreakRoom: [], hostNewRoom: -1, mainRoomsLength: 1, currentUserPage: 0,
    paginatedStreams: [[]], newLimitedStreams: [], remoteScreenStream: [], doPaginate: true, prevDoPaginate: false, shared: false, shareScreenStarted: false, shareEnded: false, screenId: '',
    recordingDisplayType: 'media', meetingDisplayType: 'all', prevMeetingDisplayType: 'all', activeNames: [], dispActiveNames: [], p_dispActiveNames: [], oldAllStreams: [], chatRefStreams: [],
    translationProducerMap: {}, activeTranslationProducerIds: new Set(), speakerTranslationStates: new Map(),
    sleep: async () => {}, prepopulateUserMedia: nothing, rePort: nothing, readjust: nothing, addVideosGrid: nothing, getEstimate: () => [1, 1, 1], checkGrid: async () => [false, 1, 1, 1, 1, 1, 1],
    processConsumerTransports, processConsumerTransportsAudio, resumePauseStreams, resumePauseAudioStreams, dispStreams,
    ...over,
  };
  for (const key of Object.keys(p)) p[`update${key[0].toUpperCase()}${key.slice(1)}`] ??= (value) => { p[key] = value; };
  p.updateUpdateMainWindow = () => {}; p.updateLStreams = () => {}; p.updateNForReadjustRecord = () => {}; p.updateShowMiniView = () => {}; p.updateMainWindow = false;
  p.getUpdatedAllParams = () => ({ ...p });
  p.onScreenChanges = async () => { // as the page does it: the page this person is on is drawn again
    p.ref_participants = p.participants; // the page renews its own list only here
    const breakRoom = p.breakOutRoomStarted && !p.breakOutRoomEnded ? p.currentUserPage - p.mainRoomsLength : -1;
    // Its pictures: those of the group that is shown, or of everybody.
    const inGroups = p.breakoutRooms.flat().map((one) => one.name), shown = breakRoom >= 0 ? p.breakoutRooms[breakRoom].map((one) => one.name) : null;
    const lStreams = p.allVideoStreams.filter((one) => (shown ? shown.includes(one.name) : !p.breakOutRoomStarted || p.breakOutRoomEnded || !inGroups.includes(one.name)));
    if (breakRoom >= 0) p.paginatedStreams[p.currentUserPage] = lStreams;
    return dispStreams({ lStreams, ind: breakRoom < 0 ? 0 : p.currentUserPage, breakRoom: Math.max(breakRoom, -1), inBreakRoom: breakRoom >= 0, parameters: p });
  };
  const tell = async (data) => { await breakoutRoomUpdated({ data, parameters: { ...p } }); await wait(5); };
  return {
    p, muted, refused, slow, transports: consumerTransports,
    start: (groups, more = {}) => { p.paginatedStreams = [[], ...groups.map(() => [])]; return tell({ status: 'started', breakoutRooms: groups.map((group) => group.map((name) => ({ name }))), ...more }); },
    // As the server does it: a muted person has no sound id; unmuting sends a message to all and brings the same id back.
    mute: (name) => { muted.add(name); p.participants = p.participants.map((one) => (one.name === name ? { ...one, muted: true, audioID: '' } : one)); },
    unmute: async (name, idAfter = 0) => {
      const id = () => { muted.delete(name); p.participants = p.participants.map((one) => (one.name === name ? { ...one, muted: false, audioID: `${name}-own` } : one)); };
      if (!idAfter) id();
      await producerMediaResumed({ name, kind: 'audio', parameters: { ...p } });
      if (idAfter) { await wait(idAfter); id(); }
      await wait(5);
    },
    // Their microphone was closed or they are new: the sound comes first, the participants `idAfter` ms later.
    newSound: async (name, id, idAfter = 0) => {
      p.consumerTransports.filter((one) => one.name === name && one.consumer.kind === 'audio').forEach((one) => { one.consumer.closed = true; });
      muted.delete(name);
      const carry = () => { p.participants = p.participants.map((one) => (one.name === name ? { ...one, muted: false, audioID: id } : one)); };
      if (!idAfter) carry();
      const made = sound(id, name);
      const consumerResume = async () => {
        p.allAudioStreams = [...p.allAudioStreams, { producerId: id }];
        const known = p.participants.find((one) => one.audioID === id)?.name;
        if (known && NAMES) p.audStreamNames = [...p.audStreamNames, { producerId: id, name: known }];
        if (known && !p.shared && !p.shareScreenStarted) { // as the page: it draws the page anew when it knows the owner
          Object.assign(p.consumerTransports.find((one) => one.producerId === id), { name, server: made.server });
          await p.onScreenChanges();
        }
      };
      const emit = (event, data, ack) => (event === 'consume' ? ack({ params: { id: made.serverConsumerTransportId, producerId: id, kind: 'audio', rtpParameters: {}, serverConsumerId: made.serverConsumerTransportId } }) : made.socket_.emit(event, data, ack));
      await connectRecvTransport({ consumerTransport: { consume: async () => made.consumer }, remoteProducerId: id, serverConsumerTransportId: 'x', nsock: { emit }, parameters: { ...p, device: {}, consumerResume, getUpdatedAllParams: () => ({ ...p, device: {}, consumerResume }) } });
      await wait(5);
      Object.assign(p.consumerTransports.find((one) => one.producerId === id), { name, server: made.server });
      if (idAfter) { await wait(idAfter); carry(); }
    },
    // A camera turned off closes its picture; turned on again it is a new one.
    camera: async (name, on) => {
      p.consumerTransports.filter((one) => one.name === name && one.consumer.kind === 'video').forEach((one) => { one.consumer.closed = true; });
      p.consumerTransports = p.consumerTransports.filter((one) => one.consumer.kind !== 'video' || !one.consumer.closed);
      const id = on ? `${name}-video-${(cameras += 1)}` : '';
      p.allVideoStreams = p.allVideoStreams.filter((one) => one.name !== name);
      p.participants = p.participants.map((one) => (one.name === name ? { ...one, videoID: id } : one));
      if (!on) return;
      const made = sound(id, name); made.consumer.kind = 'video';
      const consumerResume = async () => { p.allVideoStreams = [...p.allVideoStreams, { producerId: id, name }]; };
      const emit = (event, data, ack) => (event === 'consume' ? ack({ params: { id: made.serverConsumerTransportId, producerId: id, kind: 'video', rtpParameters: {}, serverConsumerId: made.serverConsumerTransportId } }) : made.socket_.emit(event, data, ack));
      await connectRecvTransport({ consumerTransport: { consume: async () => made.consumer }, remoteProducerId: id, serverConsumerTransportId: 'x', nsock: { emit }, parameters: { ...p, device: {}, consumerResume, getUpdatedAllParams: () => ({ ...p, device: {}, consumerResume }) } });
      await wait(5);
      Object.assign(p.consumerTransports.find((one) => one.producerId === id), { name, server: made.server });
      await p.onScreenChanges(); // a new picture draws the page again
    },
    sees: () => p.consumerTransports.filter((one) => one.consumer.kind === 'video' && !one.consumer.paused && !one.consumer.closed && !one.server.paused).map((one) => one.name).sort().join(' '),
    joins: (name) => { p.participants = [...p.participants, { id: `id-${name}`, name, audioID: '', videoID: '', muted: true, isBanned: false, islevel: '1' }]; },
    // Turning a page does not renew the page's own list of people. group -1: the main page.
    turnTo: async (group) => { await generatePageContent({ page: group < 0 ? 0 : p.mainRoomsLength + group, parameters: { ...p }, breakRoom: group, inBreakRoom: group >= 0 }); await wait(5); },
    end: () => tell({ status: 'ended', breakoutRooms: [] }),
    hears: () => p.consumerTransports.filter((one) => one.consumer.kind === 'audio' && !one.consumer.paused && !one.consumer.closed && one.consumer.track.enabled && !one.server.paused && !muted.has(one.name) && !players.some((player) => player.dataset.producerId === one.producerId && (player.muted || player.paused))).map((one) => one.producerId).sort().join(' '),
  };
}
const groups = [['me', 'ama', 'ben'], ['kofi', 'esi']];
const all = 'ama-own ben-own esi-own host-own kofi-own';
const french = (name) => ({
  voices: { [`${name}-fr`]: name },
  over: {
    translationProducerMap: { [`${name}-own`]: { fr: `${name}-fr` } }, activeTranslationProducerIds: new Set([`${name}-fr`]),
    speakerTranslationStates: new Map([[name, { speakerId: name, speakerName: name, originalProducerId: `${name}-own`, enabled: true }]]),
  },
});
const holdOriginal = (r, name) => { const one = r.transports.find((t) => t.producerId === `${name}-own`); one.consumer.pause(); one.server.paused = true; };

// Somebody this listener hears translated, turned off by the page's own function, on a page with audio elements.
const translated = async (name) => {
  const r = room(french(name));
  players = r.transports.map(({ producerId }) => ({ dataset: { producerId }, srcObject: {}, muted: false, paused: false, pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); } }));
  await pauseOriginalProducer({ originalProducerId: `${name}-own`, speakerId: name, parameters: r.p });
  await wait(5);
  return r;
};


(async () => {
  let bad = 0;
  for (const gap of [0, 30, 60, 90, 120, 200]) {
    for (const [name, from] of [['main page, then my group', -1], ['my group, then the main page', 0]]) {
      const r = room({ me: 'me' }); r.p.sleep = ({ ms }) => new Promise((done) => setTimeout(done, ms));
      Object.assign(r.p, { breakOutRoomStarted: true, breakOutRoomEnded: false, breakoutRooms: groups.map((group) => group.map((who) => ({ name: who }))) });
      const look = (room_) => resumePauseAudioStreams({ breakRoom: room_, inBreakRoom: room_ !== -1, parameters: { ...r.p } });
      const first = look(from); await wait(gap); const second = look(from === -1 ? 0 : -1); await Promise.all([first, second]); await wait(400);
      // what the second look alone would leave
      const s = room({ me: 'me' }); s.p.sleep = ({ ms }) => new Promise((done) => setTimeout(done, ms)); Object.assign(s.p, { breakOutRoomStarted: true, breakOutRoomEnded: false, breakoutRooms: r.p.breakoutRooms });
      await resumePauseAudioStreams({ breakRoom: from === -1 ? 0 : -1, inBreakRoom: from === -1, parameters: { ...s.p } }); await wait(400);
      const right = from === -1 ? 'ama-own ben-own' : 'host-own', ok = r.hears() === right && s.hears() === right; if (!ok) bad += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}, ${gap} ms apart: ${r.hears() || 'nobody'}${ok ? '' : `, wanted ${right}`}`);
    }
  }
  // Three looks within the 100 ms, and a server that answers late: the last look decides.
  for (const answer of [0, 150]) for (const order of [[-1, 0, -1], [0, -1, 0], [-1, 0, 0], [0, -1, -1]]) for (const gap of [20, 45, 130]) {
    const start = () => { const r = room({ me: 'me' }); r.p.sleep = ({ ms }) => new Promise((done) => setTimeout(done, ms)); Object.assign(r.p, { breakOutRoomStarted: true, breakOutRoomEnded: false, breakoutRooms: groups.map((group) => group.map((who) => ({ name: who }))) });
      for (const one of r.p.consumerTransports) { const emit = one.socket_.emit.bind(one.socket_); one.socket_.emit = (event, data, done) => (event === 'consumer-resume' && answer ? setTimeout(() => emit(event, data, done), answer) : emit(event, data, done)); } return r; };
    const look = (r, breakRoom) => resumePauseAudioStreams({ breakRoom, inBreakRoom: breakRoom !== -1, parameters: { ...r.p } });
    const r = start(), all = []; for (const one of order) { all.push(look(r, one)); await wait(gap); } await Promise.all(all); await wait(500);
    const s = start(); await look(s, order[2]); await wait(500);
    const right = order[2] === 0 ? 'ama-own ben-own' : 'host-own', ok = r.hears() === right && s.hears() === right; if (!ok) bad += 1; console.log(`${ok ? 'ok  ' : 'FAIL'} three looks ${order.join(', ')}, ${gap} ms apart, answer after ${answer} ms: ${r.hears() || 'nobody'}${ok ? '' : `, wanted ${right}`}`);
  }
  process.exit(bad ? 1 : 0);
})();
