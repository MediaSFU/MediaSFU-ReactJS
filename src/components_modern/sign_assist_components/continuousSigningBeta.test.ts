import { DEFAULT_SIGN_ASSIST_LABELS as l } from './signAssistOptions';

// Owner, Dec 7 2026: continuous signing (sign to caption, and the voice read from it) ships labelled beta.
// Speech to sign (the avatar) is not beta.
describe('continuous signing is labelled beta, the avatar is not', () => {
  test('sign-to-caption and sign-to-voice text says beta', () => {
    for (const text of [l.captionMySigning, l.captionsTitle, l.switchDescription, l.readingSignsOf, l.voice, l.voiceOption]) {
      expect(text).toMatch(/\(beta\)/);
    }
  });

  test('speech-to-sign text does not', () => {
    for (const text of [l.signForMe, l.signForMeHelp, l.avatar, l.avatarOption, l.avatarFrameTitle, l.personalTileTitle, l.panelTitle, l.switchTitle]) {
      expect(text).not.toMatch(/beta/i);
    }
  });
});
