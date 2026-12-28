// When separate groups end, everybody is heard again. During the groups the page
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
const { dispStreams } = load('src/consumers/dispStreams.ts');
const { resumePauseStreams } = load('src/consumers/resumePauseStreams.ts');
const { resumePauseAudioStreams } = load('src/consumers/resumePauseAudioStreams.ts');
const { processConsumerTransports } = load('src/consumers/processConsumerTransports.ts');
const { processConsumerTransportsAudio } = load('src/consumers/processConsumerTransportsAudio.ts');
const { pauseOriginalProducer, resumeOriginalProducer } = load('src/consumers/translationConsumerSwitch.ts');
const { setParticipantPlayback } = load('src/methods/utils/headless/sessionExtras.ts');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One room as this listener's page holds it. voices: extra sounds { id: speaker } (translated voices, screen sound).
function room({ me = 'me', names = ['me', 'ama', 'ben', 'kofi', 'esi'], voices = {}, over = {} } = {}) {
  const people = [...names, 'host'].map((name) => ({ id: `id-${name}`, name, audioID: `${name}-own`, videoID: '', muted: false, isBanned: false, islevel: name === 'host' ? '2' : '1' }));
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
    consumerTransports, allAudioStreams: people.map((one) => ({ producerId: one.audioID, name: one.name })), audStreamNames: [], streamNames: [],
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
  p.onScreenChanges = async () => dispStreams({ lStreams: [], ind: 0, parameters: p });
  const tell = async (data) => { await breakoutRoomUpdated({ data, parameters: { ...p } }); await wait(5); };
  return {
    p, muted, refused, slow, transports: consumerTransports,
    start: (groups, more = {}) => { p.paginatedStreams = [[], ...groups.map(() => [])]; return tell({ status: 'started', breakoutRooms: groups.map((group) => group.map((name) => ({ name }))), ...more }); },
    // As the server does it: a muted person has no sound id; unmuting sends a message to all and brings the same id back.
    mute: (name) => { muted.add(name); p.participants = p.ref_participants = p.participants.map((one) => (one.name === name ? { ...one, muted: true, audioID: '' } : one)); },
    unmute: async (name, idAfter = 0) => {
      const id = () => { muted.delete(name); p.participants = p.ref_participants = p.participants.map((one) => (one.name === name ? { ...one, muted: false, audioID: `${name}-own` } : one)); };
      if (!idAfter) id();
      await producerMediaResumed({ name, kind: 'audio', parameters: { ...p } });
      if (idAfter) { await wait(idAfter); id(); }
      await wait(5);
    },
    end: () => tell({ status: 'ended', breakoutRooms: [] }),
    hears: () => p.consumerTransports.filter((one) => !one.consumer.paused && !one.consumer.closed && one.consumer.track.enabled && !one.server.paused && !muted.has(one.name) && !players.some((player) => player.dataset.producerId === one.producerId && (player.muted || player.paused))).map((one) => one.producerId).sort().join(' '),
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

const cases = {
  'everybody is heard again': async () => {
    const r = room();
    await r.start(groups);
    assert.equal(r.hears(), 'ama-own ben-own', 'during the groups only my group');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'after a move to another group while the groups ran': async () => {
    const r = room();
    await r.start(groups);
    await r.start([['ama', 'ben'], ['me', 'kofi', 'esi']]);
    assert.equal(r.hears(), 'esi-own kofi-own', 'after the move only the new group');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'with a shared screen, and its sound': async () => {
    const r = room({ voices: { 'esi-screen': 'esi' }, over: { shared: true, shareScreenStarted: true, doPaginate: false } });
    r.p.participants.find((one) => one.name === 'esi').ScreenAudioID = 'esi-screen';
    await r.start(groups);
    await r.end();
    assert.equal(r.hears(), 'ama-own ben-own esi-own esi-screen host-own kofi-own');
  },
  'without several pages at the end': async () => {
    const r = room();
    await r.start(groups);
    Object.assign(r.p, { doPaginate: false, prevDoPaginate: false });
    await r.end();
    assert.equal(r.hears(), all);
  },
  'the host hears everybody again': async () => {
    const r = room({ me: 'host' });
    await r.start([['me', 'ama'], ['kofi', 'esi']], { hostBreakoutRoom: -1 });
    assert.equal(r.hears(), 'ben-own', 'on the main page only the main room');
    await r.end();
    assert.equal(r.hears(), 'ama-own ben-own esi-own kofi-own me-own');
  },
  'a translated voice comes back, its original does not': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    await r.end();
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own kofi-fr');
  },
  'I chose the original: the original comes back': async () => {
    const setup = french('kofi');
    setup.over.listenerTranslationPreferences = { perSpeaker: new Map([['kofi', { speakerId: 'kofi', language: null, wantOriginal: true }]]) };
    const r = room(setup);
    r.transports.find((t) => t.producerId === 'kofi-fr').consumer.pause();
    await r.start(groups);
    await r.end();
    assert.equal(r.hears(), all);
  },
  'I hear somebody of my own group translated: afterwards their voice only, not both': async () => {
    const r = room(french('ama'));
    holdOriginal(r, 'ama');
    await r.start(groups);
    const voice = r.transports.find((t) => t.producerId === 'ama-fr'), own = r.transports.find((t) => t.producerId === 'ama-own');
    voice.consumer.pause(); own.consumer.resume(); own.server.paused = false; // as today: the groups turn the translation off
    await r.end();
    assert.equal(r.hears(), 'ama-fr ben-own esi-own host-own kofi-own');
  },
  'two translated voices of one person are open: only the language I chose, else the one they speak in': async () => {
    for (const mine of [undefined, 'es', 'fr']) {
      const setup = french('kofi');
      setup.voices['kofi-es'] = 'kofi';
      setup.over.translationProducerMap['kofi-own'].es = 'kofi-es';
      setup.over.activeTranslationProducerIds.add('kofi-es');
      setup.over.speakerTranslationStates.get('kofi').outputLanguage = 'fr';
      if (mine) setup.over.listenerTranslationPreferences = { perSpeaker: new Map([['kofi', { speakerId: 'kofi', language: mine, wantOriginal: false }]]) };
      const r = room(setup);
      holdOriginal(r, 'kofi');
      await r.start(groups);
      await r.end();
      assert.equal(r.hears(), `ama-own ben-own esi-own host-own kofi-${mine || 'fr'}`);
    }
  },
  'the server refuses the translated voice: the original instead': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.refused.add('kofi-fr');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'no answer at all for the translated voice: the original after two seconds': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.slow.set('kofi-fr', Infinity);
    await r.end();
    await wait(1700);
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own', 'the server still has time');
    await wait(500);
    assert.equal(r.hears(), all);
  },
  'the answer comes after three seconds: the original until then, the translated voice from then on': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.slow.set('kofi-fr', 3000);
    await r.end();
    await wait(2300);
    assert.equal(r.hears(), all);
    await wait(2200);
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own kofi-fr');
  },
  'the voice comes while the original is being turned on: only one of them': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.slow.set('kofi-fr', 2100); r.slow.set('kofi-own', 400);
    await r.end();
    await wait(3600);
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own kofi-fr');
  },
  'no answer, and the next groups begin within the two seconds: nobody of another group': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.slow.set('kofi-fr', Infinity);
    await r.end();
    await r.start(groups);
    await wait(2300);
    assert.equal(r.hears(), 'ama-own ben-own');
  },
  'a translated voice that is gone: the original': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.transports.find((t) => t.producerId === 'kofi-fr').consumer.closed = true;
    await r.end();
    assert.equal(r.hears(), all);
  },
  'the host had been in a group: heard by everybody': async () => {
    const r = room({ over: { hostNewRoom: 1 } });
    await r.start(groups);
    r.p.hostNewRoom = 1;
    await r.end();
    r.p.hostNewRoom = 1; // even if the page keeps the number
    await wait(200);
    assert.equal(r.hears(), all);
  },
  'the host had visited group 2 and the groups start again: the main room hears the host': async () => {
    const r = room();
    const inMain = [['ama', 'ben'], ['kofi', 'esi']];
    await r.start(inMain);
    await breakoutRoomUpdated({ data: { forHost: true, newRoom: 1 }, parameters: { ...r.p } });
    assert.equal(r.p.hostNewRoom, 1);
    await r.end();
    assert.equal(r.p.hostNewRoom, -1);
    await r.start(inMain);
    assert.equal(r.hears(), 'host-own');
  },
  'somebody in the main room': async () => {
    const r = room();
    await r.start([['ama', 'ben'], ['kofi', 'esi']]);
    assert.equal(r.hears(), 'host-own', 'during the groups only the main room');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'the screen part fails: the voices come back all the same': async () => {
    const r = room();
    await r.start(groups);
    r.p.onScreenChanges = async () => { throw new Error('screen'); };
    await r.end();
    assert.equal(r.hears(), all);
  },
  'a late answer of the server does not turn on somebody of another group in the next round': async () => {
    const r = room();
    await r.start(groups);
    r.slow.set('kofi-own', 60);
    await r.end();
    await r.start(groups);
    await wait(150);
    assert.equal(r.hears(), 'ama-own ben-own');
  },
  'somebody muted stays silent, and is heard when they turn the microphone on': async () => {
    const r = room();
    await r.start(groups);
    r.muted.add('kofi'); r.p.participants.find((one) => one.name === 'kofi').muted = true;
    await r.end();
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own');
    r.muted.delete('kofi');
    assert.equal(r.hears(), all);
  },
  'muted at the end, as the server does it (no sound id): heard after unmuting': async () => {
    const r = room();
    await r.start(groups);
    r.mute('kofi'); r.mute('ama');
    await r.end();
    assert.equal(r.hears(), 'ben-own esi-own host-own');
    await wait(1300); // the looks after the end are over
    await r.unmute('kofi'); await r.unmute('ama');
    assert.equal(r.hears(), all);
  },
  'the sound id comes half a second after the message': async () => {
    const r = room();
    await r.start(groups);
    r.mute('kofi');
    await r.end();
    await wait(1300);
    await r.unmute('kofi', 500);
    await wait(1300);
    assert.equal(r.hears(), all);
  },
  'muted at the end, with a translated voice: only that one after unmuting': async () => {
    const r = room(french('kofi'));
    holdOriginal(r, 'kofi');
    await r.start(groups);
    r.mute('kofi');
    await r.end();
    await wait(1300);
    await r.unmute('kofi');
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own kofi-fr');
  },
  'muted at the end, removed before the message: stays silent': async () => {
    const r = room();
    await r.start(groups);
    r.mute('kofi');
    await r.end();
    r.p.participants.find((one) => one.name === 'kofi').isBanned = true;
    await r.unmute('kofi');
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own');
  },
  'new groups before the unmute: only my own group hears them': async () => {
    const r = room();
    await r.start(groups);
    r.mute('kofi'); r.mute('esi');
    await r.end();
    await r.start([['me', 'kofi'], ['ama', 'ben', 'esi']]);
    await r.unmute('kofi'); await r.unmute('esi');
    await wait(1200);
    assert.equal(r.hears(), 'kofi-own');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'muted when the groups begin: heard by the own group after unmuting, by nobody else': async () => {
    const r = room();
    ['ama', 'kofi'].forEach(r.mute);
    await r.start(groups);
    await wait(200);
    assert.equal(r.hears(), 'ben-own');
    await r.unmute('ama'); await r.unmute('kofi');
    await wait(1200);
    assert.equal(r.hears(), 'ama-own ben-own');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'the host is muted when the groups begin: heard after unmuting where the host is': async () => {
    for (const [me, wanted] of [['me', 'ama-own ben-own'], ['esi', 'host-own']]) {
      const r = room({ me });
      r.mute('host');
      await r.start([['me', 'ama', 'ben']], {});
      await r.unmute('host');
      await wait(300);
      assert.equal(r.hears(), me === 'me' ? wanted : 'host-own kofi-own');
    }
  },
  'unmuted in another group just before the end, the sound id comes after it': async () => {
    const r = room();
    await r.start(groups);
    r.mute('kofi');
    const late = r.unmute('kofi', 400);
    await r.end();
    await late; await wait(1000);
    assert.equal(r.hears(), all);
  },
  'moved to another group between the message and the answer: not heard': async () => {
    const r = room();
    r.mute('ama');
    await r.start(groups);
    r.slow.set('ama-own', 60);
    await r.unmute('ama');
    await r.start([['ama', 'kofi', 'esi'], ['me', 'ben']]);
    await wait(1300);
    assert.equal(r.hears(), 'ben-own');
  },
  'a room that never had groups: unmuting changes nothing': async () => {
    const r = room();
    r.mute('kofi');
    holdOriginal(r, 'kofi'); // paused for a reason of its own
    await r.unmute('kofi');
    await wait(300);
    assert.equal(r.hears(), 'ama-own ben-own esi-own host-own');
  },
  'somebody removed or gone does not come back': async () => {
    const r = room();
    await r.start(groups);
    r.p.participants = r.p.participants.filter((one) => one.name !== 'kofi').map((one) => (one.name === 'esi' ? { ...one, isBanned: true } : one));
    await r.end();
    assert.equal(r.hears(), 'ama-own ben-own host-own');
  },
  'player: the server refuses the translated voice: the original is really heard': async () => {
    const r = await translated('kofi');
    await r.start(groups);
    r.refused.add('kofi-fr');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'player: no answer for the translated voice: the original is really heard': async () => {
    const r = await translated('kofi');
    await r.start(groups);
    r.slow.set('kofi-fr', Infinity);
    await r.end();
    await wait(2200);
    assert.equal(r.hears(), all);
  },
  'player: the translation ended during the groups, its speaker sat in another one': async () => {
    const r = await translated('kofi');
    await r.start(groups);
    r.transports.find((t) => t.producerId === 'kofi-fr').consumer.closed = true;
    Object.assign(r.p, { translationProducerMap: {}, activeTranslationProducerIds: new Set(), speakerTranslationStates: new Map() });
    await resumeOriginalProducer({ originalProducerId: 'kofi-own', speakerId: 'kofi', parameters: r.p });
    assert.equal(r.hears(), 'ama-own ben-own', 'not yet: another group');
    await r.end();
    assert.equal(r.hears(), all);
  },
  'player: the connection is on, only the player is still muted': async () => {
    const r = await translated('ama');
    await r.start(groups);
    Object.assign(r.p, { translationProducerMap: {}, activeTranslationProducerIds: new Set(), speakerTranslationStates: new Map() });
    r.transports.find((t) => t.producerId === 'ama-fr').consumer.closed = true;
    const own = r.transports.find((t) => t.producerId === 'ama-own');
    own.consumer.resume(); own.server.paused = false; // by hand: the start of the groups no longer does it
    assert.equal(players.find((one) => one.dataset.producerId === 'ama-own').muted, true);
    await r.end();
    assert.equal(r.hears(), all);
  },
  'player: a translated voice of my own group: only that one, and the original is off and muted': async () => {
    const r = await translated('ama');
    await r.start(groups);
    players.find((one) => one.dataset.producerId === 'ama-own').muted = false; // whatever turned it on meanwhile
    await r.end();
    assert.equal(r.hears(), 'ama-fr ben-own esi-own host-own kofi-own');
    assert.equal(players.find((one) => one.dataset.producerId === 'ama-own').muted, true);
  },
  'somebody I silenced for myself stays silent': async () => {
    const r = room();
    await r.start(groups);
    await setParticipantPlayback({ parameters: r.p, name: 'kofi', kind: 'audio', paused: true });
    await r.end();
    const heard = r.hears();
    await setParticipantPlayback({ parameters: r.p, name: 'kofi', kind: 'audio', paused: false }); // the mark is shared by all rooms here
    assert.equal(heard, 'ama-own ben-own esi-own host-own');
  },
  'silenced for myself while muted at the end: stays silent after unmuting': async () => {
    const r = room();
    await r.start(groups);
    await setParticipantPlayback({ parameters: r.p, name: 'kofi', kind: 'audio', paused: true });
    r.mute('kofi');
    await r.end();
    await r.unmute('kofi');
    await wait(1300);
    const heard = r.hears();
    await setParticipantPlayback({ parameters: r.p, name: 'kofi', kind: 'audio', paused: false });
    assert.equal(heard, 'ama-own ben-own esi-own host-own');
  },
  'a new round starts right after the end: my new group only': async () => {
    const r = room();
    await r.start(groups);
    await r.end();
    await r.start([['me', 'kofi'], ['ama', 'ben', 'esi']]);
    await wait(1200);
    assert.equal(r.hears(), 'kofi-own');
  },
  'a voice that a late change of the page turned off just after the end comes back': async () => {
    const r = room();
    await r.start(groups);
    await r.end();
    const late = r.transports.find((t) => t.producerId === 'kofi-own'); late.consumer.pause(); late.server.paused = true;
    await wait(1200);
    assert.equal(r.hears(), all);
  },
};

(async () => {
  let failed = 0;
  const play = async ([name, run]) => {
    try { await run(); console.log(`ok    ${name}`); } catch (error) {
      failed += 1;
      console.log(`FAIL  ${name}\n      heard: ${error.actual ?? error.stack}\n      wanted: ${error.expected}${error.generatedMessage === false ? ` (${error.message})` : ''}`);
    }
  };
  // Each case has a room of its own, so they play side by side; those with players share the page's audio elements, and
  // the silenced one marks people for all rooms: they go last, once the others have stopped looking.
  const alone = ([name]) => name.startsWith('player') || /silenced/i.test(name);
  await Promise.all(Object.entries(cases).filter((one) => !alone(one)).map(play));
  await wait(2200);
  for (const one of Object.entries(cases).filter(alone)) {
    await play(one);
    players = [];
  }
  if (failed) process.exitCode = 1;
  console.log(failed ? `${failed} failed` : 'voices after groups: ok');
})();
