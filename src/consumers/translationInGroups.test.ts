/**
 * A meeting is split into groups while somebody is translated. What does a listener HEAR? Real audio elements, because for a
 * translation the page mutes the original's player as well: a connection that is on says nothing yet.
 */
import { resumePauseAudioStreams } from './resumePauseAudioStreams';
import { processConsumerTransportsAudio } from './processConsumerTransportsAudio';
import { isSpeakerInMyBreakoutRoom, pauseOriginalProducer, resumeOriginalProducer } from './translationConsumerSwitch';
import { resumeVoicesAfterGroups } from '../methods/breakoutRoomsMethods/resumeVoicesAfterGroups';

const media = window.HTMLMediaElement.prototype as any;
const playing = new WeakSet();
const kept: Record<string, PropertyDescriptor | undefined> = {};
beforeAll(() => {
  for (const key of ['play', 'pause', 'paused']) kept[key] = Object.getOwnPropertyDescriptor(media, key);
  media.play = function () { playing.add(this); return Promise.resolve(); };
  media.pause = function () { playing.delete(this); };
  Object.defineProperty(media, 'paused', { configurable: true, get() { return !playing.has(this); } });
});
afterAll(() => { for (const key of Object.keys(kept)) if (kept[key]) Object.defineProperty(media, key, kept[key]!); });

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Ben's page. Ann (and Hal, the host) speak; voices: translated voices { id: whose }. */
const page = ({ me = 'Ben', islevel = '1', eventType = 'conference', voices = { 'ann-es': 'Ann' } as Record<string, string>, over = {} as any } = {}) => {
  document.body.innerHTML = '';
  const people = ['Ann', 'Ben', 'Cem', 'Hal'].map((name) => ({ id: `id-${name}`, name, audioID: `${name}-mic`, videoID: '', islevel: name === 'Hal' ? '2' : '1' }));
  const players: Record<string, HTMLAudioElement> = {};
  const sound = (producerId: string, translated: boolean): any => {
    const player = document.createElement('audio');
    player.setAttribute(translated ? 'data-translation-audio-player' : 'data-mini-audio-player', 'true');
    player.dataset.producerId = producerId;
    (player as any).srcObject = {}; // it has a sound
    document.body.append(player);
    player.play();
    players[producerId] = player;
    const track = { enabled: true };
    const consumer = { kind: 'audio', paused: false, closed: false, track, pause() { this.paused = true; track.enabled = false; }, resume() { this.paused = false; track.enabled = true; } };
    return { producerId, serverConsumerTransportId: `s-${producerId}`, consumer, socket_: { emit: (_event: string, _data: any, answer?: any) => answer?.({ resumed: true }) } };
  };
  const consumerTransports = [
    ...people.filter((one) => one.name !== me).map((one) => sound(one.audioID, false)),
    ...Object.keys(voices).map((id) => sound(id, true)),
  ];
  const translationProducerMap: Record<string, Record<string, string>> = {};
  for (const [id, whose] of Object.entries(voices)) (translationProducerMap[`${whose}-mic`] ??= {})[id.split('-')[1]] = id;
  const p: any = {
    member: me, islevel, eventType, participants: people, ref_participants: people, consumerTransports,
    allAudioStreams: people.map((one) => ({ producerId: one.audioID, name: one.name })),
    breakOutRoomStarted: false, breakOutRoomEnded: false, breakoutRooms: [], limitedBreakRoom: [], hostNewRoom: -1,
    translationProducerMap, activeTranslationProducerIds: new Set(Object.keys(voices)), speakerTranslationStates: new Map(),
    listenerTranslationPreferences: { perSpeaker: new Map(), globalLanguage: null }, listenerTranslationOverrides: new Map(),
    updateLimitedBreakRoom: (value: any) => { p.limitedBreakRoom = value; }, processConsumerTransportsAudio, sleep: async () => {},
    ...over,
  };
  p.getUpdatedAllParams = () => p;
  const heard = () => consumerTransports.filter((t) => !t.consumer.closed && !t.consumer.paused && t.consumer.track.enabled && !players[t.producerId].paused && !players[t.producerId].muted).map((t) => t.producerId).sort().join(' ');
  /** groups: lists of names; the page finds its own group as dispStreams does. */
  const groups = async (...lists: string[][]) => {
    Object.assign(p, { breakOutRoomStarted: true, breakOutRoomEnded: false, breakoutRooms: lists.map((list, i) => list.map((name) => ({ name, breakRoom: i }))) });
    const mine = lists.findIndex((list) => list.includes(me));
    await resumePauseAudioStreams({ inBreakRoom: mine !== -1, breakRoom: mine, parameters: p });
  };
  const over_ = async () => { p.breakOutRoomEnded = true; resumeVoicesAfterGroups(p, []); await wait(5); };
  /** What startConsumingTranslation does with the original when the voice arrives. */
  const voiceArrives = (whose: string) => pauseOriginalProducer({ originalProducerId: `${whose}-mic`, speakerId: `id-${whose}`, parameters: p });
  const add = (id: string, whose: string) => {
    consumerTransports.push(sound(id, true)); p.activeTranslationProducerIds.add(id); (translationProducerMap[`${whose}-mic`] ??= {})[id.split('-')[1]] = id;
  };
  return { p, heard, groups, over: over_, voiceArrives, add };
};

test('the speaker is in my group: I go on hearing the translated voice, and nothing else of theirs', async () => {
  const s = page(); await s.voiceArrives('Ann'); expect(s.heard()).toBe('Cem-mic Hal-mic ann-es');
  await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('ann-es');
  await s.over(); expect(s.heard()).toBe('Cem-mic Hal-mic ann-es');
});
test('the speaker is in another group: nothing of theirs; moved together, the voice; moved apart, nothing; at the end the voice', async () => {
  const s = page(); await s.voiceArrives('Ann');
  await s.groups(['Ann'], ['Ben', 'Cem']); expect(s.heard()).toBe('Cem-mic');
  await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('ann-es');
  await s.groups(['Ann'], ['Ben', 'Cem']); expect(s.heard()).toBe('Cem-mic');
  await s.over(); expect(s.heard()).toBe('Cem-mic Hal-mic ann-es');
});
test('a translation that begins during the groups silences the original in the speaker\'s group', async () => {
  const s = page({ voices: {} }); await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('Ann-mic');
  await s.voiceArrives('Ann'); expect(s.heard()).toBe('');
  await resumeOriginalProducer({ originalProducerId: 'Ann-mic', speakerId: 'id-Ann', parameters: s.p }); await wait(5); expect(s.heard()).toBe('Ann-mic');
});
test('a translation that ends while its speaker sits in another group: moved together, or after the groups, the original is heard', async () => {
  for (const together of [true, false]) {
    const s = page(); await s.voiceArrives('Ann'); await s.groups(['Ann'], ['Ben', 'Cem']);
    s.p.consumerTransports.find((t: any) => t.producerId === 'ann-es').consumer.closed = true; s.p.activeTranslationProducerIds.clear(); s.p.translationProducerMap = {};
    await resumeOriginalProducer({ originalProducerId: 'Ann-mic', speakerId: 'Ann', parameters: s.p }); await wait(5); expect(s.heard()).toBe('Cem-mic');
    if (together) { await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('Ann-mic'); } else { await s.over(); expect(s.heard()).toBe('Ann-mic Cem-mic Hal-mic'); }
  }
});
test('two languages of one speaker are open: only the one this listener chose', async () => {
  const s = page({ voices: { 'ann-es': 'Ann', 'ann-fr': 'Ann' } }); await s.voiceArrives('Ann'); s.p.listenerTranslationPreferences.perSpeaker.set('id-Ann', { speakerId: 'id-Ann', language: 'es', wantOriginal: false });
  await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('ann-es');
});
test('a translation that began while its speaker sat in another group: moved together, only the voice', async () => {
  const s = page({ voices: {} }); await s.groups(['Ann'], ['Ben', 'Cem']); await s.voiceArrives('Ann'); s.add('ann-es', 'Ann');
  await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('ann-es');
});
test('a listener who went back to the original keeps it in the group', async () => {
  const s = page(); s.p.listenerTranslationPreferences.perSpeaker.set('id-Ann', { speakerId: 'id-Ann', language: null, wantOriginal: true });
  await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('Ann-mic');
});
test('captions only, or the voice is gone: the original', async () => {
  const none = page({ voices: {} }); await none.groups(['Ann', 'Ben'], ['Cem']); expect(none.heard()).toBe('Ann-mic');
  const gone = page(); gone.p.consumerTransports.find((t: any) => t.producerId === 'ann-es').consumer.closed = true;
  await gone.groups(['Ann', 'Ben'], ['Cem']); expect(gone.heard()).toBe('Ann-mic');
});
test('a new microphone of the speaker: the voice is still found by what the server said about them', async () => {
  const s = page(); await s.voiceArrives('Ann'); s.p.speakerTranslationStates.set('id-Ann', { speakerId: 'id-Ann', speakerName: 'Ann', originalProducerId: 'Ann-mic' });
  s.p.participants[0].audioID = 'Ann-mic-2'; s.p.allAudioStreams[0].producerId = 'Ann-mic-2';
  await s.groups(['Ann', 'Ben'], ['Cem']); expect(s.heard()).toBe('ann-es');
});
test('the translated host: heard in the main room and in the group they visit, not elsewhere; in a webinar everywhere', async () => {
  const host = { 'hal-es': 'Hal' };
  const main = page({ voices: host }); await main.voiceArrives('Hal'); await main.groups(['Ann'], ['Cem']); expect(main.heard()).toBe('hal-es');
  const group = page({ voices: host }); await group.voiceArrives('Hal'); await group.groups(['Ann', 'Ben'], ['Cem']); expect(group.heard()).toBe('Ann-mic');
  group.p.hostNewRoom = 0; await group.groups(['Ann', 'Ben'], ['Cem']); expect(group.heard()).toBe('Ann-mic hal-es');
  const webinar = page({ voices: host, eventType: 'webinar' }); await webinar.voiceArrives('Hal'); await webinar.groups(['Ann', 'Ben'], ['Cem']); expect(webinar.heard()).toBe('Ann-mic hal-es');
});
test('the host as listener', async () => {
  const s = page({ me: 'Hal', islevel: '2' }); await s.voiceArrives('Ann'); await s.groups(['Ann'], ['Cem']); expect(s.heard()).toBe('Ben-mic');
});
test('the speaker is found by id and by name', async () => {
  const s = page(); await s.groups(['Ann', 'Ben'], ['Cem']);
  expect(['id-Ann', 'Ann', 'id-Cem', 'Cem', 'nobody'].map((one) => isSpeakerInMyBreakoutRoom(one, s.p))).toEqual([true, true, false, false, false]);
});
