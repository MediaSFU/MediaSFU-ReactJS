import { EventEmitter } from 'events';
import {
  attachRelayFallback, transportOptionsWithRelay, showNetworkBlocked, NETWORK_BLOCKED_MESSAGE, canUpdateIceServers, relayNeedsUpFront,
} from './relayFallback';

const servers = [{ urls: ['turns:turn-ca.mediasfu.com:443?transport=tcp'], username: '1:x', credential: 'c' }];
const fixture = () => {
  const transport: any = new EventEmitter();
  transport.id = 't1';
  transport.closed = false;
  transport.connectionState = 'new';
  transport.observer = new EventEmitter();
  transport.updateIceServers = jest.fn(async () => {});
  transport.restartIce = jest.fn(async () => {});
  transport.getStats = jest.fn(async () => new Map<string, any>([
    ['T', { id: 'T', type: 'transport', selectedCandidatePairId: 'P' }],
    ['P', { id: 'P', type: 'candidate-pair', localCandidateId: 'L' }],
    ['L', { id: 'L', type: 'local-candidate', candidateType: 'relay', protocol: 'udp', relayProtocol: 'tls' }],
  ]));
  const socket: any = new EventEmitter();
  socket.id = 's';
  socket.connected = true;
  const reports: any[] = [];
  socket.on('transport-ice-report', (r: any) => reports.push(r));
  return { transport, socket, reports };
};
const flush = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
const setState = (t: any, s: string) => { t.connectionState = s; t.emit('connectionstatechange', s); };

describe('relay fallback', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('adds iceServers up front only in always mode', () => {
    const p = { id: 'x' };
    expect(transportOptionsWithRelay(p, { iceServers: servers, iceRelayMode: 'fallback' })).toEqual({ id: 'x' });
    expect(transportOptionsWithRelay(p, { iceServers: servers, iceRelayMode: 'always' })).toEqual({ id: 'x', iceServers: servers });
    expect(transportOptionsWithRelay(p, {})).toEqual({ id: 'x' });
  });

  it('does nothing when ICE connects in time', async () => {
    const { transport, socket } = fixture();
    const restart = jest.fn();
    socket.on('transport-restart-ice', restart);
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback' }, { direction: 'send' });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(3000);
    setState(transport, 'connected');
    jest.advanceTimersByTime(20000);
    expect(restart).not.toHaveBeenCalled();
  });

  it('restarts ICE once with the relay after 8 s stuck, then reports the relay candidate', async () => {
    const { transport, socket, reports } = fixture();
    const restart = jest.fn((_req: any, ack: any) => ack({ iceParameters: { usernameFragment: 'n' }, iceServers: servers }));
    socket.on('transport-restart-ice', restart);
    const onBlocked = jest.fn();
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback', iceRelayAfterMs: 8000 }, { direction: 'send', onBlocked });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(7999);
    expect(restart).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await flush();
    expect(restart).toHaveBeenCalledWith({ transportId: 't1', relay: true }, expect.any(Function));
    expect(transport.updateIceServers).toHaveBeenCalledWith({ iceServers: servers });
    expect(transport.restartIce).toHaveBeenCalledWith({ iceParameters: { usernameFragment: 'n' } });
    setState(transport, 'connected');
    await flush(20);
    expect(reports).toEqual([expect.objectContaining({ transportId: 't1', phase: 'connected', candidateType: 'relay', relayProtocol: 'tls', direction: 'send' })]);
    expect(onBlocked).not.toHaveBeenCalled();
    jest.advanceTimersByTime(60000);
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it('tells the user the network is blocking when the relay restart does not connect', async () => {
    const { transport, socket, reports } = fixture();
    socket.on('transport-restart-ice', (_r: any, ack: any) => ack({ iceParameters: {}, iceServers: servers }));
    const onBlocked = jest.fn();
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback' }, { direction: 'recv', onBlocked });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(8000);
    await flush();
    jest.advanceTimersByTime(12000);
    await flush();
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(reports.map((r) => r.phase)).toEqual(['blocked']);
  });

  it('retries once when the server throttles a restart the regular recovery just made', async () => {
    const { transport, socket } = fixture();
    let n = 0;
    socket.on('transport-restart-ice', (_r: any, ack: any) => ack(++n === 1 ? { error: 'Recovery already attempted; retry later' } : { iceParameters: { usernameFragment: 'n' } }));
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback' }, { direction: 'send' });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(8000);
    await flush();
    jest.advanceTimersByTime(2100);
    await flush();
    expect(n).toBe(2);
    expect(transport.updateIceServers).toHaveBeenCalledWith({ iceServers: servers });
  });

  it('without a relay offer, still says the network is blocking instead of staying silent', async () => {
    const { transport, socket, reports } = fixture();
    const onBlocked = jest.fn();
    attachRelayFallback(transport, socket, {}, { direction: 'send', onBlocked });
    transport.emit('connect', {}, () => {}, () => {});
    jest.advanceTimersByTime(8000);
    await flush();
    jest.advanceTimersByTime(12000);
    await flush();
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(reports.map((r) => r.phase)).toEqual(['unavailable', 'blocked']);
  });

  it('shows the blocked message once per socket', () => {
    const showAlert = jest.fn();
    const socket = {};
    showNetworkBlocked({ showAlert }, socket);
    showNetworkBlocked({ showAlert }, socket);
    expect(showAlert).toHaveBeenCalledTimes(1);
    expect(showAlert.mock.calls[0][0].message).toBe(NETWORK_BLOCKED_MESSAGE);
  });

  // Firefox: mediasoup-client's Firefox handlers always throw from updateIceServers, so 'fallback' gives the relay
  // at creation instead of a restart that can never work.
  const firefox = () => {
    const f = fixture();
    f.transport.handler = { name: 'Firefox120', _pc: { getConfiguration: () => ({}), setConfiguration: () => {} } };
    f.transport.updateIceServers = jest.fn(async () => { throw new Error('UnsupportedError: not supported'); });
    return f;
  };

  it('fallback mode: Firefox and React Native get the relay at creation, Chrome does not', () => {
    const p = { id: 'x' };
    const fallback = { iceServers: servers, iceRelayMode: 'fallback' };
    expect(transportOptionsWithRelay(p, fallback, { handlerName: 'Firefox120' })).toEqual({ id: 'x', iceServers: servers });
    expect(transportOptionsWithRelay(p, fallback, 'ReactNative106')).toEqual({ id: 'x', iceServers: servers });
    expect(transportOptionsWithRelay(p, fallback, { handlerName: 'Chrome111' })).toEqual({ id: 'x' });
    expect(transportOptionsWithRelay(p, fallback, { handlerName: 'Safari12' })).toEqual({ id: 'x' });
    expect(transportOptionsWithRelay(p, fallback)).toEqual({ id: 'x' });
    expect(transportOptionsWithRelay(p, {}, { handlerName: 'Firefox120' })).toEqual({ id: 'x' });
    expect(transportOptionsWithRelay(p, { iceServers: servers, iceRelayMode: 'always' }, { handlerName: 'Chrome111' })).toEqual({ id: 'x', iceServers: servers });
    expect(relayNeedsUpFront({ handler: { name: 'Firefox120' } })).toBe(true);
  });

  it('Firefox handler: canUpdateIceServers is false even though its peer connection has both methods', () => {
    const { transport } = firefox();
    expect(canUpdateIceServers(transport)).toBe(false);
    transport.handler.name = 'Chrome111';
    expect(canUpdateIceServers(transport)).toBe(true);
  });

  it('Firefox fallback: never calls updateIceServers or asks for a restart; reports the relay it connected over', async () => {
    const { transport, socket, reports } = firefox();
    const restart = jest.fn();
    socket.on('transport-restart-ice', restart);
    const onBlocked = jest.fn();
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback', iceRelayAfterMs: 8000 }, { direction: 'send', onBlocked });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(3000);
    setState(transport, 'connected');
    await flush(40);
    jest.advanceTimersByTime(60000);
    await flush();
    expect(restart).not.toHaveBeenCalled();
    expect(transport.updateIceServers).not.toHaveBeenCalled();
    expect(transport.restartIce).not.toHaveBeenCalled();
    expect(onBlocked).not.toHaveBeenCalled();
    expect(reports.map((r) => [r.phase, r.candidateType, r.relayProtocol])).toEqual([['connected', 'relay', 'tls']]);
  });

  it('Firefox fallback: stuck with the relay already allowed says blocked once, with no restart', async () => {
    const { transport, socket, reports } = firefox();
    const restart = jest.fn();
    socket.on('transport-restart-ice', restart);
    const onBlocked = jest.fn();
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback' }, { direction: 'recv', onBlocked });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(8000);
    await flush();
    jest.advanceTimersByTime(12000);
    await flush(40);
    expect(restart).not.toHaveBeenCalled();
    expect(transport.updateIceServers).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(reports.map((r) => r.phase)).toEqual(['blocked']);
  });

  it('Chrome fallback is unchanged: relay restart with updateIceServers after 8 s', async () => {
    const { transport, socket } = fixture();
    transport.handler = { name: 'Chrome111', _pc: { getConfiguration: () => ({}), setConfiguration: () => {} } };
    const restart = jest.fn((_req: any, ack: any) => ack({ iceParameters: { usernameFragment: 'n' }, iceServers: servers }));
    socket.on('transport-restart-ice', restart);
    attachRelayFallback(transport, socket, { iceServers: servers, iceRelayMode: 'fallback' }, { direction: 'send' });
    setState(transport, 'connecting');
    jest.advanceTimersByTime(8000);
    await flush();
    expect(restart).toHaveBeenCalledTimes(1);
    expect(transport.updateIceServers).toHaveBeenCalledWith({ iceServers: servers });
  });
});
