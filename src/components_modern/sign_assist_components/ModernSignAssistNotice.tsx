import React from 'react';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import { resolveSignAssistUi, type SignAssistUiOptions } from './signAssistOptions';
import { DEFAULT_SIGN_CREDIT_PURCHASE_URL, signAssistRefusalCopy } from './signAssistUi';

export interface ModernSignAssistNoticeOptions {
  code?: string | null;
  serverMessage?: string | null;
  /** Where to buy sign credit. `null` hides the link (for example in a store build). */
  purchaseUrl?: string | null;
  isDarkMode?: boolean;
  /** Offered as "Create without the assistant". */
  onTurnOff?: () => void;
  /** Labels (including `labels.refusals` per code), theme, classes and styles. */
  options?: SignAssistUiOptions;
}

/** A refused sign assist create, in plain words, with the purchase link where credit or access fixes it. */
export const ModernSignAssistNotice: React.FC<ModernSignAssistNoticeOptions> = ({
  code, serverMessage, purchaseUrl = DEFAULT_SIGN_CREDIT_PURCHASE_URL, isDarkMode = true, onTurnOff, options,
}) => {
  const base = signAssistRefusalCopy(code, serverMessage);
  if (!base) return null;
  const ui = resolveSignAssistUi(options, isDarkMode);
  const { labels: l, theme: t } = ui;
  const copy = { ...base, ...ui.refusal(base.code, base)! };
  const text = isDarkMode ? '#fde8e8' : '#7f1d1d';
  return (
    <div
      role="alert"
      data-testid="sign-assist-notice"
      data-code={copy.code}
      className={ui.className('notice')}
      style={ui.style('notice', {
        width: '100%', boxSizing: 'border-box', borderRadius: t.radius, padding: '12px 14px', textAlign: 'left',
        border: `1px solid ${isDarkMode ? 'rgba(248,113,113,0.45)' : 'rgba(220,38,38,0.35)'}`,
        background: isDarkMode ? 'rgba(127,29,29,0.28)' : 'rgba(254,226,226,0.9)',
        color: text, display: 'flex', flexDirection: 'column', gap: 6,
      })}
    >
      <div style={{ fontWeight: 700, fontSize: 14 }}>{copy.title}</div>
      <div style={{ fontSize: 13, lineHeight: 1.45 }}>{copy.message}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 2 }}>
        {copy.needsCredit && purchaseUrl && (
          <a
            href={purchaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background: options?.theme?.accent || `linear-gradient(135deg, ${MediasfuColors.primary} 0%, ${MediasfuColors.secondary} 100%)`,
              color: '#ffffff', borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 600, textDecoration: 'none',
            }}
          >
            {copy.code === 'SIGN_ASSIST_NOT_ENABLED' || copy.code === 'SIGN_ASSIST_SUBSCRIPTION_REQUIRED' ? l.openDashboard : l.buyCredit}
          </a>
        )}
        {onTurnOff && (
          <button
            type="button"
            onClick={onTurnOff}
            style={{
              background: 'transparent', color: text, border: `1px solid ${isDarkMode ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.25)'}`,
              borderRadius: 8, padding: '5px 12px', fontSize: 13, cursor: 'pointer',
            }}
          >
            {l.createWithout}
          </button>
        )}
        <span style={{ fontSize: 11, opacity: 0.7 }}>{copy.code}</span>
      </div>
    </div>
  );
};

export default ModernSignAssistNotice;
