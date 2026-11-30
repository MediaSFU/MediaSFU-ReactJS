import { streamSuccessAudio } from './streamSuccessAudio';
import { Producer } from 'mediasoup-client/lib/Producer';
import { clearFailedSendState } from './transportRecovery';
import { clickAudio } from '../methods/streamMethods/clickAudio';

const track = (kind = 'audio', enabled = true): any => ({
  kind, enabled, readyState: 'live',
  getSettings: () => ({ deviceId: 'test-device' }),
  addEventListener: jest.fn(), removeEventListener: jest.fn(),
  stop: jest.fn(function (this: any) { this.readyState = 'ended'; }),
});

class Stream {
  constructor(private tracks: any[]) { this.tracks = [...tracks]; }
  getTracks() { return [...this.tracks]; }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
  addTrack(t: any) { if (!this.tracks.includes(t)) this.tracks.push(t); }
  removeTrack(t: any) { this.tracks = this.tracks.filter(item => item !== t); }
}

const parameters = (localStream: any): any => {
  const p: any = {
    socket: { id: 's' }, member: 'Tester', participants: [], localStream,
    transportCreated: false, transportCreatedAudio: false,
    aParams: {}, islevel: '1', createSendTransport: jest.fn(async () => {}),
  };
  for (const key of ['Participants', 'TransportCreated', 'TransportCreatedAudio', 'AudioAlreadyOn',
    'MicAction', 'AudioParams', 'AudioPaused', 'LocalStream', 'LocalStreamAudio', 'DefAudioID',
    'UserDefaultAudioInputDevice', 'UpdateMainWindow']) {
    p['update' + key] = jest.fn((value: any) => { p[key[0].toLowerCase() + key.slice(1)] = value; });
  }
  p.getUpdatedAllParams = () => p;
  return p;
};

describe('microphone retry after capture ends', () => {
  it('uses the newly acquired microphone after mediasoup closes the old producer track', async () => {
    const previous = track();
    // Exercise the installed dependency, including its default track ownership
    // as selected by Transport.produce(), rather than a mocked close policy.
    const producer = new Producer({ id: 'p', localId: '0', track: previous,
      rtpParameters: { codecs: [], encodings: [] }, stopTracks: true,
      disableTrackOnPause: true, zeroRtpOnPause: false, appData: {} } as any);
    producer.transportClosed();
    expect(previous.readyState).toBe('ended');
    const camera = track('video');
    const replacement = track();
    const combined = new Stream([previous, camera]);
    const p = parameters(combined);
    await streamSuccessAudio({ stream: new Stream([replacement]) as any, parameters: p });
    const options = p.createSendTransport.mock.calls[0][0];
    expect(options.parameters.audioParams.track).toBe(replacement);
    expect(options.parameters.audioParams.track.readyState).toBe('live');
    expect(combined.getAudioTracks()).toEqual([replacement]);
    expect(combined.getTracks()).toContain(camera);
    expect(camera.stop).not.toHaveBeenCalled();
    expect(replacement.stop).not.toHaveBeenCalled();
  });

  it('keeps an existing live disabled track and its mute state intact', async () => {
    const muted = track('audio', false);
    const combined = new Stream([muted]);
    const p = parameters(combined);
    await streamSuccessAudio({ stream: combined as any, parameters: p });
    expect(p.audioParams.track).toBe(muted);
    expect(muted.enabled).toBe(false);
    expect(muted.stop).not.toHaveBeenCalled();
    expect(combined.getAudioTracks()).toEqual([muted]);
  });

  it('lets a muted user explicitly retry after terminal send failure without resuming a missing producer', async () => {
    const previous = track('audio', false);
    previous.stop();
    const replacement = track();
    const p = parameters(new Stream([previous]));
    Object.assign(p, {
      producerTransport: {}, audioPaused: true, audioAlreadyOn: false,
      islevel: '2', videoAlreadyOn: true, socket: { id: 's', emit: jest.fn() },
      mediaDevices: { getUserMedia: jest.fn(async () => new Stream([replacement])) },
      resumeSendTransportAudio: jest.fn(async () => { throw new Error('No producer remains'); }),
      streamSuccessAudio, updateAudioProducer: jest.fn(), updateVideoProducer: jest.fn(),
      updateScreenProducer: jest.fn(), updateProducerTransport: jest.fn(),
    });
    clearFailedSendState(p, p.producerTransport);
    expect(p.audioAlreadyOn).toBe(false);
    expect(p.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    await clickAudio({ parameters: p });
    expect(p.resumeSendTransportAudio).not.toHaveBeenCalled();
    expect(p.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
    expect(p.audioParams.track).toBe(replacement);
  });
});
