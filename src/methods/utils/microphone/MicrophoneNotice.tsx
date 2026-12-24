import React, { useState } from 'react';
import type { MicrophoneNoticeKind } from './useMicrophoneWatch';

export interface MicrophoneNoticeOptions {
  notice: MicrophoneNoticeKind;
  /** Takes the microphone again. It runs from the tap: some phones need that. */
  onRestart: () => Promise<boolean>;
}

const TEXT = {
  failed: ['Your microphone has stopped', 'The others cannot hear you.'],
  interrupted: ['Your device holds the microphone', 'The others cannot hear you. A phone call or another app may be using it.'],
  restarting: ['Restarting your microphone', 'One moment, please.'],
} as const;

/** Says that nobody hears this person, and offers the way out. Without a problem it shows nothing. */
export const MicrophoneNotice: React.FC<MicrophoneNoticeOptions> = ({ notice, onRestart }) => {
  const [busy, setBusy] = useState(false);
  if (!notice) return null;
  const [title, text] = TEXT[notice];
  const waiting = busy || notice === 'restarting';
  return (
    <div
      role="alert"
      style={{
        position: 'fixed', left: '50%', bottom: 76, transform: 'translateX(-50%)', zIndex: 10001, boxSizing: 'border-box',
        width: 'min(440px, calc(100vw - 24px))', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14, padding: '14px 16px',
        borderRadius: 16, background: '#fff7ed', color: '#431407', border: '1px solid #fdba74',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)', fontFamily: 'inherit', textAlign: 'left',
      }}
    >
      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.35 }}>{title}</div>
        <div style={{ fontSize: 14, lineHeight: 1.4, marginTop: 2 }}>{text}</div>
      </div>
      <button
        type="button"
        disabled={waiting}
        onClick={() => {
          setBusy(true);
          void onRestart().finally(() => setBusy(false));
        }}
        style={{
          minHeight: 44, padding: '0 18px', borderRadius: 12, border: 0, background: '#9a3412', color: '#ffffff', fontWeight: 600,
          fontSize: 15, fontFamily: 'inherit', cursor: waiting ? 'default' : 'pointer', opacity: waiting ? 0.7 : 1,
        }}
      >
        {waiting ? 'Restarting…' : 'Restart microphone'}
      </button>
    </div>
  );
};
