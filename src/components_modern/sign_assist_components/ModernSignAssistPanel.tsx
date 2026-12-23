import { MediasfuColors } from '../core/theme/MediasfuColors';
import React, { useRef, useMemo, useState } from 'react';
import type { CustomComponentOverride } from '../../@types/types';
import { renderWithOverride, withOverride } from '../../components/mediasfuComponents/overrideHelpers';
import type { SignAssistOnMediaSFUType, UpdateSignAssistOutputLanguageType, UpdateSignAssistSignersType } from '../../methods/utils/signAssistOnMediaSFU';
import type { SignAssistCreateResult } from '../../@types/types';
import type { ModernSignAssistNoticeOptions } from './ModernSignAssistNotice';
import type { ModernSignAssistSwitchOptions } from './ModernSignAssistSwitch';
import { ModernSignAssistSignersPicker, type SignAssistSignersPickerProps } from './ModernSignAssistSigners';
import type { SignAvatarFrameProps } from './ModernSignAvatarDock';
import { resolveSignAssistUi, type ResolvedSignAssistUi, type SignAssistUiOptions } from './signAssistOptions';
import {
  findOutputLanguage, outputLanguageChoices, outputLanguageLabel, signAssistReadsSigning, signAssistRefusalCopy, type SignAssistCaption,
} from './signAssistUi';
import { useSignAssist, type SignAssistController } from './useSignAssist';

/** What every replaceable sign assist part gets: the live state with its actions, the options and dark mode. */
export interface SignAssistPartProps {
  assist: SignAssistController;
  options?: SignAssistUiOptions;
  isDarkMode?: boolean;
}

export interface SignAssistCaptionsProps extends SignAssistPartProps {
  captions: SignAssistCaption[];
}

export interface SignAssistPanelViewProps extends SignAssistPartProps {
  captions: SignAssistCaption[];
  overrides?: SignAssistOverrides;
  /** People in the room now, for the "Who signs" picker. */
  participants?: string[];
  /** Read the people in the room when the picker opens (instead of `participants`). */
  getParticipants?: () => string[];
  /** The local user's name, marked "(you)" in the picker. */
  hostName?: string;
}

/**
 * Replace or hide any sign assist part (`render: () => null` hides it). These are `uiOverrides` entries of
 * ModernMediasfuGeneric.
 */
export interface SignAssistOverrides {
  signAssistPanel?: CustomComponentOverride<SignAssistPanelViewProps>;
  signAssistStatusPill?: CustomComponentOverride<SignAssistPartProps>;
  signAssistCaptions?: CustomComponentOverride<SignAssistCaptionsProps>;
  signAssistSwitch?: CustomComponentOverride<ModernSignAssistSwitchOptions>;
  signAssistNotice?: CustomComponentOverride<ModernSignAssistNoticeOptions>;
  /** "Who signs" in the room panel: the signers and the change while the room runs. */
  signAssistSignersPicker?: CustomComponentOverride<SignAssistSignersPickerProps>;
  /** The undocked signing avatar: the floating frame (and the pop-out window's content). */
  signAssistAvatarFrame?: CustomComponentOverride<SignAvatarFrameProps>;
  /** The participant's "Sign for me" and "Caption my signing (beta)" toggles (`signAssistOptions.personalSignAssist`). Continuous signing (sign to caption) is beta. */
  personalSignAssistPanel?: CustomComponentOverride<import('./ModernPersonalSignAssist').PersonalSignAssistPanelProps>;
  /** The private "Sign for me" avatar tile, only on this participant's screen. */
  personalSignAvatarTile?: CustomComponentOverride<import('./ModernPersonalSignAssist').PersonalSignAvatarTileProps>;
}

export interface ModernSignAssistPanelOptions {
  roomName: string;
  apiUserName: string;
  apiKey: string;
  localLink?: string;
  /** What the create answered about the assistant, shown until the first status read. */
  initial?: SignAssistCreateResult | null;
  /** The assistant's recent captions in this room, newest last. */
  captions?: SignAssistCaption[];
  isDarkMode?: boolean;
  /** Seconds between status reads while the assistant is in the room. 0 turns reading off. Default 10. */
  refreshSeconds?: number;
  getSignAssistStatus?: SignAssistOnMediaSFUType;
  stopSignAssist?: SignAssistOnMediaSFUType;
  /** Override the signers change (default `updateSignAssistSignersOnMediaSFU`). */
  updateSignAssistSigners?: UpdateSignAssistSignersType;
  /** Override the output language change (default `updateSignAssistOutputLanguageOnMediaSFU`). */
  updateSignAssistOutputLanguage?: UpdateSignAssistOutputLanguageType;
  /** People in the room now (names), for the "Who signs" picker. */
  participants?: string[];
  /** Read the people in the room when the picker opens (instead of `participants`). */
  getParticipants?: () => string[];
  /** The local user's name. */
  hostName?: string;
  /** What people see: hidden fields, money, labels, extra rows, theme, classes and styles. */
  options?: SignAssistUiOptions;
  /** Replaced parts (from `uiOverrides`). */
  overrides?: SignAssistOverrides;
}

const stateLabel = (ui: ResolvedSignAssistUi, state: string | undefined) => {
  const l = ui.labels;
  switch (state) {
    case 'starting': return l.stateStarting;
    case 'joining': return l.stateJoining;
    case 'joined': return l.stateJoined;
    case 'ended': return l.stateEnded;
    case 'refused': return l.stateRefused;
    case undefined: return l.stateReading;
    default: return state;
  }
};

/** The state pill: "In the room", "Ended"… */
export const ModernSignAssistStatusPill: React.FC<SignAssistPartProps> = ({ assist, options, isDarkMode = true }) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { state } = assist;
  const bg = state === 'joined' ? ui.theme.success : state === 'ended' || state === 'refused' ? '#64748b' : ui.theme.accent;
  return (
    <span
      data-testid="sign-assist-state"
      data-state={state || 'unknown'}
      className={ui.className('pill')}
      style={ui.style('pill', { background: bg, color: '#fff', borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 700 })}
    >
      {stateLabel(ui, state)}
    </span>
  );
};

/** The captions the assistant wrote from signing, newest first. */
export const ModernSignAssistCaptions: React.FC<SignAssistCaptionsProps> = ({ captions, options, isDarkMode = true }) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const t = ui.theme;
  return (
    <div
      className={ui.className('captions')}
      style={ui.style('captions', { borderRadius: t.radius, padding: 14, border: `1px solid ${t.border}`, background: t.surface, color: t.text })}
    >
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{ui.labels.captionsTitle}</div>
      {captions.length ? (
        <div data-testid="sign-assist-captions" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 260, overflowY: 'auto' }}>
          {captions.slice().reverse().map((c, i) => (
            <div key={`${c.at}-${i}`} style={{ fontSize: 13 }}>
              <span style={{ color: t.mutedText }}>{c.speakerName}: </span>{c.text}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: t.mutedText }}>{ui.labels.captionsEmpty}</div>
      )}
    </div>
  );
};

/** The SDK's panel: state, minutes, charge, your rows, Stop, and captions. Replace it with `uiOverrides.signAssistPanel`. */
export const ModernSignAssistPanelView: React.FC<SignAssistPanelViewProps> = ({
  assist, captions, options, isDarkMode = true, overrides, participants, getParticipants, hostName,
}) => {
  const [confirmStop, setConfirmStop] = useState(false);
  const [languageRefusal, setLanguageRefusal] = useState({ room: '', text: '' });
  const roomNow = useRef(assist.roomName);
  roomNow.current = assist.roomName;
  const languageError = languageRefusal.room === assist.roomName ? languageRefusal.text : '';
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const { status, initial, error, busy, refusal } = assist;
  // what MediaSFU says this assistant can do: an avatar-only sign language (BSL) reads nobody's signing, so the
  // signers, voice and the captions from signing are left out
  const readsSigning = signAssistReadsSigning(status, initial);
  const languageLabel = status?.signLanguageLabel ?? initial?.signLanguageLabel;
  // the language readings come out in: an older server does not say, and then there is no row and no choice
  const outputLanguage = status?.outputLanguage;
  const saysOutput = readsSigning && typeof outputLanguage === 'string' && ui.shows('outputLanguage');
  const outputChoices = saysOutput && status?.state === 'joined' ? outputLanguageChoices(options?.outputLanguages, l.outputLanguageEnglish) : [];
  const outputName = outputLanguageLabel(outputLanguage, options?.outputLanguages, l.outputLanguageEnglish);
  const changeOutputLanguage = async (code: string) => {
    const room = assist.roomName;
    setLanguageRefusal({ room: '', text: '' });
    const r = await assist.updateOutputLanguage(code);
    if (r.ok || roomNow.current !== room) return;
    const e = r.error;
    setLanguageRefusal({ room, text: e.code === 'UNREACHABLE' ? l.unreachable
      : (e.code !== 'SIGN_ASSIST_INVALID' && ui.refusal(e.code, signAssistRefusalCopy(e.code, e.message))?.message) || l.outputLanguageError });
  };

  const card = ui.style('card', { borderRadius: t.radius, padding: 14, border: `1px solid ${t.border}`, background: t.surface });
  const row = (key: string, k: React.ReactNode, v: React.ReactNode) => (
    <div key={key} data-row={key} className={ui.className('row')}
      style={ui.style('row', { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '4px 0' })}>
      <span style={{ color: t.mutedText }}>{k}</span><span style={{ color: t.text, fontWeight: 600, textAlign: 'right' }}>{v}</span>
    </div>
  );
  const rate = status?.ratePerMinuteUsd ?? initial?.ratePerMinuteUsd;
  const extra = options?.extraRows ? options.extraRows(assist) : [];
  const errorText = error ? (error.code === 'UNREACHABLE' ? l.unreachable : error.message || l.readError) : '';
  const stopNote = ui.shows('billingNote') ? `${l.stopNote} ${l.billingStopNote}` : l.stopNote;
  const pillProps: SignAssistPartProps = { assist, options, isDarkMode };

  return (
    <div data-testid="sign-assist-panel" className={ui.className('panel')}
      style={ui.style('panel', { display: 'flex', flexDirection: 'column', gap: 12, color: t.text })}>
      <div style={card} className={ui.className('card')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          {renderWithOverride(overrides?.signAssistStatusPill, ModernSignAssistStatusPill, pillProps)}
          {ui.shows('assistant') && <span style={{ color: t.mutedText, fontSize: 12 }}>{l.asMember(assist.member)}</span>}
        </div>
        {status ? (
          <>
            {ui.shows('minutes') && row('minutes', l.minutes, status.minutes)}
            {ui.shows('charged') && row('charged', l.charged, ui.money(status.chargedUsd, 'charged'))}
            {ui.shows('rate') && row('rate', status.voice ? l.rateWithVoice : l.rate, l.pricePerMinute(ui.money(status.ratePerMinuteUsd, 'rate')))}
            {ui.shows('creditCovers') && row('creditCovers', l.creditCovers, l.minutesValue(status.maxMinutes))}
            {ui.shows('signLanguage') && languageLabel && row('signLanguage', l.signLanguage, languageLabel)}
            {readsSigning && ui.shows('readingSignsOf') && row('readingSignsOf', l.readingSignsOf, status.signers?.length ? status.signers.join(', ') : l.avatarOnly)}
            {saysOutput && (outputChoices.length > 1 || outputLanguage) && row('outputLanguage', l.outputLanguage, outputChoices.length > 1 ? (
              <select aria-label={l.outputLanguage} data-testid="sign-assist-output-language" disabled={busy !== null}
                value={findOutputLanguage(outputChoices, outputLanguage)?.code ?? outputLanguage}
                onChange={(e) => { void changeOutputLanguage(e.target.value); }}
                style={{ background: isDarkMode ? MediasfuColors.surfaceDark : '#fff', color: t.text, border: `1px solid ${t.border}`, borderRadius: 8, padding: '4px 8px', fontSize: 13, maxWidth: 180 }}>
                {!findOutputLanguage(outputChoices, outputLanguage) && <option value={outputLanguage}>{outputName}</option>}
                {outputChoices.map((o) => <option key={o.code || 'en'} value={o.code}>{o.label}</option>)}
              </select>
            ) : outputName)}
            {saysOutput && languageError && <div role="alert" style={{ fontSize: 12, color: t.danger }}>{languageError}</div>}
            {ui.shows('avatar') && row('avatar', l.avatar, status.avatar ? l.on : l.off)}
            {readsSigning && ui.shows('voice') && row('voice', l.voice, status.voice ? l.on : l.off)}
            {status.state === 'ended' && ui.shows('stopReason') && row('stopReason', l.stopped, status.stopReason ? status.stopReason.replace(/_/g, ' ') : '-')}
          </>
        ) : assist.state === 'refused' ? (
          <div style={{ fontSize: 13, color: t.mutedText }}>
            {(() => { const r = ui.refusal(initial?.reason, refusal); return r ? `${r.title}. ${r.message}` : l.noAssistant; })()}
          </div>
        ) : error ? (
          <div role="alert" style={{ fontSize: 13, color: t.danger }}>{errorText}{error.code && error.code !== 'UNREACHABLE' ? ` (${error.code})` : ''}</div>
        ) : (
          rate != null && ui.shows('rate') && row('rate', initial?.voice ? l.rateWithVoice : l.rate, l.pricePerMinute(ui.money(rate, 'rate')))
        )}
        {extra.map((r) => row(r.key, r.label, r.value))}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => { void assist.refresh(); }} disabled={busy !== null}
            style={{ background: 'transparent', color: t.text, border: `1px solid ${t.border}`, borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: busy ? 'default' : 'pointer' }}>
            {busy === 'read' ? l.reading : l.refresh}
          </button>
          {status && status.state !== 'ended' && (
            confirmStop ? (
              <>
                <button type="button" onClick={() => { setConfirmStop(false); void assist.stop(); }} disabled={busy !== null}
                  className={ui.className('stopButton')}
                  style={ui.style('stopButton', { background: '#dc2626', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' })}>
                  {busy === 'stop' ? l.stopping : l.confirmStop}
                </button>
                <button type="button" onClick={() => setConfirmStop(false)}
                  style={{ background: 'transparent', color: t.mutedText, border: 'none', fontSize: 13, cursor: 'pointer' }}>
                  {l.keep}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmStop(true)} disabled={busy !== null}
                className={ui.className('stopButton')}
                style={ui.style('stopButton', { background: 'transparent', color: t.danger, border: `1px solid ${t.danger}`, borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' })}>
                {l.stop}
              </button>
            )
          )}
        </div>
        {confirmStop && <div style={{ fontSize: 12, color: t.mutedText, marginTop: 8 }}>{stopNote}</div>}
      </div>
      {readsSigning && ui.shows('signersPicker') && renderWithOverride(overrides?.signAssistSignersPicker, ModernSignAssistSignersPicker,
        { assist, participants, getParticipants, hostName, options, isDarkMode })}
      {readsSigning && renderWithOverride(overrides?.signAssistCaptions, ModernSignAssistCaptions, { assist, captions, options, isDarkMode })}
    </div>
  );
};

/**
 * The room's sign language assistant: its state, minutes and charge so far, its captions, and Stop. Reads
 * `GET /v1/rooms/:room/sign-assist`; Stop calls `POST .../sign-assist/stop`, and billing stops with it.
 * What it shows is set by `options`; any part can be replaced through `overrides`.
 */
export const ModernSignAssistPanel: React.FC<ModernSignAssistPanelOptions> = ({
  roomName, apiUserName, apiKey, localLink, initial, captions = [], isDarkMode = true, refreshSeconds,
  getSignAssistStatus, stopSignAssist, updateSignAssistSigners, updateSignAssistOutputLanguage, participants, getParticipants, hostName, options, overrides,
}) => {
  const assist = useSignAssist({
    roomName, apiUserName, apiKey, localLink, initial,
    refreshSeconds: refreshSeconds ?? options?.refreshSeconds ?? 10,
    ...(getSignAssistStatus ? { getSignAssistStatus } : {}),
    ...(stopSignAssist ? { stopSignAssist } : {}),
    ...(updateSignAssistSigners ? { updateSignAssistSigners } : {}),
    ...(updateSignAssistOutputLanguage ? { updateSignAssistOutputLanguage } : {}),
  });
  const View = useMemo(() => withOverride(overrides?.signAssistPanel, ModernSignAssistPanelView), [overrides?.signAssistPanel]);
  return (
    <View assist={assist} captions={captions} options={options} isDarkMode={isDarkMode} overrides={overrides}
      participants={participants} getParticipants={getParticipants} hostName={hostName} />
  );
};

export default ModernSignAssistPanel;
