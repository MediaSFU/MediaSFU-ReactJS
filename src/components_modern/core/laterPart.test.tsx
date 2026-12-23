import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { laterPart } from './laterPart';

const Window: React.FC<{ isVisible: boolean; text: string }> = ({ isVisible, text }) => (isVisible ? <p>{text}</p> : <i>closed</i>);
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

test('loads when first shown, once for everybody, and stays mounted when closed', async () => {
  let loads = 0;
  const Part = laterPart(async () => { loads += 1; return Window; }, (props) => props.isVisible);
  const { rerender, container } = render(<Part isVisible={false} text="hello" />);
  await settle();
  expect(loads).toBe(0);
  expect(container.innerHTML).toBe('');
  rerender(<Part isVisible text="hello" />);
  await settle();
  expect(screen.getByText('hello')).toBeTruthy();
  rerender(<Part isVisible={false} text="hello" />);
  expect(screen.getByText('closed')).toBeTruthy();
  render(<Part isVisible text="again" />);
  expect(screen.getByText('again')).toBeTruthy();
  expect(loads).toBe(1);
});

test('preload makes the first opening immediate', async () => {
  const Part = laterPart(async () => Window);
  await Part.preload();
  render(<Part isVisible text="at once" />);
  expect(screen.getByText('at once')).toBeTruthy();
});

test('a lost connection: tries again by itself, then says so, and one press gets it', async () => {
  jest.useFakeTimers();
  const log = console.error;
  console.error = () => undefined;
  try {
    let loads = 0;
    const Part = laterPart(async () => { loads += 1; if (loads < 4) throw new Error('offline'); return Window; });
    render(<Part isVisible text="back" />);
    for (const wait of [0, 700, 2600]) {
      await settle();
      act(() => { jest.advanceTimersByTime(wait); });
      await settle();
    }
    expect(loads).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(screen.getByText('back')).toBeTruthy();
  } finally {
    console.error = log;
    jest.useRealTimers();
  }
});
