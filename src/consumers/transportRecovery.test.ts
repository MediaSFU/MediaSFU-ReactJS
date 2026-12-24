import { EventEmitter } from 'events';
import { alertThrough, attachTransportRecovery, BACK_MESSAGE, clearFailedSendState, LOST_MESSAGE } from './transportRecovery';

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
  let random: jest.SpyInstance;
  beforeEach(() => { jest.useFakeTimers(); random = jest.spyOn(Math, 'random').mockReturnValue(0); });
  afterEach(() => { random.mockRestore(); jest.useRealTimers(); });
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
  // Network gone for `away` seconds while the control socket stays up: the server answers, media gets through only afterwards.
  const outage = async (away: number, say?: any) => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    const notify = jest.fn();
    let now = 7;
    transport.connectionState = 'disconnected';
    transport.restartIce = jest.fn(async () => { if (now >= away) { transport.connectionState = 'connected'; transport.emit('connectionstatechange', 'connected'); } });
    socket.on('transport-restart-ice', (_payload: unknown, ack: any) => ack({ iceParameters: { usernameFragment: String(now) } }));
    attachTransportRecovery(transport, socket, failed, say ?? notify);
    transport.emit('connectionstatechange', 'disconnected');
    for (; now < 700 && !transport.closed && transport.connectionState !== 'connected'; now++) {
      if (now === 17) { transport.connectionState = 'failed'; transport.emit('connectionstatechange', 'failed'); }
      jest.advanceTimersByTime(1000);
      for (let i = 0; i < 20; i++) await Promise.resolve();
    }
    return { transport, failed, notify, now };
  };
  it.each([20, 25, 40, 75, 180, 400])('is connected again after %i s without network, on the same transport', async (away) => {
    const { transport, failed, now } = await outage(away);
    expect(transport.connectionState).toBe('connected');
    expect(transport.closed).toBe(false);
    expect(failed).not.toHaveBeenCalled();
    expect(now).toBeLessThan(away + 20);
  });
  it('says that the connection is lost after about a minute, repeats it, and says when it is back', async () => {
    const { transport, failed, notify } = await outage(120);
    const said = notify.mock.calls.map(([a]) => a.message);
    expect(said.slice(0, 2)).toEqual([LOST_MESSAGE, LOST_MESSAGE]);
    expect(said.filter(m => m === BACK_MESSAGE)).toHaveLength(1);
    expect(said[said.length - 1]).toBe(BACK_MESSAGE);
    expect(transport.appData.recoveryState).toBe('connected');
    expect(failed).not.toHaveBeenCalled();
  });
  it('says nothing in a short gap', async () => {
    const { notify } = await outage(25);
    expect(notify).not.toHaveBeenCalled();
  });
  it('gives up after ten minutes', async () => {
    const { transport, failed, now } = await outage(1000);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(transport.closed).toBe(true);
    expect(now).toBeGreaterThan(600);
    expect(now).toBeLessThan(640);
  });
  it('stops when the person leaves during a repair', async () => {
    const { transport, socket } = fixture();
    const failed = jest.fn();
    const request = jest.fn((_payload, ack) => ack({ error: 'Unavailable' }));
    socket.on('transport-restart-ice', request);
    attachTransportRecovery(transport, socket, failed);
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    transport.close();
    jest.advanceTimersByTime(60000);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
  });
  it('spreads the tries of many people, and never asks sooner than the server allows', async () => {
    const firstAsk = async (value: number) => {
      random.mockReturnValue(value);
      const { transport, socket } = fixture();
      transport.connectionState = 'disconnected';
      const times: number[] = [];
      let now = 0;
      socket.on('transport-restart-ice', (_payload: unknown, ack: any) => { times.push(now); ack({ error: 'Unavailable' }); });
      attachTransportRecovery(transport, socket, jest.fn());
      transport.emit('connectionstatechange', 'disconnected');
      for (; now < 12000; now += 100) {
        for (let i = 0; i < 10; i++) await Promise.resolve();
        jest.advanceTimersByTime(100);
      }
      return times;
    };
    const [early, late] = [await firstAsk(0), await firstAsk(0.99)];
    expect(late[0] - early[0]).toBeGreaterThan(1000);
    for (const times of [early, late]) expect(times[1] - times[0]).toBeGreaterThanOrEqual(2000);
  });
  it('says nothing when the server has closed the connection because the other person left', async () => {
    const { transport, socket } = fixture();
    const notify = jest.fn();
    socket.on('transport-restart-ice', (_payload: unknown, ack: any) => ack({ error: 'Transport unavailable' }));
    attachTransportRecovery(transport, socket, jest.fn(), notify);
    transport.emit('connectionstatechange', 'failed');
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(transport.closed).toBe(true);
    expect(notify).not.toHaveBeenCalled();
  });
  it('speaks through the alert the room has now, and an alert that throws does not stop the repair', async () => {
    const before = jest.fn();
    const now = jest.fn(() => { throw new Error('alert'); });
    const room = { showAlert: before, getUpdatedAllParams: () => ({ showAlert: now }) };
    const { transport } = await outage(120, alertThrough(room));
    expect(now).toHaveBeenCalled();
    expect(before).not.toHaveBeenCalled();
    expect(transport.connectionState).toBe('connected');
  });
});
