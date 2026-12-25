import { getPipedProducersAlt } from './getPipedProducersAlt';

const voice = (id: string, language: string, more = {}) => ({
  id, translationMeta: { speakerId: 'ben', speakerName: 'ben', language, originalProducerId: 'ben-mic', ...more },
});

/** Which voices start when the server gives this list, as after a lost connection. */
const heard = async (list: unknown[], state: Record<string, unknown> = {}) => {
  const translated: string[] = [];
  const ordinary: string[] = [];
  let done: Promise<void> | undefined;
  const nsock = { emit: (_name: string, _data: unknown, answer: (list: unknown[]) => Promise<void>) => { done = answer(list); } };
  const parameters = {
    member: 'ava',
    listenerTranslationPreferences: { perSpeaker: new Map(), globalLanguage: null },
    translationSubscriptions: new Map(),
    ...state,
    startConsumingTranslation: async (id: string) => { translated.push(id); },
    signalNewConsumerTransport: async ({ remoteProducerId }: { remoteProducerId: string }) => { ordinary.push(remoteProducerId); },
  };
  await getPipedProducersAlt({ nsock, islevel: '0', parameters } as never);
  await done;
  return { translated, ordinary };
};

describe('the list of voices after joining or after a lost connection', () => {
  const list = ['ben-mic', voice('es', 'es'), voice('fr', 'fr')];

  it('plays no translated voice that nobody here chose', async () => {
    expect(await heard(list)).toEqual({ translated: [], ordinary: ['ben-mic'] });
  });

  it('plays the voice chosen for one speaker in the translation settings', async () => {
    const translationSubscriptions = new Map([['ben_fr', { speakerId: 'ben', language: 'fr' }]]);
    expect((await heard(list, { translationSubscriptions })).translated).toEqual(['fr']);
  });

  it('leaves out a choice made for somebody else', async () => {
    const translationSubscriptions = new Map([['gwen_fr', { speakerId: 'gwen', language: 'fr' }]]);
    expect((await heard(list, { translationSubscriptions })).translated).toEqual([]);
  });

  it('keeps the rules for the original, one language for all, and a speaker who turned it on for everyone', async () => {
    const wantOriginal = { perSpeaker: new Map([['ben', { speakerId: 'ben', language: null, wantOriginal: true }]]), globalLanguage: null };
    const translationSubscriptions = new Map([['ben_fr', { speakerId: 'ben', language: 'fr' }]]);
    expect((await heard(list, { listenerTranslationPreferences: wantOriginal, translationSubscriptions })).translated).toEqual([]);
    expect((await heard(list, { listenerTranslationPreferences: { perSpeaker: new Map(), globalLanguage: 'es' } })).translated).toEqual(['es']);
    expect((await heard([voice('it', 'it', { isSpeakerControlled: true })])).translated).toEqual(['it']);
  });
});
