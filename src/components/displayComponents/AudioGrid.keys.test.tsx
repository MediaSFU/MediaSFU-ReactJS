import React from 'react';
import { render } from '@testing-library/react';
import AudioGrid from './AudioGrid';

const Player = ({ name, log }: { name: string; log: string[] }) => {
  React.useEffect(() => { log.push(`start ${name}`); return () => { log.push(`stop ${name}`); }; }, [name]);
  return null;
};

test('when one person leaves, the players of the others go on', () => {
  const log: string[] = [];
  const all = ['ann', 'ben', 'cleo'].map((name) => <Player key={name} name={name} log={log} />);
  const { rerender } = render(<AudioGrid componentsToRender={all} />);
  rerender(<AudioGrid componentsToRender={all.slice(1)} />);
  expect(log).toEqual(['start ann', 'start ben', 'start cleo', 'stop ann']);
});

test('parts without a key, or with the same one twice, still show', () => {
  const { container } = render(<AudioGrid componentsToRender={[<i />, <i />, <i key="a" />, <i key="a" />] as any} />);
  expect(container.querySelectorAll('i')).toHaveLength(4);
});
