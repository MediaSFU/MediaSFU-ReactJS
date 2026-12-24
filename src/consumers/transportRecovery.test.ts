import { EventEmitter } from 'events';
import { attachTransportRecovery, clearFailedSendState } from './transportRecovery';

const fixture = () => {
  const transport: any = new EventEmitter();
  transport.id = 't';
  transport.appData = {};
  transport.observer = new EventEmitter();
  transport.closed = false;
  transport.close = jest.fn(() => { transport.closed = true; transport.observer.emit('close'); });
  transport.restartIce = jest.fn(async () => { transport.connectionState = 'connected'; transport.emit('connectionstatechange', 'connected'); });
  const socket: any = new EventEmitter();
  socket.id = 's';
  socket.connected = true;
  return { transport, socket };
};

describe('transport recovery', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  it('allows a transient disconnect to recover without an ICE request', () => {
    const { transport, socket } = fixture();
    const request = jest.fn();
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, jest.fn());
    transport.emit('connectionstatechange', 'disconnected');
    jest.advanceTimersByTime(2000);
    transport.emit('connectionstatechange', 'connected');
    jest.advanceTimersByTime(5000);
    expect(request).not.toHaveBeenCalled();
    expect(transport.closed).toBe(false);
  });
  it('coalesces failures, restarts ICE, and preserves the transport', async () => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    const request = jest.fn((_payload, ack) => ack({ iceParameters: { usernameFragment: 'new' } }));
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(transport.restartIce).toHaveBeenCalledTimes(1);
    expect(transport.appData.recoveryState).toBe('connected');
    expect(failed).not.toHaveBeenCalled();
    expect(transport.closed).toBe(false);
  });
  it('ignores a late acknowledgement after socket teardown', async () => {
    const { transport, socket } = fixture();
    let ack: any;
    socket.on('transport-restart-ice', (_payload: unknown, callback: any) => { ack = callback; });
    attachTransportRecovery(transport, socket, jest.fn());
    transport.emit('connectionstatechange', 'failed');
    socket.emit('disconnect');
    ack({ iceParameters: {} });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(transport.restartIce).not.toHaveBeenCalled();
  });
  it('cancels the next ICE request when connectivity returns during retry backoff', async () => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    transport.connectionState = 'failed';
    const request = jest.fn((_payload, ack) => ack({ error: 'Temporarily unavailable' }));
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    jest.advanceTimersByTime(1000);
    transport.connectionState = 'connected';
    transport.emit('connectionstatechange', 'connected');
    jest.advanceTimersByTime(1100);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(transport.restartIce).not.toHaveBeenCalled();
    expect(transport.appData.recoveryState).toBe('connected');
    expect(failed).not.toHaveBeenCalled();
    expect(transport.closed).toBe(false);
  });
  it('does not clear a replacement transport state', () => {
    const updateAudioAlreadyOn = jest.fn();
    clearFailedSendState({ producerTransport: {}, updateAudioAlreadyOn }, {});
    expect(updateAudioAlreadyOn).not.toHaveBeenCalled();
  });
  it('finishes an already requested restart even if connectivity returns before its acknowledgement', async () => {
    const { transport, socket } = fixture();
    let ack: any;
    transport.connectionState = 'failed';
    socket.on('transport-restart-ice', (_payload: unknown, callback: any) => { ack = callback; });
    attachTransportRecovery(transport, socket, jest.fn());
    transport.emit('connectionstatechange', 'failed');
    transport.connectionState = 'connected';
    transport.emit('connectionstatechange', 'connected');
    ack({ iceParameters: { usernameFragment: 'new' } });
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(transport.restartIce).toHaveBeenCalledWith({ iceParameters: { usernameFragment: 'new' } });
    expect(transport.closed).toBe(false);
  });
  it('still retries when connectivity returns briefly but is lost before the retry', async () => {
    const { transport, socket } = fixture();
    transport.connectionState = 'failed';
    const request = jest.fn((_payload, ack) => ack({ error: 'Unavailable' }));
    const failed = jest.fn();
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    transport.connectionState = 'connected';
    transport.emit('connectionstatechange', 'connected');
    transport.connectionState = 'disconnected';
    transport.emit('connectionstatechange', 'disconnected');
    jest.advanceTimersByTime(2100);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);
    expect(failed).not.toHaveBeenCalled();
    expect(transport.closed).toBe(false);
  });
  it('bounds rejected restarts and clears state exactly once', async () => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    const request = jest.fn((_payload, ack) => ack({ error: 'ICE restart failed' }));
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    for (const [pause, count] of [[2100, 2], [4000, 3], [6000, 4]]) {
      jest.advanceTimersByTime(pause - 1);
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(request).toHaveBeenCalledTimes(count - 1);
      jest.advanceTimersByTime(1);
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(request).toHaveBeenCalledTimes(count);
    }
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledWith('failed');
    expect(transport.closed).toBe(true);
    expect(transport.appData.recoveryState).toBe('failed');
    transport.emit('connectionstatechange', 'failed');
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('keeps the connection when the network is away for most of a minute', async () => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    transport.connectionState = 'failed';
    let tries = 0;
    socket.on('transport-restart-ice', (_payload: unknown, ack: any) => { tries += 1; if (tries === 4) ack({ iceParameters: { usernameFragment: 'new' } }); });
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    for (let second = 0; second < 40; second++) { jest.advanceTimersByTime(1000); for (let i = 0; i < 10; i++) await Promise.resolve(); }
    expect(tries).toBe(4);
    expect(transport.appData.recoveryState).toBe('connected');
    expect(transport.closed).toBe(false);
    expect(failed).not.toHaveBeenCalled();
  });
  it('ends at once, as gone, when the server no longer holds the transport', async () => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    const request = jest.fn((_payload, ack) => ack({ error: 'Transport unavailable' }));
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    jest.advanceTimersByTime(5000);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledWith('gone');
    expect(transport.closed).toBe(true);
    expect(transport.appData.recoveryState).toBe('gone');
  });
});
