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
    const grounds = colours(MediasfuColors.ownMessageGradient()); // the test DOM knows no gradients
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

  it.each(['#FACC15', '#FFFFFF', '#22D3EE', '#7C3AED', '#0F172A'])('white text reads well on %s', (accent) => {
    const plain = MediasfuColors.ownMessageGradient();
    MediasfuColors.applyRoomColors({ accent });
    expect(MediasfuColors.ownMessageGradient()).not.toBe(plain);
    for (const ground of colours(MediasfuColors.ownMessageGradient())) {
      expect(contrast([255, 255, 255], ground)).toBeGreaterThanOrEqual(5.4);
      expect(contrast(colours('rgba(255,255,255,0.9)', ground)[0], ground)).toBeGreaterThanOrEqual(4.5); // the time
    }
  });

  it('leaves a color alone that is dark enough', () => {
    MediasfuColors.applyRoomColors({ accent: '#1E3A8A' });
    expect(MediasfuColors.ownMessageGradient().toUpperCase()).toContain('#1E3A8A 0%');
  });
});
