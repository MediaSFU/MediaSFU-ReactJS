import { MediasfuColors } from '../core/theme/MediasfuColors';
import React, { useId } from 'react';
import type { SignAssistLanguage } from '../../@types/types';
import { resolveSignAssistUi, type SignAssistUiOptions } from './signAssistOptions';
import { ModernSignAssistSignersInput } from './ModernSignAssistSigners';
import { findOutputLanguage, outputLanguageChoices, pickSignLanguage, resolveCreateSigners, signAssistChoiceProblem } from './signAssistUi';

export interface ModernSignAssistSwitchOptions {
  /** The switch's state and its actions: replace the part with `uiOverrides.signAssistSwitch`. */
  checked: boolean;
  onChange: (value: boolean) => void;
  avatar: boolean;
  onAvatarChange: (value: boolean) => void;
  isDarkMode?: boolean;
  disabled?: boolean;
  /** Speak what is signed into the room (costs extra a minute). Shown when `onVoiceChange` is given. */
  voice?: boolean;
  onVoiceChange?: (value: boolean) => void;
  /**
   * Whose signing is read. `null` (or unset) means the host alone, by `hostName`. Shown when `onSignersChange` is given.
   * Guests are named by the exact name they will join with.
   */
  signers?: string[] | null;
  onSignersChange?: (signers: string[]) => void;
  /** The creating user's name: the default signer. */
  hostName?: string;
  /**
   * The sign languages MediaSFU offers now (`getSignAssistLanguagesOnMediaSFU`). The choice shows when there is more
   * than one and `onSignLanguageChange` is given. A language with `readsSigning: false` (BSL) is avatar only: the
   * avatar, voice and "Who signs" choices are hidden, since MediaSFU refuses them there.
   */
  signLanguages?: SignAssistLanguage[];
  /** The picked language's code; unset is the one MediaSFU marks default. */
  signLanguage?: string;
  onSignLanguageChange?: (code: string) => void;
  /**
   * The language readings come out in (captions and voice), as a code; unset or `''` is English. The choice shows when
   * `options.outputLanguages` is set and `onOutputLanguageChange` is given.
   */
  outputLanguage?: string;
  onOutputLanguageChange?: (code: string) => void;
  /** Labels, theme, classes, styles, and the billing note (hidden with `showMoney: false`). */
  options?: SignAssistUiOptions;
}

/**
 * The create screen's sign language assistant switch. The assistant reads the creator's signing into captions; with the
 * avatar on it also signs what is spoken. Paid per started minute from sign credit; the rate comes from the server.
 */
export const ModernSignAssistSwitch: React.FC<ModernSignAssistSwitchOptions> = ({
  checked, onChange, avatar, onAvatarChange, isDarkMode = true, disabled = false, options,
  voice = false, onVoiceChange, signers: chosen, onSignersChange, hostName = '',
  signLanguages, signLanguage, onSignLanguageChange, outputLanguage, onOutputLanguageChange,
}) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const groupId = useId();
  const signers = resolveCreateSigners(chosen, hostName);
  const language = pickSignLanguage(signLanguages, signLanguage);
  // MediaSFU says whether this language reads signing; one that does not (BSL) is avatar only
  const readsSigning = language ? language.readsSigning !== false : true;
  const showLanguages = !!onSignLanguageChange && (signLanguages?.length || 0) > 1 && ui.shows('signLanguageChoice');
  const outputChoices = onOutputLanguageChange && ui.shows('outputLanguageChoice')
    ? outputLanguageChoices(options?.outputLanguages, l.outputLanguageEnglish) : [];
  // Without the signers choice the server picks the creator; only check what this screen lets people choose.
  const problem = onSignersChange && readsSigning ? signAssistChoiceProblem(avatar, !!onVoiceChange && voice, signers) : null;
  const voicePrice = options?.priceHints?.voicePerMinuteUsd;
  const off = isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)';
  return (
    <div
      data-testid="sign-assist-switch"
      className={ui.className('switch')}
      style={ui.style('switch', {
        width: '100%', boxSizing: 'border-box', borderRadius: t.radius, padding: '12px 14px',
        border: `1px solid ${checked ? t.accent : isDarkMode ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)'}`,
        background: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.85)',
        display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left',
      })}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: t.text, fontWeight: 600, fontSize: 14 }}>{l.switchTitle}</div>
          <div style={{ color: t.mutedText, fontSize: 12, marginTop: 2 }}>
            {l.switchDescription}{ui.shows('billingNote') ? ` ${l.switchBillingNote}` : ''}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={l.switchTitle}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          style={{
            width: 44, height: 26, borderRadius: 13, border: 'none', padding: 0, position: 'relative', flexShrink: 0,
            cursor: disabled ? 'not-allowed' : 'pointer', background: checked ? t.accent : off, transition: 'background 0.2s ease',
          }}
        >
          <span style={{
            position: 'absolute', top: 3, left: checked ? 21 : 3, width: 20, height: 20, borderRadius: 10,
            background: '#ffffff', transition: 'left 0.2s ease', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
          }} />
        </button>
      </div>
      {checked && showLanguages && (
        <div role="radiogroup" aria-labelledby={`${groupId}-lang`} data-testid="sign-assist-languages"
          style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div id={`${groupId}-lang`} style={{ color: t.text, fontSize: 13, fontWeight: 600 }}>{l.signLanguage}</div>
          {signLanguages!.map((lang) => (
            <label key={lang.code} style={{ display: 'flex', alignItems: 'center', gap: 8, color: t.text, fontSize: 13, cursor: disabled ? 'default' : 'pointer' }}>
              <input type="radio" name={`${groupId}-lang`} value={lang.code} checked={language?.code === lang.code} disabled={disabled}
                onChange={() => onSignLanguageChange!(lang.code)} />
              {lang.label}
            </label>
          ))}
        </div>
      )}
      {checked && !readsSigning && language && (
        <div data-testid="sign-assist-language-note" style={{ color: t.mutedText, fontSize: 12 }}>{l.avatarOnlyLanguageNote(language.label)}</div>
      )}
      {checked && readsSigning && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: t.text, fontSize: 13, cursor: disabled ? 'default' : 'pointer' }}>
          <input type="checkbox" checked={avatar} disabled={disabled} onChange={(e) => onAvatarChange(e.target.checked)} aria-label={l.avatarOption} />
          {l.avatarOption}
        </label>
      )}
      {checked && readsSigning && onVoiceChange && ui.shows('voiceOption') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: t.text, fontSize: 13, cursor: disabled ? 'default' : 'pointer' }}>
            <input type="checkbox" checked={voice} disabled={disabled} onChange={(e) => onVoiceChange(e.target.checked)} aria-label={l.voiceOption} />
            {l.voiceOption}
          </label>
          <div data-testid="sign-assist-voice-note" style={{ color: t.mutedText, fontSize: 12, paddingLeft: 24 }}>
            {l.voiceOptionHelp}
            {ui.shows('voiceRate') && typeof voicePrice === 'number' ? ` ${l.voiceRateNote(ui.money(voicePrice, 'rate'))}`
              : ui.shows('billingNote') ? ` ${l.voiceRateUnknown}` : ''}
          </div>
        </div>
      )}
      {checked && readsSigning && onSignersChange && ui.shows('signersChoice') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ color: t.text, fontSize: 13, fontWeight: 600 }}>{l.signersTitle}</div>
          <ModernSignAssistSignersInput signers={signers} onChange={onSignersChange} hostName={hostName}
            disabled={disabled} isDarkMode={isDarkMode} options={options} />
          {chosen == null && signers.length === 0 && hostName.trim() !== '' && (
            <div style={{ fontSize: 12, color: t.mutedText }}>{l.hostNotSigner}</div>
          )}
          {signers.length === 0 && !problem && avatar && <div style={{ fontSize: 12, color: t.mutedText }}>{l.avatarOnlyNote}</div>}
        </div>
      )}
      {checked && readsSigning && outputChoices.length > 1 && (
        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: t.text, fontSize: 13 }}>
          <span>{l.outputLanguage}</span>
          <select aria-label={l.outputLanguage} data-testid="sign-assist-output-language-choice" disabled={disabled}
            value={findOutputLanguage(outputChoices, outputLanguage)?.code ?? outputLanguage}
            onChange={(e) => onOutputLanguageChange!(e.target.value)}
            style={{ background: isDarkMode ? MediasfuColors.surfaceDark : '#fff', color: t.text, border: `1px solid ${t.border}`, borderRadius: 8, padding: '6px 10px', fontSize: 13, maxWidth: 200 }}>
            {!findOutputLanguage(outputChoices, outputLanguage) && <option value={outputLanguage}>{outputLanguage}</option>}
            {outputChoices.map((o) => <option key={o.code || 'en'} value={o.code}>{o.label}</option>)}
          </select>
        </label>
      )}
      {checked && problem && (
        <div role="alert" data-testid="sign-assist-choice-problem" style={{ fontSize: 12, color: t.danger }}>
          {problem === 'voiceNeedsSigner' ? l.voiceNeedsSigner : l.nothingToDo}
        </div>
      )}
    </div>
  );
};

export default ModernSignAssistSwitch;
