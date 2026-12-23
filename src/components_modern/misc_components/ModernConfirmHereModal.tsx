/**
 * ModernConfirmHereModal - Modern glassmorphic presence confirmation modal.
 *
 * A premium redesigned modal with circular countdown progress, glassmorphism effects,
 * and dark/light mode support. Confirms user presence to prevent idle disconnection.
 *
 * @module ModernConfirmHereModal
 */

import React, { useState, useEffect, useCallback, useRef, CSSProperties } from 'react';
import { Socket } from 'socket.io-client';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import { MediasfuSpacing } from '../core/theme/MediasfuSpacing';
import { MediasfuTypography } from '../core/theme/MediasfuTypography';

export interface ModernConfirmHereModalOptions {
  isConfirmHereModalVisible: boolean;
  onConfirmHereClose: () => void;
  countdownDuration?: number;
  socket: Socket;
  localSocket?: Socket;
  roomName: string;
  member: string;
  position?: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'center';
  onTimeout?: () => void;
  /** Called when user opts out of future confirm-here prompts for this session */
  onSuppressConfirmHere?: () => void;
  // Modern UI props
  isDarkMode?: boolean;
}

export type ModernConfirmHereModalType = (options: ModernConfirmHereModalOptions) => React.JSX.Element;

/**
 * ModernConfirmHereModal component
 *
 * Displays a premium glassmorphic modal with circular countdown timer.
 * Users must confirm their presence before the countdown expires.
 */
const ModernConfirmHereModal: React.FC<ModernConfirmHereModalOptions> = ({
  isConfirmHereModalVisible,
  onConfirmHereClose,
  countdownDuration = 120,
  socket,
  localSocket,
  roomName,
  member,
  onTimeout,
  onSuppressConfirmHere,
  isDarkMode = false,
}) => {
  const [counter, setCounter] = useState(countdownDuration);
  const [isMounted, setIsMounted] = useState(false);
  const [doNotShowAgain, setDoNotShowAgain] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const handleTimeoutRef = useRef<() => void>(() => {});

  // Calculate progress for circular indicator
  const progress = counter / countdownDuration;
  const circumference = 2 * Math.PI * 45; // radius = 45
  const strokeDashoffset = circumference * (1 - progress);

  const clearCountdown = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const emitDisconnect = useCallback(() => {
    socket?.emit('disconnectUser', {
      member,
      roomName,
      ban: false,
    });

    try {
      if (localSocket?.id) {
        localSocket.emit('disconnectUser', {
          member,
          roomName,
          ban: false,
        });
      }
    } catch {
      // Ignore local socket errors
    }
  }, [socket, localSocket, member, roomName]);

  const confirmAndClose = useCallback(() => {
    clearCountdown();
    onConfirmHereClose();
  }, [clearCountdown, onConfirmHereClose]);

  const handleSuppressAndConfirm = useCallback(() => {
    if (doNotShowAgain) {
      onSuppressConfirmHere?.();
    }
    confirmAndClose();
  }, [doNotShowAgain, onSuppressConfirmHere, confirmAndClose]);

  // Keep handleTimeoutRef updated with latest callbacks
  useEffect(() => {
    handleTimeoutRef.current = () => {
      emitDisconnect();
      onTimeout?.();
      confirmAndClose();
    };
  }, [emitDisconnect, onTimeout, confirmAndClose]);

  const handleConfirm = useCallback(() => {
    handleSuppressAndConfirm();
  }, [handleSuppressAndConfirm]);

  // Reset counter when duration changes or modal opens
  useEffect(() => {
    setCounter(countdownDuration);
  }, [countdownDuration, isConfirmHereModalVisible]);

  // Start/stop countdown based on visibility - matches non-modern logic exactly
  useEffect(() => {
    if (!isConfirmHereModalVisible) {
      setIsMounted(false);
      clearCountdown();
      return;
    }

    setIsMounted(true);
    clearCountdown();

    let timeRemaining = countdownDuration;
    setCounter(countdownDuration);

    timerRef.current = setInterval(() => {
      timeRemaining -= 1;
      setCounter(Math.max(timeRemaining, 0));

      if (timeRemaining <= 0) {
        clearCountdown();
        handleTimeoutRef.current();
      }
    }, 1000);

    return () => {
      clearCountdown();
    };
  }, [clearCountdown, countdownDuration, isConfirmHereModalVisible]);

  if (!isConfirmHereModalVisible) {
    return null;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // STYLES
  // ─────────────────────────────────────────────────────────────────────────
  const overlayStyle: CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: isDarkMode ? 'rgba(0, 0, 0, 0.75)' : 'rgba(0, 0, 0, 0.5)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    opacity: isMounted ? 1 : 0,
    transition: 'opacity 0.3s ease-out',
  };

  const contentStyle: CSSProperties = {
    width: 340,
    padding: `${MediasfuSpacing.xl}px ${MediasfuSpacing.xl}px ${MediasfuSpacing.lg}px`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: MediasfuSpacing.md,
    transform: isMounted ? 'scale(1) translateY(0)' : 'scale(0.9) translateY(20px)',
    transition: 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
    background: isDarkMode 
      ? `linear-gradient(135deg, ${MediasfuColors.hexToRgba(MediasfuColors.surfaceDark, 0.95)}, ${MediasfuColors.hexToRgba(MediasfuColors.backgroundDark, 0.95)})`
      : 'linear-gradient(135deg, rgba(255, 255, 255, 0.95), rgba(241, 245, 249, 0.95))',
    borderRadius: 20,
    border: isDarkMode 
      ? '1px solid rgba(255, 255, 255, 0.1)' 
      : '1px solid rgba(0, 0, 0, 0.08)',
    boxShadow: isDarkMode 
      ? '0 20px 60px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.05)'
      : '0 20px 60px rgba(0, 0, 0, 0.15), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
  };

  const progressContainerStyle: CSSProperties = {
    position: 'relative',
    width: 100,
    height: 100,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const counterTextStyle: CSSProperties = {
    position: 'absolute',
    ...MediasfuTypography.getHeadlineLarge(isDarkMode),
    fontSize: MediasfuTypography.sizeDisplay,
    fontWeight: 700,
    color: counter <= 30
      ? MediasfuColors.danger
      : counter <= 60
        ? MediasfuColors.warning
        : (isDarkMode ? MediasfuColors.textPrimaryDark : MediasfuColors.textPrimary),
  };

  const titleStyle: CSSProperties = {
    ...MediasfuTypography.getTitleLarge(isDarkMode),
    textAlign: 'center',
    marginBottom: MediasfuSpacing.xs,
  };

  const messageStyle: CSSProperties = {
    ...MediasfuTypography.getBodyMedium(isDarkMode),
    textAlign: 'center',
    opacity: 0.8,
    lineHeight: 1.5,
  };

  const buttonStyle: CSSProperties = {
    width: '100%',
    // Deliberately shallow: this is a single confirmation, not a primary CTA,
    // and the previous 16px vertical padding made it the heaviest thing on a
    // card whose real subject is the countdown.
    padding: '11px 20px',
    borderRadius: 10,
    border: 'none',
    background: `linear-gradient(135deg, ${MediasfuColors.success} 0%, ${MediasfuColors.successDark} 100%)`,
    color: '#ffffff',
    fontSize: MediasfuTypography.sizeTitleSmall,
    fontWeight: 600,
    letterSpacing: 0.2,
    lineHeight: 1.2,
    cursor: 'pointer',
    transition: 'transform 0.2s ease, box-shadow 0.3s ease',
    // Tinted with the button's own colour so it reads as lit rather than
    // dropped onto the card.
    boxShadow: `0 6px 18px ${MediasfuColors.success}59, 0 1px 2px rgba(0,0,0,0.18)`,
  };

  const warningStyle: CSSProperties = {
    ...MediasfuTypography.getBodySmall(isDarkMode),
    fontSize: MediasfuTypography.sizeBodySmall,
    letterSpacing: 0.1,
    color: counter <= 30
      ? MediasfuColors.danger
      : (isDarkMode ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)'),
    textAlign: 'center',
    marginTop: 2,
  };

  // Get stroke color based on time remaining
  const getStrokeColor = (): string => {
    if (counter <= 30) return MediasfuColors.danger;
    if (counter <= 60) return MediasfuColors.warning;
    return MediasfuColors.primary;
  };

  const handleOverlayClick = () => {
    handleConfirm();
  };

  return (
    <div style={overlayStyle} onClick={handleOverlayClick}>
      <div onClick={(e) => e.stopPropagation()} style={contentStyle}>
        {/* Circular Progress */}
        <div style={progressContainerStyle}>
          <svg width="100" height="100" style={{ transform: 'rotate(-90deg)' }}>
            {/* Background circle */}
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke={isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'}
              strokeWidth="6"
            />
            {/* Progress circle */}
            <circle
              cx="50"
              cy="50"
              r="45"
              fill="none"
              stroke={getStrokeColor()}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{
                transition: 'stroke-dashoffset 1s linear, stroke 0.3s ease',
                filter: `drop-shadow(0 0 6px ${getStrokeColor()}80)`,
              }}
            />
          </svg>
          <span style={counterTextStyle}>{counter}</span>
        </div>

        <h3 style={titleStyle}>Are You Still Here?</h3>

        <p style={messageStyle}>
          Please confirm your presence to stay connected to the meeting.
        </p>

        {/* Don't show again checkbox */}
        {onSuppressConfirmHere && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              fontSize: MediasfuTypography.sizeBodyCompact,
              color: isDarkMode ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.6)',
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={doNotShowAgain}
              onChange={(e) => setDoNotShowAgain(e.target.checked)}
              style={{ accentColor: MediasfuColors.primary, width: 16, height: 16, cursor: 'pointer' }}
            />
            Don&apos;t show again this session
          </label>
        )}

        <button
          onClick={handleConfirm}
          style={buttonStyle}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.boxShadow = '0 6px 20px rgba(0,0,0,0.22)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.18)';
          }}
        >
          I&apos;m Here
        </button>

        <p style={warningStyle}>
          {counter <= 30
            ? '⚠️ You will be disconnected soon!'
            : 'Time remaining before automatic disconnect'}
        </p>
      </div>
    </div>
  );
};

export default ModernConfirmHereModal;
export { ModernConfirmHereModal };