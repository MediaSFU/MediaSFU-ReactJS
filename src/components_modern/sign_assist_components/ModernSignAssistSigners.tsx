import React, { useId, useState } from 'react';
import { resolveSignAssistUi, type ResolvedSignAssistUi, type SignAssistUiOptions } from './signAssistOptions';
import { SIGN_ASSIST_MEMBER, signAssistReadsSigning, signerNameProblem, type SignerNameProblem } from './signAssistUi';
import type { SignAssistController } from './useSignAssist';

const problemText = (ui: ResolvedSignAssistUi, p: SignerNameProblem | null): string => {
  switch (p) {
    case 'format': return ui.labels.signerFormat;
    case 'reserved': return ui.labels.signerReserved;
    case 'duplicate': return ui.labels.signerDuplicate;
    case 'full': return ui.labels.signerFull;
    default: return '';
  }
};

export interface ModernSignAssistSignersInputOptions {
  /** The names listed now. */
  signers: string[];
  onChange: (signers: string[]) => void;
  /** Marked "(you)" in the list. */
  hostName?: string;
  /** People in the room now, offered as tick boxes (the assistant itself is left out). */
  participants?: string[];
  disabled?: boolean;
  isDarkMode?: boolean;
  options?: SignAssistUiOptions;
}

/**
 * Who signs: the names listed, a box to add a name (checked as it is typed: 2-10 letters or digits, starting with a
 * letter, at most 4), and, in the room, the people present as tick boxes. A guest who is not here yet is added by the
 * exact name they will join with.
 */
export const ModernSignAssistSignersInput: React.FC<ModernSignAssistSignersInputOptions> = ({
  signers, onChange, hostName, participants, disabled = false, isDarkMode = true, options,
}) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const [draft, setDraft] = useState('');
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const typed = draft.trim();
  const problem = typed ? signerNameProblem(typed, signers) : null;
  const add = () => {
    if (!typed || signerNameProblem(typed, signers)) return;
    onChange([...signers, typed]);
    setDraft('');
  };
  const present = (participants || []).filter((p) => p && p.toLowerCase() !== SIGN_ASSIST_MEMBER);
  const presentLower = present.map((p) => p.toLowerCase());
  const absent = signers.filter((s) => !presentLower.includes(s.toLowerCase()));
  const toggle = (name: string, on: boolean) => {
    if (on) {
      if (!signerNameProblem(name, signers)) onChange([...signers, name]);
    } else {
      onChange(signers.filter((s) => s.toLowerCase() !== name.toLowerCase()));
    }
  };
  const chip = (name: string) => (
    <span key={name} data-signer={name}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 999, padding: '2px 4px 2px 10px', fontSize: 12,
        border: `1px solid ${t.border}`, background: t.surface, color: t.text }}>
      {name}{hostName && name.toLowerCase() === hostName.toLowerCase() ? ` ${l.signerYou}` : ''}
      <button type="button" aria-label={l.signerRemove(name)} disabled={disabled}
        onClick={() => onChange(signers.filter((s) => s !== name))}
        style={{ border: 'none', background: 'transparent', color: t.mutedText, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: '0 4px' }}>
        ×
      </button>
    </span>
  );

  return (
    <div data-testid="sign-assist-signers" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {present.length > 0 && (
        <fieldset style={{ border: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <legend style={{ fontSize: 12, color: t.mutedText, padding: 0, marginBottom: 2 }}>{l.inRoomNow}</legend>
          {present.map((p) => {
            const on = signers.some((s) => s.toLowerCase() === p.toLowerCase());
            const usable = on || !signerNameProblem(p, signers);
            return (
              <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: usable ? t.text : t.mutedText }}>
                <input type="checkbox" checked={on} disabled={disabled || !usable} onChange={(e) => toggle(p, e.target.checked)} />
                {p}{hostName && p.toLowerCase() === hostName.toLowerCase() ? ` ${l.signerYou}` : ''}
              </label>
            );
          })}
        </fieldset>
      )}
      {(present.length ? absent : signers).length > 0 && (
        <div>
          {present.length > 0 && <div style={{ fontSize: 12, color: t.mutedText, marginBottom: 4 }}>{l.notHereYet}</div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{(present.length ? absent : signers).map(chip)}</div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        <input id={inputId} type="text" value={draft} disabled={disabled} aria-label={l.signerInputLabel}
          placeholder={l.signerInputPlaceholder} maxLength={10} autoComplete="off" spellCheck={false}
          aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${errorId} ${hintId}` : hintId}
          onChange={(e) => setDraft(e.target.value.replace(/\s/g, ''))}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          style={{ flex: 1, minWidth: 0, borderRadius: 8, padding: '6px 10px', fontSize: 13, color: t.text,
            background: isDarkMode ? 'rgba(0,0,0,0.25)' : '#fff', border: `1px solid ${problem ? t.danger : t.border}` }} />
        <button type="button" onClick={add} disabled={disabled || !typed || !!problem}
          style={{ borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 600, border: 'none', color: '#fff',
            background: t.accent, opacity: disabled || !typed || problem ? 0.5 : 1, cursor: 'pointer' }}>
          {l.signerAdd}
        </button>
      </div>
      {problem && <div id={errorId} role="alert" style={{ fontSize: 12, color: t.danger }}>{problemText(ui, problem)}</div>}
      <div id={hintId} style={{ fontSize: 12, color: t.mutedText }}>{l.signersHint}</div>
    </div>
  );
};

export interface SignAssistSignersPickerProps {
  assist: SignAssistController;
  /** People in the room now (names). */
  participants?: string[];
  /** Read the people in the room when the picker opens (instead of `participants`). */
  getParticipants?: () => string[];
  /** The local user's name, marked "(you)". */
  hostName?: string;
  options?: SignAssistUiOptions;
  isDarkMode?: boolean;
}

/**
 * "Who signs" in the room panel: the signers now and a way to change them while the room runs. Saving calls
 * `assist.updateSigners` (`POST /v1/rooms/:room/sign-assist/signers`); the panel then shows the new rate. Replace it with
 * `uiOverrides.signAssistSignersPicker`. Shows nothing when MediaSFU says the assistant reads nobody's signing
 * (`readsSigning: false`, an avatar-only sign language such as BSL): MediaSFU refuses signers there.
 */
export const ModernSignAssistSignersPicker: React.FC<SignAssistSignersPickerProps> = ({
  assist, participants: given, getParticipants, hostName, options, isDarkMode = true,
}) => {
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const current = assist.status?.signers || [];
  const [editing, setEditing] = useState<string[] | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [seen, setSeen] = useState<string[] | undefined>(undefined);
  const participants = seen ?? given;
  const voice = assist.status?.voice === true;
  const avatar = assist.status?.avatar !== false;
  if (!assist.status || assist.status.state === 'ended' || !signAssistReadsSigning(assist.status, assist.initial)) return null;

  const save = async () => {
    if (!editing) return;
    const r = await assist.updateSigners(editing);
    if (r.ok) {
      setEditing(null);
      setResult({ ok: true, text: l.signersSaved() });
    } else {
      const e = r.error;
      setResult({ ok: false, text: `${e.code === 'UNREACHABLE' ? l.unreachable : e.message || l.signersError}${e.code && e.code !== 'UNREACHABLE' ? ` (${e.code})` : ''}` });
    }
  };
  const blocked = editing ? (editing.length === 0 && voice ? l.voiceNeedsSigner : editing.length === 0 && !avatar ? l.nothingToDo : '') : '';
  const busy = assist.busy === 'signers';

  return (
    <div data-testid="sign-assist-signers-picker" className={ui.className('signersPicker')}
      style={ui.style('signersPicker', { borderRadius: t.radius, padding: 14, border: `1px solid ${t.border}`, background: t.surface, color: t.text,
        display: 'flex', flexDirection: 'column', gap: 8 })}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: 13 }}>{l.signersTitle}</span>
        {!editing && (
          <button type="button" onClick={() => { setEditing(current); setResult(null); if (getParticipants) setSeen(getParticipants()); }} disabled={assist.busy !== null}
            style={{ background: 'transparent', color: t.text, border: `1px solid ${t.border}`, borderRadius: 8, padding: '4px 10px', fontSize: 12, cursor: 'pointer' }}>
            {l.changeSigners}
          </button>
        )}
      </div>
      {editing ? (
        <>
          <ModernSignAssistSignersInput signers={editing} onChange={setEditing} hostName={hostName} participants={participants}
            disabled={busy} isDarkMode={isDarkMode} options={options} />
          {editing.length === 0 && !blocked && <div style={{ fontSize: 12, color: t.mutedText }}>{l.avatarOnlyNote}</div>}
          {blocked && <div role="alert" style={{ fontSize: 12, color: t.danger }}>{blocked}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => { void save(); }} disabled={busy || !!blocked}
              style={{ background: t.accent, color: '#fff', border: 'none', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 600,
                cursor: 'pointer', opacity: busy || blocked ? 0.6 : 1 }}>
              {busy ? l.savingSigners : l.saveSigners}
            </button>
            <button type="button" onClick={() => { setEditing(null); setResult(null); }} disabled={busy}
              style={{ background: 'transparent', color: t.mutedText, border: 'none', fontSize: 13, cursor: 'pointer' }}>
              {l.cancel}
            </button>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 13 }}>{current.length ? current.join(', ') : l.avatarOnly}</div>
      )}
      {result && (
        <div role={result.ok ? 'status' : 'alert'} style={{ fontSize: 12, color: result.ok ? t.success : t.danger }}>
          {result.ok && ui.shows('rate') && assist.status?.ratePerMinuteUsd != null
            ? l.signersSaved(l.pricePerMinute(ui.money(assist.status.ratePerMinuteUsd, 'rate')))
            : result.text}
        </div>
      )}
    </div>
  );
};
