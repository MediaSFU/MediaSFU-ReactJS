import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ModernPreJoinPage from '../../components_modern/misc_components/ModernPreJoinPage';
import PreJoinPage from '../../components/miscComponents/PreJoinPage';
import { hintMisspeltOptions, resetDeveloperHints, ROOM_OPTION_NAMES } from './developerHints';

const parameters = () => ({
  updateIsLoadingModalVisible: jest.fn(), connectSocket: jest.fn(), updateSocket: jest.fn(), updateValidated: jest.fn(),
  updateApiUserName: jest.fn(), updateApiToken: jest.fn(), updateLink: jest.fn(), updateRoomName: jest.fn(),
  updateMember: jest.fn(), showAlert: jest.fn(),
}) as never;
const start = { action: 'create', userName: 'Ava', duration: 15, capacity: 4, eventType: 'conference' } as const;
const refused = (async () => ({ success: false, data: { error: 'No such key', code: 'BAD_KEY', status: 401 } })) as never;
let warn: jest.SpyInstance; let error: jest.SpyInstance;

beforeEach(() => {
  resetDeveloperHints(); localStorage.clear();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { warn.mockRestore(); error.mockRestore(); });

describe.each([['modern', ModernPreJoinPage], ['classic', PreJoinPage]] as [string, React.FC<any>][])('%s join page', (_name, Page) => {
  it('tells the app why a room without a form did not start', async () => {
    const onPreJoinError = jest.fn();
    render(<Page parameters={parameters()} returnUI={false} noUIPreJoinOptions={start} createMediaSFURoom={refused} onPreJoinError={onPreJoinError} />);
    await waitFor(() => expect(onPreJoinError).toHaveBeenCalled());
    expect(onPreJoinError).toHaveBeenCalledWith({ action: 'create', message: 'Unable to create room. No such key', code: 'BAD_KEY', status: 401 });
  });

  it('tells the app when the media server could not be reached', async () => {
    const onPreJoinError = jest.fn();
    const given = parameters() as any;
    given.connectSocket.mockRejectedValue(new Error('unreachable'));
    const answer = (async () => ({ success: true, data: { roomName: 'p12345678', secret: 's', link: 'https://x' } })) as never;
    render(<Page parameters={given} returnUI={false} noUIPreJoinOptions={start} createMediaSFURoom={answer} onPreJoinError={onPreJoinError} />);
    await waitFor(() => expect(onPreJoinError).toHaveBeenCalled());
    expect(onPreJoinError).toHaveBeenCalledTimes(1);
    expect(onPreJoinError).toHaveBeenCalledWith({ action: 'create', message: given.showAlert.mock.calls[0][0].message });
    expect(given.updateValidated).not.toHaveBeenCalled();
  });

  it('writes the reason to the console when the app does not listen', async () => {
    render(<Page parameters={parameters()} returnUI={false} noUIPreJoinOptions={start} createMediaSFURoom={refused} />);
    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringContaining('No such key')));
  });

  it('says what is missing when there is no form and nothing to start', async () => {
    await act(async () => { render(<Page parameters={parameters()} returnUI={false} />); });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('noUIPreJoinOptions'));
  });

  it('asks for no key when the app brings its own create function', async () => {
    const create = jest.fn(async () => ({ success: false, data: { error: 'x' } })) as never;
    render(<Page parameters={parameters()} returnUI={false} noUIPreJoinOptions={start} createMediaSFURoom={create} />);
    await waitFor(() => expect(create).toHaveBeenCalled());
  });
});

it('keeps the modern form usable after a refused key', async () => {
  const { container } = render(<ModernPreJoinPage parameters={parameters()} />);
  fireEvent.click(screen.getByText(/switch to create mode/i));
  const [name, duration, capacity] = Array.from(container.querySelectorAll('input'));
  fireEvent.change(name, { target: { value: 'Ava' } });
  fireEvent.change(duration, { target: { value: '15' } });
  fireEvent.change(capacity, { target: { value: '4' } });
  fireEvent.change(container.querySelector('select')!, { target: { value: 'conference' } });
  fireEvent.click(screen.getByText('Create Room'));
  await screen.findByText(/invalid credentials/i);
  expect(name).not.toBeDisabled();
  expect(screen.queryByText('Please wait...')).toBeNull();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('api-keys'));
});

it('points out a misspelt option once and leaves unknown ones alone', () => {
  hintMisspeltOptions('Room', { credentails: 1, returnUi: 1, 'data-id': 1, banana: 1 }, ROOM_OPTION_NAMES);
  hintMisspeltOptions('Room', { credentails: 1 }, ROOM_OPTION_NAMES);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('Did you mean `credentials`?'));
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('Did you mean `returnUI`?'));
});
