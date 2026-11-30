import React, { useRef, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  MS_HIDDEN_FLAG,
  ensureMotionStyles,
  msMotionCss,
  useDialogFocus,
  usePresence,
} from './MediasfuMotion';
import { GlassmorphicContainer } from '../widgets/GlassmorphicContainer';
import { PremiumButton } from '../widgets/PremiumButton';

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Split CSS into the reduced-motion block and everything else. */
const splitReduced = (css: string) => {
  const clean = stripComments(css);
  const at = clean.indexOf('@media (prefers-reduced-motion: reduce)');
  return { main: clean.slice(0, at), reduced: clean.slice(at) };
};

/** Base class names whose rules start an animation. */
const animatedClasses = (css: string): string[] => {
  const out = new Set<string>();
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = ruleRe.exec(css))) {
    const [, selector, body] = m;
    if (selector.trim().startsWith('@') || /^\s*(from|to|\d)/.test(selector)) continue;
    if (!/(^|;|\s)animation(-name)?\s*:/.test(body) || /animation\s*:\s*none/.test(body)) continue;
    if (/animation-play-state/.test(body) && !/animation\s*:/.test(body)) continue;
    selector.split(',').forEach((sel) => {
      const cls = sel.match(/\.(ms-[a-z0-9_-]+)/g);
      if (cls) out.add(cls[cls.length - 1].slice(1).split(':')[0]);
    });
  }
  return Array.from(out);
};

const keyframeProps = (css: string): Map<string, Set<string>> => {
  const out = new Map<string, Set<string>>();
  const kfRe = /@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = kfRe.exec(stripComments(css)))) {
    const props = new Set<string>();
    m[2].replace(/([a-z-]+)\s*:/g, (_, p) => {
      props.add(p);
      return '';
    });
    out.set(m[1], props);
  }
  return out;
};

const hexHue = (hex: string) => {
  const n = hex.replace('#', '');
  const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 0.12) return { hue: 0, sat: 0 };
  let hue = 0;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return { hue: (hue * 60 + 360) % 360, sat: d / max };
};

describe('MediasfuMotion sheet', () => {
  it('animates only transform-family properties and opacity', () => {
    const allowed = new Set(['opacity', 'transform', 'scale', 'translate', 'rotate']);
    keyframeProps(msMotionCss).forEach((props, name) => {
      props.forEach((p) => {
        if (!allowed.has(p)) throw new Error(`@keyframes ${name} animates ${p}`);
      });
    });
    expect(keyframeProps(msMotionCss).size).toBeGreaterThan(5);
  });

  it('switches every animated class off under reduced motion', () => {
    const { main, reduced } = splitReduced(msMotionCss);
    const animated = animatedClasses(main);
    expect(animated.length).toBeGreaterThan(5);
    animated
      .filter((c) => c !== 'ms-spin') // the spinner still turns, slowly: it shows progress
      .forEach((cls) => expect(reduced).toContain(`.${cls}`));
    expect(reduced).toMatch(/\.ms-spin\s*\{\s*animation-duration/);
  });

  it('uses no purple', () => {
    const hexes = msMotionCss.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    hexes.forEach((h) => {
      const { hue, sat } = hexHue(h);
      expect(sat > 0.3 && hue >= 250 && hue <= 320).toBe(false);
    });
  });

  it('injects once and pauses while the tab is hidden', () => {
    ensureMotionStyles();
    ensureMotionStyles();
    expect(document.querySelectorAll('#mediasfu-motion-css')).toHaveLength(1);
    const hidden = jest.spyOn(document, 'hidden', 'get');
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.documentElement.hasAttribute(MS_HIDDEN_FLAG)).toBe(true);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.documentElement.hasAttribute(MS_HIDDEN_FLAG)).toBe(false);
    hidden.mockRestore();
  });
});

describe('usePresence', () => {
  const Probe: React.FC<{ visible: boolean }> = ({ visible }) => {
    const { present, leaving } = usePresence(visible, 200);
    return present ? <div data-testid="probe" data-leaving={String(leaving)} /> : null;
  };

  it('keeps the surface for its exit, then unmounts', () => {
    jest.useFakeTimers();
    const { rerender } = render(<Probe visible />);
    expect(screen.getByTestId('probe').dataset.leaving).toBe('false');
    rerender(<Probe visible={false} />);
    expect(screen.getByTestId('probe').dataset.leaving).toBe('true');
    act(() => {
      jest.advanceTimersByTime(220);
    });
    expect(screen.queryByTestId('probe')).toBeNull();
    jest.useRealTimers();
  });

  it('unmounts at once under reduced motion', () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as any;
    const { rerender } = render(<Probe visible />);
    rerender(<Probe visible={false} />);
    expect(screen.queryByTestId('probe')).toBeNull();
    window.matchMedia = mm;
  });
});

describe('useDialogFocus', () => {
  const Dialog: React.FC<{ onDismiss: () => void; label: string }> = ({ onDismiss, label }) => {
    const ref = useRef<HTMLDivElement>(null);
    useDialogFocus(ref, true, onDismiss);
    return (
      <div ref={ref} role="dialog" aria-label={label}>
        <button>{label} first</button>
        <button>{label} last</button>
      </div>
    );
  };

  it('moves focus in, closes the top dialog on Escape, and gives focus back', () => {
    const outer = jest.fn();
    const inner = jest.fn();
    const Host = () => {
      const [open, setOpen] = useState(false);
      const [nested, setNested] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>open</button>
          {open && <Dialog label="outer" onDismiss={() => { outer(); setOpen(false); }} />}
          {open && <button onClick={() => setNested(true)}>nest</button>}
          {nested && <Dialog label="inner" onDismiss={() => { inner(); setNested(false); }} />}
        </>
      );
    };
    render(<Host />);
    const opener = screen.getByText('open');
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByText('outer first'));
    fireEvent.click(screen.getByText('nest'));
    expect(document.activeElement).toBe(screen.getByText('inner first'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(outer).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(opener);
  });
});

describe('GlassmorphicContainer surface="modal"', () => {
  it('is a labelled dialog and leaves an exit copy behind when it closes', async () => {
    const onDismiss = jest.fn();
    const { rerender, container } = render(
      <div>
        <div className="ms-backdrop" />
        <GlassmorphicContainer surface="modal" onDismiss={onDismiss} ariaLabel="Settings">
          <button>Save</button>
        </GlassmorphicContainer>
      </div>
    );
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    expect(dialog.className).toContain('ms-surface');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalled();

    // Real timers: the copy is inserted from a microtask after the commit.
    rerender(<div />);
    await act(async () => {
      await Promise.resolve();
    });
    const ghost = container.querySelector('.ms-surface--leaving');
    expect(ghost).not.toBeNull();
    expect(ghost!.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.ms-backdrop--leaving')).not.toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(container.querySelector('.ms-surface--leaving')).toBeNull();
  });
});

describe('PremiumButton', () => {
  it('keeps its label in place while loading and pops when done', () => {
    jest.useFakeTimers();
    const { rerender } = render(<PremiumButton loading>Save</PremiumButton>);
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Save')).toBeInTheDocument();
    expect(button.querySelector('.ms-spin')).not.toBeNull();
    rerender(<PremiumButton>Save</PremiumButton>);
    expect(button.className).toContain('ms-btn--done');
    act(() => {
      jest.advanceTimersByTime(800);
    });
    expect(button.className).not.toContain('ms-btn--done');
    expect(button.className).toContain('ms-btn');
    jest.useRealTimers();
  });
});
