/** Your own message is readable, and the send button has room in a narrow side panel. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MediasfuColors } from '../core/theme/MediasfuColors';
import { ModernMessagesModal } from './ModernMessagesModal';

type Rgb = [number, number, number];
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
/** Every colour in a style, a see-through one laid over the given ground. */
const colours = (style: string, ground: Rgb = [0, 0, 0]): Rgb[] =>
  [...style.matchAll(/#([0-9a-f]{6})|rgba?\(([^)]+)\)/gi)].map(([, hex, list]) => {
    if (hex) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
    const [r, g, b, a = 1] = list.split(',').map(Number);
    return [r, g, b].map((v, i) => v * a + ground[i] * (1 - a)) as Rgb;
  });

const open = (isDarkMode: boolean) => {
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  const message = (sender: string, text: string) => ({ sender, receivers: [], message: text, timestamp: '10:15:00', group: true });
  render(
    <ModernMessagesModal
      isMessagesModalVisible
      onMessagesClose={() => undefined}
      messages={[message('host1', 'my own words'), message('ama1', 'words of another')] as never}
      eventType="conference"
      member="host1"
      islevel="2"
      coHostResponsibility={[]}
      coHost=""
      startDirectMessage={false}
      directMessageDetails={null}
      updateStartDirectMessage={() => undefined}
      updateDirectMessageDetails={() => undefined}
      roomName="s0abc12345"
      socket={{} as never}
      chatSetting="allow"
      isDarkMode={isDarkMode}
      renderMode="sidebar"
    />,
  );
  fireEvent.click(screen.getByText('Group'));
};

describe.each([['light', false], ['dark', true]])('chat, %s look', (_name, isDarkMode) => {
  it('shows your own text and its time with at least 4.5 to 1 on every part of the bubble', () => {
    open(isDarkMode as boolean);
    const text = screen.getByText('my own words');
    const bubble = text.parentElement as HTMLElement;
    const time = bubble.querySelector('span') as HTMLElement;
    const grounds = colours(MediasfuColors.ownMessage().background); // the test DOM knows no gradients
    expect(grounds.length).toBeGreaterThan(1);
    for (const ground of grounds) {
      expect(contrast(colours(text.style.color)[0], ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours(time.style.color, ground)[0], ground)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the text of the others in its own colour', () => {
    open(isDarkMode as boolean);
    expect(screen.getByText('words of another')).toHaveStyle({ color: isDarkMode ? '#CBD5E1' : '#475569' });
  });

  it('lets the text field give way to the send button', () => {
    open(isDarkMode as boolean);
    expect(screen.getByRole('textbox').style.minWidth).toBe('0');
  });
});

describe('your own bubble in the colors of the room', () => {
  afterEach(() => MediasfuColors.applyRoomColors());

  const readable = () => {
    const { background, text, time } = MediasfuColors.ownMessage();
    for (const ground of colours(background)) {
      expect(contrast(colours(text)[0], ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours(time, ground)[0], ground)).toBeGreaterThanOrEqual(4.5);
    }
  };

  it.each(['#FACC15', '#FFFFFF', '#22D3EE', '#F97316', '#22C55E', '#14B8A6'])('bright %s stays as it is, with dark text', (accent) => {
    MediasfuColors.applyRoomColors({ accent });
    expect(MediasfuColors.ownMessage()).toMatchObject({ text: '#0F172A', background: expect.stringMatching(new RegExp(`${accent} 0%`, 'i')) });
    readable();
  });

  it.each(['#3B82F6', '#EF4444', '#0D9488', '#7C3AED', '#1E3A8A', '#0F172A', '#000000'])('%s gets white text', (accent) => {
    MediasfuColors.applyRoomColors({ accent });
    expect(MediasfuColors.ownMessage().text).toBe('#FFFFFF');
    readable();
  });

  it('every color a customer can choose stays readable', () => {
    for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
      MediasfuColors.applyRoomColors({ accent: `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}` });
      readable();
    }
  });

  it('leaves a color alone that is dark enough', () => {
    MediasfuColors.applyRoomColors({ accent: '#1E3A8A' });
    expect(MediasfuColors.ownMessage().background.toUpperCase()).toContain('#1E3A8A 0%');
  });

  it.each([false, true])('the chat uses it, dark look: %s', (isDarkMode) => {
    MediasfuColors.applyRoomColors({ accent: '#FACC15' });
    open(isDarkMode);
    expect(screen.getByText('my own words')).toHaveStyle({ color: '#0F172A' });
  });
});
