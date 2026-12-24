import React from 'react';
import { render } from '@testing-library/react';
import { ModernAudioCard } from './ModernAudioCard';
import { ModernVideoCard } from './ModernVideoCard';
import { MediasfuColors } from '../core/theme/MediasfuColors';

const person = { name: 'gwen', id: 'g', muted: false, audioID: 'a', videoID: 'v', videoOn: true };
const parameters: any = { audioDecibels: [{ name: 'gwen', averageLoudness: 150 }], participants: [person], member: 'ava', getUpdatedAllParams: () => parameters };
const frames = (html: HTMLElement) => Array.from(html.querySelectorAll('*')).map((e) => (e as HTMLElement).style?.boxShadow ?? '').filter((s) => s.includes('2.5px'));

test.each([['audio', ModernAudioCard], ['video', ModernVideoCard]] as Array<[string, React.ComponentType<any>]>)('%s card: green by default, the given color otherwise', async (_, Card) => {
  jest.useFakeTimers();
  const look = (extra: object) => {
    const { container, unmount } = render(<Card name="gwen" participant={person} parameters={parameters} videoStream={null} showWaveform {...extra} />);
    React.act(() => { jest.advanceTimersByTime(4000); });
    const found = frames(container).join();
    unmount();
    return found;
  };
  expect(look({})).toMatch(new RegExp(`2.5px (${MediasfuColors.success}|rgb\\(52, 211, 153\\))`, 'i'));
  expect(look({ speakingColor: '#b45309' })).toMatch(/2.5px (#b45309|rgb\(180, 83, 9\))/i);
  jest.useRealTimers();
});
