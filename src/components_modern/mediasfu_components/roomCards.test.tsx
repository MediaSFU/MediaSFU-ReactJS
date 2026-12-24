import React from 'react';
import { render } from '@testing-library/react';
import { MediasfuColors } from '../core/theme/MediasfuColors';

let mockGiven: Record<string, any> = {};
jest.mock('../display_components/ModernAudioCard', () => ({ ModernAudioCard: (props: any) => { mockGiven = props; return null; } }));
jest.mock('../display_components/ModernMiniCard', () => ({ ModernMiniCard: (props: any) => { mockGiven = props; return null; } }));
jest.mock('../display_components/ModernVideoCard', () => ({ ModernVideoCard: (props: any) => { mockGiven = props; return null; } }));
import { RoomAudioCard, RoomMiniCard, RoomVideoCard } from './roomCards';

// What the stage hands to every card.
const stage = (light: boolean) => ({
  name: 'gwen', barColor: 'red', infoPosition: 'topRight', showControls: true, isDarkMode: !light,
  customStyle: { backgroundColor: 'transparent', border: `2px solid ${light ? 'black' : 'rgba(255, 255, 255, 0.2)'}` },
}) as any;

afterEach(() => MediasfuColors.applyRoomColors());

test('voice bars take the accent color, on light and dark', () => {
  MediasfuColors.applyRoomColors({ accent: '#b45309', background: '#fffaf3' });
  render(<RoomAudioCard {...stage(true)} />);
  expect(mockGiven.barColor).toBe('#b45309');
  render(<RoomAudioCard {...stage(false)} />);
  expect(mockGiven.barColor).toBe(MediasfuColors.primaryDark);
  expect(mockGiven.barColor).not.toBe('red');
});

test('in the grid the name leaves the corner of the people counter; the large card keeps its place', () => {
  render(<RoomAudioCard {...stage(true)} />);
  expect(mockGiven.infoPosition).toBe('bottomLeft');
  render(<RoomAudioCard {...stage(true)} showControls={false} />);
  expect(mockGiven.infoPosition).toBe('topRight');
});

test.each([['audio', RoomAudioCard], ['mini', RoomMiniCard], ['video', RoomVideoCard]] as Array<[string, React.FC<any>]>)(
  'a soft edge on a light page, the same edge on a dark one, and one style object while nothing changes: %s', (_, Card) => {
    MediasfuColors.applyRoomColors({ background: '#fffaf3' });
    const { rerender } = render(<Card {...stage(true)} />);
    const first = mockGiven.customStyle;
    expect(first.border).not.toMatch(/black|#000/i);
    expect(first.border).toMatch(/^2px solid #/);
    expect(first.backgroundColor).toBe('transparent');
    rerender(<Card {...stage(true)} />);
    expect(mockGiven.customStyle).toBe(first);
    rerender(<Card {...stage(false)} />);
    expect(mockGiven.customStyle.border).toBe('2px solid rgba(255, 255, 255, 0.2)');
  },
);

test.each([['audio', RoomAudioCard], ['video', RoomVideoCard]] as Array<[string, React.FC<any>]>)(
  'the frame around the person who speaks takes the accent color, and stays green without one: %s', (_, Card) => {
    MediasfuColors.applyRoomColors({ accent: '#b45309', background: '#fffaf3' });
    render(<Card {...stage(true)} />);
    expect(mockGiven.speakingColor).toBe('#b45309');
    render(<Card {...stage(false)} />);
    expect(mockGiven.speakingColor).toBe(MediasfuColors.primaryDark);
    MediasfuColors.applyRoomColors({ background: '#fffaf3' });
    render(<Card {...stage(true)} />);
    expect(mockGiven.speakingColor).toBeUndefined();
  },
);

test.each([
  ['almost the dark background', { accent: '#0a1c24', background: '#06121a' }, false],
  ['almost the light background', { accent: '#fff3e0', background: '#fffaf3' }, true],
  ['a usual brand color', { accent: '#0f766e', background: '#06121a' }, false],
] as Array<[string, object, boolean]>)('the frame can always be seen: %s', (_, colors, light) => {
  MediasfuColors.applyRoomColors(colors);
  render(<RoomAudioCard {...stage(light)} />);
  expect(mockGiven.barColor).toBe(mockGiven.speakingColor);
  render(<RoomVideoCard {...stage(light)} />);
  expect(mockGiven.barColor).toBe(mockGiven.speakingColor);
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [luminance(mockGiven.speakingColor), luminance((colors as any).background)].sort((x, y) => y - x);
  expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(3);
});

test('the sheen of your own tile stays inside the avatar in a room with config, and is as before without one', () => {
  const { ModernMiniCard } = jest.requireActual('../display_components/ModernMiniCard');
  const avatar = (props: object) => (render(<ModernMiniCard initials="You" {...props} />).container.firstChild as HTMLElement).firstChild as HTMLElement;
  render(<RoomMiniCard {...stage(false)} />);
  expect(mockGiven.sheenInAvatar).toBe(true);
  expect(avatar(mockGiven).style.position).toBe('relative');
  expect(avatar({}).style.position).toBe('');
});
