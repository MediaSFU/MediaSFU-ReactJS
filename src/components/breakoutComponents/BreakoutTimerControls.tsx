import React, { useEffect, useState } from 'react';
import {
  BREAKOUT_DURATION_CHOICES,
  BREAKOUT_WARNING_MS,
  breakoutRemainingMs,
  formatBreakoutRemaining,
  subscribeBreakoutTimer,
} from '../../methods/breakoutRoomsMethods/breakoutTimer';

/**
 * breakout-rooms-v2: time left on the server-owned breakout timer, ticking once a second. Renders nothing when no timer
 * runs. Used in the room label of the participant's own room and in the host's breakout modals.
 */
export const useBreakoutCountdown = (): number | null => {
  const [remaining, setRemaining] = useState<number | null>(() => breakoutRemainingMs());
  useEffect(() => {
    const tick = () => setRemaining(breakoutRemainingMs());
    const unsubscribe = subscribeBreakoutTimer(tick);
    const interval = setInterval(tick, 1000);
    tick();
    return () => { unsubscribe(); clearInterval(interval); };
  }, []);
  return remaining;
};

export interface BreakoutCountdownProps {
  className?: string;
  style?: React.CSSProperties;
  /** Text before the time, e.g. "Ends in". */
  prefix?: string;
}

export const BreakoutCountdown: React.FC<BreakoutCountdownProps> = ({ className, style, prefix }) => {
  const remaining = useBreakoutCountdown();
  if (remaining === null) return null;
  const warning = remaining <= BREAKOUT_WARNING_MS;
  return (
    <span
      className={className}
      role="timer"
      aria-live={warning ? 'polite' : 'off'}
      data-warning={warning ? 'true' : undefined}
      style={{ fontVariantNumeric: 'tabular-nums', fontWeight: warning ? 700 : undefined, color: warning ? '#d64545' : undefined, ...style }}
    >
      {prefix ? `${prefix} ` : ''}{formatBreakoutRemaining(remaining)}
    </span>
  );
};

export interface BreakoutTimerControlsProps {
  /** Breakout rooms are running (show the countdown and +5 min) or not yet (show the duration choice). */
  running: boolean;
  durationSeconds: number;
  onDurationChange: (seconds: number) => void;
  onExtend: (addSeconds: number) => void;
  className?: string;
  style?: React.CSSProperties;
  selectClassName?: string;
  selectStyle?: React.CSSProperties;
  buttonClassName?: string;
  buttonStyle?: React.CSSProperties;
}

/** The host's timer controls: a duration before starting; while running, the time left and +5 min. */
export const BreakoutTimerControls: React.FC<BreakoutTimerControlsProps> = ({
  running, durationSeconds, onDurationChange, onExtend,
  className, style, selectClassName, selectStyle, buttonClassName, buttonStyle,
}) => {
  const remaining = useBreakoutCountdown();
  return (
    <div className={className} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', ...style }}>
      {!running ? (
        <>
          <label htmlFor="breakoutDuration">Timer:</label>
          <select
            id="breakoutDuration"
            className={selectClassName}
            style={selectStyle}
            value={durationSeconds}
            onChange={(e) => onDurationChange(Number(e.target.value))}
          >
            {BREAKOUT_DURATION_CHOICES.map((c) => (
              <option key={c.seconds} value={c.seconds}>{c.label}</option>
            ))}
          </select>
        </>
      ) : (
        <>
          <span>{remaining === null ? 'No timer' : <>Ends in <BreakoutCountdown /></>}</span>
          <button type="button" className={buttonClassName} style={buttonStyle} onClick={() => onExtend(300)}>
            +5 min
          </button>
        </>
      )}
    </div>
  );
};

export default BreakoutTimerControls;
