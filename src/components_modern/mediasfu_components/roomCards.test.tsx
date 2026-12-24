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
