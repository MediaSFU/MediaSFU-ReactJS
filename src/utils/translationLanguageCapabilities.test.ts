import {
  AUTO_DETECT_LANGUAGES,
  LANGUAGE_CAPABILITIES,
  LANGUAGE_CAPABILITY_PRESET_STACKS,
  LANGUAGE_METADATA,
  MEASURED_LANGUAGE_CODES,
  PROVIDER_CAPABILITIES,
  capabilityTtsSupport,
  filterSpeakerLanguages,
  getLanguageCapability,
  getSupportedLanguages,
  groupListenerLanguages,
  listenerGroup,
  speakerListing,
  supportsAutoDetect,
} from './translationLanguages';

describe('translation language capabilities', () => {
  it('rates every measured language for both managed presets', () => {
    for (const code of MEASURED_LANGUAGE_CODES) {
      expect(LANGUAGE_CAPABILITIES.system[code]).toBeDefined();
      expect(LANGUAGE_CAPABILITIES.demo[code]).toBeDefined();
      expect(LANGUAGE_METADATA[code]).toBeDefined();
    }
  });

  it('keeps the static ttsSupport table in step with the system preset', () => {
    for (const code of MEASURED_LANGUAGE_CODES) {
      expect([code, LANGUAGE_METADATA[code].ttsSupport]).toEqual([code, capabilityTtsSupport(LANGUAGE_CAPABILITIES.system[code])]);
    }
    const naturalVoice = MEASURED_LANGUAGE_CODES.filter(
      (code) => listenerGroup(LANGUAGE_CAPABILITIES.system[code]) === 'natural-voice',
    );
    expect(getSupportedLanguages().map((l) => l.code).sort()).toEqual([...naturalVoice].sort());
  });

  it('applies the listener and speaker rules', () => {
    const base = { providers: { stt: 'a', llm: 'b', tts: 'c' }, measuredAt: '' };
    expect(listenerGroup({ ...base, speak: 'none', captions: 'good', voice: 'natural' })).toBe('natural-voice');
    expect(listenerGroup({ ...base, speak: 'none', captions: 'excellent', voice: 'basic' })).toBe('captions-basic-voice');
    expect(listenerGroup({ ...base, speak: 'none', captions: 'good', voice: 'unknown' })).toBe('captions-only');
    expect(listenerGroup({ ...base, speak: 'none', captions: 'basic', voice: 'natural' })).toBe('captions-preview');
    expect(listenerGroup({ ...base, speak: 'none', captions: 'none', voice: 'natural' })).toBe('hidden');
    expect(speakerListing({ ...base, speak: 'good', captions: 'none', voice: 'none' })).toBe('yes');
    expect(speakerListing({ ...base, speak: 'basic', captions: 'none', voice: 'none' })).toBe('beta');
    expect(speakerListing({ ...base, speak: 'none', captions: 'none', voice: 'none' })).toBe('no');
  });

  it('composes custom stacks from measured providers and falls back to the system preset', () => {
    const custom = getLanguageCapability('ml', { stt: 'openai:gpt-4o-transcribe', llm: 'unknown-llm', tts: 'google:cloud-tts' });
    expect(custom.speak).toBe(PROVIDER_CAPABILITIES.stt['openai:gpt-4o-transcribe'].ml);
    expect(custom.captions).toBe(LANGUAGE_CAPABILITIES.system.ml.captions);
    expect(custom.voice).toBe(PROVIDER_CAPABILITIES.tts['google:cloud-tts'].ml.voice);
    expect(custom.providers.llm).toBe(LANGUAGE_CAPABILITIES.system.ml.providers.llm);
    expect(getLanguageCapability('pt-BR')).toBe(LANGUAGE_CAPABILITIES.system.pt);
    expect(getLanguageCapability('xx').measuredAt).toBe('');
  });

  it('uses the fallback LLM only where the main LLM is below good and the fallback is good', () => {
    const good = (t?: string) => t === 'excellent' || t === 'good';
    const llms = Object.keys(PROVIDER_CAPABILITIES.llm);
    const [main, fallback] = [llms[0], llms[llms.length - 1]];
    for (const code of MEASURED_LANGUAGE_CODES) {
      const m = PROVIDER_CAPABILITIES.llm[main][code];
      const f = PROVIDER_CAPABILITIES.llm[fallback][code];
      const c = getLanguageCapability(code, { stt: 'deepgram:nova-3', llm: main, llmFallback: fallback, tts: 'default' });
      expect([code, c.captions]).toEqual([code, !good(m) && good(f) ? f : m]);
      expect(c.providers.llmFallback).toBe(fallback);
    }
    // The system preset is reproduced exactly by composing its own stack.
    const stack = LANGUAGE_CAPABILITY_PRESET_STACKS.system;
    for (const code of MEASURED_LANGUAGE_CODES) {
      const { speak, captions, voice } = getLanguageCapability(code, { ...stack });
      const sys = LANGUAGE_CAPABILITIES.system[code];
      expect([code, speak, captions, voice]).toEqual([code, sys.speak, sys.captions, sys.voice]);
    }
  });

  it('groups and filters picker languages', () => {
    const langs = MEASURED_LANGUAGE_CODES.map((code) => ({ code, name: code }));
    const groups = groupListenerLanguages(langs);
    expect(groups.map((g) => g.group)).not.toContain('hidden');
    const grouped = groups.reduce((n, g) => n + g.languages.length, 0);
    const hidden = MEASURED_LANGUAGE_CODES.filter((c) => listenerGroup(LANGUAGE_CAPABILITIES.system[c]) === 'hidden');
    expect(grouped + hidden.length).toBe(MEASURED_LANGUAGE_CODES.length);
    const speakers = filterSpeakerLanguages([...langs, { code: 'auto', name: 'Auto' }, { code: 'xx', name: 'XX' }]);
    expect(speakers.find((l) => l.code === 'auto')).toBeUndefined();
    expect(speakers.find((l) => l.code === 'xx')?.beta).toBe(true);
    for (const l of speakers) {
      if (l.code !== 'xx') expect(speakerListing(LANGUAGE_CAPABILITIES.system[l.code])).toBe(l.beta ? 'beta' : 'yes');
    }
    expect(AUTO_DETECT_LANGUAGES.length).toBeGreaterThan(0);
    expect(supportsAutoDetect('en-US')).toBe(true);
  });

  it('uses the correct Armenian native name', () => {
    expect(LANGUAGE_METADATA.hy.nativeName).toBe('Հայերեն');
  });
});
