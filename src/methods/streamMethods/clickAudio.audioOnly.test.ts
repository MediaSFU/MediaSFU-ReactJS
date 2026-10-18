/**
 * @jest-environment node
 */
import { clickAudio } from './clickAudio';

// Audio-only rooms (meetingRoomParams.mediaType 'audio' sets audioOnlyRoom) must still let people unmute.
// clickAudio used to return early on audioOnlyRoom with the camera message, so nobody could ever speak.
function setup(overrides: Record<string, unknown> = {}) {
  const alerts: string[] = [];
  const getUserMedia = jest.fn().mockResolvedValue({ getAudioTracks: () => [{}] });
  const streamSuccessAudio = jest.fn().mockResolvedValue(undefined);
  const parameters: any = {
    checkMediaPermission: false,
    hasAudioPermission: true,
    audioPaused: false,
    audioAlreadyOn: false,
    audioOnlyRoom: true,
    recordStarted: false, recordResumed: false, recordPaused: false, recordStopped: false,
    recordingMediaOptions: 'video',
    islevel: '2',
    youAreCoHost: false,
    adminRestrictSetting: false,
    audioRequestState: null, audioRequestTime: 0,
    member: 'Asha748',
    socket: { id: 's1', emit: jest.fn() },
    localSocket: undefined,
    roomName: 'pmroom01',
    userDefaultAudioInputDevice: '',
    micAction: false,
    localStream: null,
    audioSetting: 'allow', videoSetting: 'allow', screenshareSetting: 'allow', chatSetting: 'allow',
    updateRequestIntervalSeconds: 240,
    participants: [],
    mediaDevices: { getUserMedia },
    showAlert: ({ message }: { message: string }) => alerts.push(message),
    transportCreated: false, transportCreatedAudio: false,
    updateAudioAlreadyOn: jest.fn(), updateAudioRequestState: jest.fn(), updateAudioPaused: jest.fn(),
    updateLocalStream: jest.fn(), updateParticipants: jest.fn(), updateTransportCreated: jest.fn(),
    updateTransportCreatedAudio: jest.fn(), updateMicAction: jest.fn(),
    checkPermission: jest.fn().mockResolvedValue(0),
    streamSuccessAudio,
    requestPermissionAudio: jest.fn().mockResolvedValue('granted'),
    resumeSendTransportAudio: jest.fn().mockResolvedValue(undefined),
    disconnectSendTransportAudio: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  return { parameters, alerts, getUserMedia, streamSuccessAudio };
}

test('the host can unmute in an audio-only room', async () => {
  const { parameters, alerts, getUserMedia, streamSuccessAudio } = setup();
  await clickAudio({ parameters });
  expect(alerts.filter((m) => /camera/i.test(m))).toEqual([]);
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  expect(getUserMedia.mock.calls[0][0].video).toBe(false);
  expect(streamSuccessAudio).toHaveBeenCalledTimes(1);
});

test('a participant with audio allowed can unmute in an audio-only room', async () => {
  const { parameters, getUserMedia, streamSuccessAudio } = setup({ islevel: '1' });
  await clickAudio({ parameters });
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  expect(streamSuccessAudio).toHaveBeenCalledTimes(1);
});

test('the host restriction still blocks the microphone', async () => {
  const { parameters, alerts, getUserMedia } = setup({ islevel: '1', adminRestrictSetting: true });
  await clickAudio({ parameters });
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(alerts.some((m) => /Access denied by host/.test(m))).toBe(true);
});
