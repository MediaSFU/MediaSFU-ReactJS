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
 * If that still does not connect, the user is told their network is blocking the call instead of a silent call.
 * Every relay restart is reported to the server (`transport-ice-report`) so relay use can be counted.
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

/** Transport options for device.createSendTransport / createRecvTransport. Only 'always' adds the relay up front. */
export function transportOptionsWithRelay<T extends object>(params: T, offer?: IceRelayOffer | null): T & { iceServers?: RTCIceServer[] } {
  const iceServers = validServers(offer);
  return offer?.iceRelayMode === 'always' && iceServers ? { ...params, iceServers } : { ...params };
}

const ack = (socket: any, event: string, payload: any, timeoutMs: number) => new Promise<any>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
  socket.emit(event, payload, (response: any) => { clearTimeout(timer); resolve(response); });
});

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
    const offered = validServers(offer);
    if (!offered) {
      // No relay on this server: give ICE a little longer, then say so instead of staying silent.
      if (!(await waitConnected(connectWaitMs)) && current()) { report('unavailable'); blocked(); }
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
    else if (state === 'connected' && !attempted) dispose();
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
