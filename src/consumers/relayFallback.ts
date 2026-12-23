/**
 * TURN relay fallback (turn-relay-v1).
 *
 * Media servers accept ICE only on a high UDP/TCP port range, so a network that blocks those ports (corporate, hotel,
 * some VPNs) used to leave a transport "connecting" forever with nothing sent. Servers that offer a relay answer
 * createWebRtcTransport with short-lived TURN credentials beside `params`:
 *
 *   { params, iceServers: [{ urls, username, credential }], iceRelayMode: 'fallback' | 'always', iceRelayAfterMs: 8000 }
 *
 * - 'always': the transport is created with the relay already allowed (ICE uses it only when direct paths fail).
 * - 'fallback': the transport starts direct; if it is still not connected `iceRelayAfterMs` after ICE starts, ICE is
 *   restarted once with the relay allowed (fresh credentials come with the restart answer).
 *   Where ICE servers cannot be changed on a live transport (Firefox, React Native), 'fallback' allows the relay up
 *   front instead, as 'always' does. ICE still prefers direct pairs, so the relay carries media only when they fail.
 * If that still does not connect, the user is told their network is blocking the call instead of a silent call.
 * Every relay restart is reported to the server (`transport-ice-report`) so relay use can be counted.
 *
 * Firefox: mediasoup-client's Firefox handlers always throw from updateIceServers ("Firefox does not implement
 * pc.setConfiguration()"), even though the browser's RTCPeerConnection has both configuration methods.
 * React Native: react-native-webrtc (124) has setConfiguration but no getConfiguration, which mediasoup-client's
 * updateIceServers needs.
 * On both, the relay restart is never asked of the server (a direct path that is still coming up is not cut); the
 * relay offered with the transport goes into the RTCPeerConnection constructor instead.
 */

export interface IceRelayOffer {
  iceServers?: RTCIceServer[];
  iceRelayMode?: 'fallback' | 'always' | string;
  iceRelayAfterMs?: number;
}

export interface RelayFallbackOptions {
  direction: 'send' | 'recv';
  onBlocked?: () => void;
  /** How long to wait for the relay restart to connect before calling onBlocked. */
  connectWaitMs?: number;
}

const validServers = (offer?: IceRelayOffer | null): RTCIceServer[] | null =>
  Array.isArray(offer?.iceServers) && offer!.iceServers!.length ? offer!.iceServers! : null;

/** A mediasoup-client handler name, or something that carries one: a Device (handlerName) or a Transport (handler.name). */
export type RelayPlatform = string | { handlerName?: string; handler?: { name?: string } } | null | undefined;

const handlerNameOf = (platform: RelayPlatform): string => {
  if (typeof platform === 'string') return platform;
  try {
    const value: any = platform as any;
    return String(value?.handlerName || value?.handler?.name || '');
  } catch (_) {
    return '';
  }
};

/**
 * Whether this platform cannot change ICE servers on a live transport, so a relay must be in place at creation:
 * mediasoup-client's Firefox handlers (updateIceServers always throws) and React Native (no getConfiguration).
 * An unknown handler counts as React Native only when the runtime says so.
 */
export function relayNeedsUpFront(platform?: RelayPlatform): boolean {
  const name = handlerNameOf(platform);
  if (name) return /^(firefox|reactnative)/i.test(name);
  return (globalThis as any).navigator?.product === 'ReactNative';
}

/**
 * Transport options for device.createSendTransport / createRecvTransport. 'always' adds the relay up front; so does
 * 'fallback' on a platform that cannot add it later (pass the Device, or its handlerName).
 */
export function transportOptionsWithRelay<T extends object>(params: T, offer?: IceRelayOffer | null, platform?: RelayPlatform): T & { iceServers?: RTCIceServer[] } {
  const iceServers = validServers(offer);
  const upFront = offer?.iceRelayMode === 'always' || (offer?.iceRelayMode === 'fallback' && relayNeedsUpFront(platform));
  return upFront && iceServers ? { ...params, iceServers } : { ...params };
}

const ack = (socket: any, event: string, payload: any, timeoutMs: number) => new Promise<any>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
  socket.emit(event, payload, (response: any) => { clearTimeout(timer); resolve(response); });
});

/**
 * Whether ICE servers can be changed on this transport's peer connection. mediasoup-client's Firefox handlers always
 * throw from updateIceServers; elsewhere it reads pc.getConfiguration() before pc.setConfiguration(), and
 * react-native-webrtc does not implement getConfiguration.
 */
export function canUpdateIceServers(transport: any): boolean {
  if (typeof transport?.updateIceServers !== 'function' || typeof transport?.restartIce !== 'function') return false;
  if (/^(firefox|reactnative)/i.test(handlerNameOf(transport))) return false;
  let pc: any;
  try { pc = transport.handler?._pc; } catch (_) { pc = undefined; }
  if (pc) return typeof pc.getConfiguration === 'function' && typeof pc.setConfiguration === 'function';
  const Ctor = (globalThis as any).RTCPeerConnection;
  return !Ctor || typeof Ctor.prototype?.getConfiguration === 'function';
}

/** Which candidate the connected transport uses: host, srflx, prflx or relay (and over what). */
export async function selectedCandidate(transport: any): Promise<{ candidateType: string; protocol: string; relayProtocol: string }> {
  const out = { candidateType: 'unknown', protocol: 'unknown', relayProtocol: 'unknown' };
  try {
    const report: any = await transport.getStats();
    const stats: any[] = [];
    report.forEach((s: any) => stats.push(s));
    const byId = (id: string) => stats.find((s) => s.id === id);
    const t = stats.find((s) => s.type === 'transport' && s.selectedCandidatePairId);
    const pair = (t && byId(t.selectedCandidatePairId)) ||
      stats.find((s) => s.type === 'candidate-pair' && s.state === 'succeeded' && (s.nominated || s.selected));
    const local = pair && byId(pair.localCandidateId);
    if (local) {
      out.candidateType = local.candidateType || 'unknown';
      out.protocol = local.protocol || 'unknown';
      out.relayProtocol = local.relayProtocol || 'unknown';
    }
  } catch (_) { /* stats are best effort */ }
  return out;
}

/**
 * Watches one transport and, when it stays stuck, restarts ICE once with the relay allowed.
 * Returns a dispose function. Safe beside attachTransportRecovery (which handles disconnected/failed).
 */
export function attachRelayFallback(transport: any, socket: any, offer: IceRelayOffer | null | undefined, options: RelayFallbackOptions): () => void {
  const afterMs = Math.max(3000, Math.min(20000, Number(offer?.iceRelayAfterMs) || 8000));
  const connectWaitMs = options.connectWaitMs ?? 12000;
  const socketId = socket?.id;
  let disposed = false;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempted = false;
  // 'fallback' on a platform that cannot add the relay later: the transport was created with it (transportOptionsWithRelay).
  const relayUpFront = offer?.iceRelayMode === 'fallback' && !!validServers(offer) && relayNeedsUpFront(transport);

  const current = () => !disposed && !transport.closed && socket?.connected !== false && socket?.id === socketId;
  const report = (phase: string, extra: Record<string, unknown> = {}) => {
    try { socket.emit('transport-ice-report', { transportId: transport.id, direction: options.direction, phase, waitedMs: Date.now() - startedAt, ...extra }); } catch (_) {}
  };
  const blocked = () => {
    if (!current()) return;
    report('blocked');
    try { options.onBlocked?.(); } catch (_) {}
    dispose();
  };
  // With the relay allowed up front, count the connections that use it (direct ones are not reported).
  const reportIfRelay = async () => {
    if (!relayUpFront) return;
    const candidate = await selectedCandidate(transport);
    if (candidate.candidateType === 'relay' && !transport.closed && socket?.id === socketId) report('connected', candidate);
  };
  const waitConnected = (ms: number) => new Promise<boolean>((resolve) => {
    if (transport.connectionState === 'connected') return resolve(true);
    const done = (ok: boolean) => { clearTimeout(t); transport.off?.('connectionstatechange', on); resolve(ok); };
    const on = (state: string) => { if (state === 'connected') done(true); else if (state === 'closed') done(false); };
    const t = setTimeout(() => done(transport.connectionState === 'connected'), ms);
    transport.on('connectionstatechange', on);
  });

  const relayRestart = async () => {
    timer = undefined;
    if (!current() || attempted || transport.connectionState === 'connected') return;
    attempted = true;
    const offered = canUpdateIceServers(transport) ? validServers(offer) : null;
    if (!offered) {
      // No relay on this server, or this platform cannot add it now (it was allowed up front if offered): give ICE a
      // little longer, then say so instead of staying silent.
      if (await waitConnected(connectWaitMs)) {
        if (current()) { await reportIfRelay(); dispose(); }
      } else if (current()) {
        if (!relayUpFront) report('unavailable');
        blocked();
      }
      return;
    }
    let answer: any = null;
    for (let i = 0; i < 2 && current() && !answer?.iceParameters; i++) {
      try { answer = await ack(socket, 'transport-restart-ice', { transportId: transport.id, relay: true }, 8000); } catch (_) { answer = null; }
      // The server throttles restarts to one per 2 s; the regular recovery may have just used it.
      if (!answer?.iceParameters && i === 0) await new Promise((r) => setTimeout(r, 2100));
    }
    if (!current()) return;
    if (transport.connectionState === 'connected') return dispose();
    if (!answer?.iceParameters) return blocked();
    try {
      await transport.updateIceServers({ iceServers: validServers(answer) || offered });
      await transport.restartIce({ iceParameters: answer.iceParameters });
    } catch (_) {
      return blocked();
    }
    if (await waitConnected(connectWaitMs)) {
      if (!current()) return;
      report('connected', await selectedCandidate(transport));
      dispose();
    } else blocked();
  };

  const start = () => {
    if (startedAt || disposed) return;
    startedAt = Date.now();
    timer = setTimeout(() => { void relayRestart(); }, afterMs);
  };
  const changed = (state: string) => {
    if (state === 'connecting' || state === 'checking') start();
    else if (state === 'connected' && !attempted) { void reportIfRelay(); dispose(); }
    else if (state === 'closed') dispose();
  };
  const onConnect = () => start();
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (timer) clearTimeout(timer);
    transport.off?.('connectionstatechange', changed);
    transport.off?.('connect', onConnect);
    socket?.off?.('disconnect', dispose);
  };

  transport.on('connectionstatechange', changed);
  // 'connect' fires when the first producer/consumer needs the transport: ICE starts then, even if no state change shows.
  transport.on('connect', onConnect);
  socket?.on?.('disconnect', dispose);
  transport.observer?.once?.('close', dispose);
  if (transport.connectionState === 'connecting') start();
  return dispose;
}

const warned = new WeakSet<object>();
export const NETWORK_BLOCKED_MESSAGE =
  'Your network is blocking the call connection. Try another network (a phone hotspot works) or turn off your VPN, then rejoin.';

/** Show the blocked-network message once per socket, however many transports hit it. */
export function showNetworkBlocked(parameters: any, socket: any) {
  if (socket && typeof socket === 'object') {
    if (warned.has(socket)) return;
    warned.add(socket);
  }
  const live = parameters?.getCurrentParams?.() ?? parameters?.getUpdatedAllParams?.() ?? parameters;
  live?.showAlert?.({ message: NETWORK_BLOCKED_MESSAGE, type: 'danger', duration: 15000 });
}
