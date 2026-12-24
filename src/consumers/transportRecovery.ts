/**
 * Bounded ICE recovery shared by sending and receiving transports.
 * Keeps tracks/producers alive while ICE is restarted on both endpoints.
 *
 * A browser reports `failed` about 17 s after the last packet, but
 * the control socket can outlive the media by 45 s (Socket.IO's default ping interval plus timeout). Two tries ended
 * about 30 s after the loss and closed a connection that would have come back. When the socket itself goes, this
 * stops: the reconnect then rejoins and builds new transports.
 *
 * As long as the control socket lives and the server still knows the transport, giving up helps nobody: the server
 * keeps the old microphone and answers a new one with it, so a second transport stays silent. After the quick tries this
 * therefore goes on slowly, and the person is told. It ends at once when the server says that the transport is gone, after
 * four refusals in a row, and otherwise after ten minutes.
 */
const MAX_ATTEMPTS = 4;
// The server accepts one restart per transport every two seconds.
const PAUSES_MS = [2100, 4000, 6000];
const SLOW_PAUSE_MS = 10000;
const GIVE_UP_AFTER_MS = 10 * 60 * 1000;
// After an outage on the server's side everybody in a room loses the connection in the same second. Each wait is up to
// half as long again, at random, so that they don't all ask at once.
const spread = (ms: number) => Math.round(ms * (1 + Math.random() / 2));

/**
 * Why recovery ended: 'failed' after bounded ICE restarts did not reconnect;
 * 'gone' when the server reports the transport no longer exists (it closed
 * its side, for example because the remote producer left). Restarting a
 * transport the server has closed cannot succeed, so 'gone' ends at once.
 */
export type TransportRecoveryFailure = 'failed' | 'gone';

/** Server acknowledgement for a transport it no longer holds for this socket. */
export const TRANSPORT_GONE_ERROR = 'Transport unavailable';

type Notify = (alert: { message: string; type: 'danger' | 'success'; duration: number }) => void;
export const LOST_MESSAGE = 'Connection lost. Others may not hear or see you. Reconnecting...';
export const BACK_MESSAGE = 'You are connected again.';
// One person has one connection for sending and several for listening: one message for all of them together.
const lostTransports = new Set<object>();
let lostToldAt = 0;
const tellLost = (transport: object, notify?: Notify) => {
  lostTransports.add(transport);
  if (Date.now() - lostToldAt < 15000) return;
  lostToldAt = Date.now();
  try { notify?.({ message: LOST_MESSAGE, type: 'danger', duration: 15000 }); } catch (_) { /* The app's alert must not stop the repair. */ }
};
const forgetLost = (transport: object, notify?: Notify) => {
  if (!lostTransports.delete(transport) || lostTransports.size) return;
  lostToldAt = 0;
  try { notify?.({ message: BACK_MESSAGE, type: 'success', duration: 4000 }); } catch (_) { /* As above. */ }
};

/** Says something through the room's alert of the moment, not through the one from the start of the call. */
export const alertThrough = (parameters: any): Notify => (alert) => {
  const live = parameters.getCurrentParams?.() ?? parameters.getUpdatedAllParams?.() ?? parameters;
  live.showAlert?.(alert);
};

export function attachTransportRecovery(
  transport: any,
  socket: any,
  onFailure: (reason: TransportRecoveryFailure) => void,
  notify?: Notify,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  let recovering = false;
  let attempts = 0;
  let refusals = 0;
  let gone = false;
  let lostAt = 0;
  const socketId = socket.id;
  const listeners: Array<() => void> = [];
  const report = (state: string) => {
    transport.appData = { ...transport.appData, recoveryState: state };
    transport.observer?.emit('recoverychange', state);
  };
  const back = () => {
    attempts = 0;
    refusals = 0;
    lostAt = 0;
    report('connected');
    forgetLost(transport, notify);
  };
  const clearTimer = () => { if (timer) clearTimeout(timer); timer = undefined; };
  const current = () => !disposed && !transport.closed && socket.connected !== false && socket.id === socketId;
  const dispose = () => {
    disposed = true;
    clearTimer();
    forgetLost(transport);
    listeners.splice(0).forEach(cancel => cancel());
    socket.off?.('disconnect', dispose);
    transport.off?.('connectionstatechange', changed);
    transport.observer?.off?.('close', dispose);
  };
  const failed = () => {
    if (disposed) return;
    report(gone ? 'gone' : 'failed');
    try { onFailure(gone ? 'gone' : 'failed'); } catch (_) { /* UI callbacks must not prevent teardown. */ }
    try { transport.close(); } finally { dispose(); }
  };
  const waitConnected = () => new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      transport.off?.('connectionstatechange', connected);
      const i = listeners.indexOf(cancel);
      if (i >= 0) listeners.splice(i, 1);
      error ? reject(error) : resolve();
    };
    const connected = (state: string) => { if (state === 'connected') finish(); };
    const cancel = () => finish(new Error('Recovery cancelled'));
    const deadline = setTimeout(() => finish(new Error('ICE recovery timed out')), 10000);
    listeners.push(cancel);
    transport.on('connectionstatechange', connected);
    if (transport.connectionState === 'connected') finish();
  });
  const restart = async () => {
    if (!current() || recovering) return;
    recovering = true;
    report('recovering');
    if (!lostAt) lostAt = Date.now();
    try {
      while (current() && !gone && refusals < MAX_ATTEMPTS && (attempts < MAX_ATTEMPTS || Date.now() - lostAt < GIVE_UP_AFTER_MS)) {
        // Connectivity may return during retry backoff. Do not restart a
        // working connection; an already-requested restart still completes
        // below so the client applies the server's new ICE parameters.
        if (transport.connectionState === 'connected') {
          back();
          return;
        }
        attempts++;
        try {
          const iceParameters = await new Promise<any>((resolve, reject) => {
            let settled = false;
            const finish = (error?: Error, value?: any) => {
              if (settled) return;
              settled = true;
              clearTimeout(deadline);
              const i = listeners.indexOf(cancel);
              if (i >= 0) listeners.splice(i, 1);
              error ? reject(error) : resolve(value);
            };
            const cancel = () => finish(new Error('Recovery cancelled'));
            const deadline = setTimeout(() => finish(new Error('ICE restart acknowledgement timed out')), 8000);
            listeners.push(cancel);
            socket.emit('transport-restart-ice', { transportId: transport.id }, (response: any) => {
              if (response?.error === TRANSPORT_GONE_ERROR) gone = true;
              if (!response?.iceParameters || response.error) {
                refusals++;
                finish(new Error(response?.error || 'Invalid ICE response'));
              } else {
                refusals = 0;
                finish(undefined, response.iceParameters);
              }
            });
          });
          if (!current()) return;
          await new Promise<void>((resolve, reject) => {
            let settled = false;
            const finish = (error?: Error) => {
              if (settled) return;
              settled = true;
              clearTimeout(deadline);
              const i = listeners.indexOf(cancel);
              if (i >= 0) listeners.splice(i, 1);
              error ? reject(error) : resolve();
            };
            const cancel = () => finish(new Error('Recovery cancelled'));
            const deadline = setTimeout(() => finish(new Error('Local ICE restart timed out')), 8000);
            listeners.push(cancel);
            Promise.resolve().then(() => {
              if (!current()) throw new Error('Recovery cancelled');
              return transport.restartIce({ iceParameters });
            }).then(() => finish(), error => finish(error));
          });
          if (!current()) return;
          await waitConnected();
          if (!current()) return;
          back();
          return;
        } catch (_) {
          if (!current()) return;
          if (transport.connectionState === 'connected') {
            back();
            return;
          }
          if (gone) continue;
          if (attempts >= MAX_ATTEMPTS && refusals < MAX_ATTEMPTS) {
            report('lost');
            tellLost(transport, notify);
          }
          if (refusals < MAX_ATTEMPTS) {
            // Respect the server's restart throttle, including
            // immediate acknowledgement failures. Teardown cancels the wait.
            await new Promise<void>(resolve => {
              const cancel = () => {
                clearTimeout(delay);
                const i = listeners.indexOf(cancel);
                if (i >= 0) listeners.splice(i, 1);
                resolve();
              };
              const delay = setTimeout(cancel, spread(PAUSES_MS[attempts - 1] ?? SLOW_PAUSE_MS));
              listeners.push(cancel);
            });
          }
        }
      }
      if (current()) failed();
    } finally {
      recovering = false;
    }
  };
  const changed = (state: string) => {
    if (disposed) return;
    if (state === 'connected') {
      clearTimer();
      if (!recovering) back();
    } else if (state === 'disconnected') {
      if (recovering || timer) return;
      report('waiting');
      timer = setTimeout(() => { timer = undefined; void restart(); }, spread(3000));
    } else if (state === 'failed') {
      clearTimer();
      void restart();
    } else if (state === 'closed') dispose();
  };
  socket.on?.('disconnect', dispose);
  transport.on('connectionstatechange', changed);
  transport.observer?.once('close', dispose);
  return dispose;
}

/** Clear publishing indicators only if this is still the active transport. */
export function clearFailedSendState(parameters: any, transport: any, local = false) {
  const live = parameters.getCurrentParams?.() ?? parameters.getUpdatedAllParams?.() ?? parameters;
  if ((local ? live.localProducerTransport : live.producerTransport) !== transport) return;
  if (local) {
    live.updateLocalProducerTransport?.(null);
    live.updateLocalTransportCreated?.(false);
    return;
  }
  for (const kind of ['Audio', 'Video', 'Screen']) {
    const key = kind.toLowerCase();
    live['update' + kind + 'Producer']?.(null);
    live['updateTransportCreated' + kind]?.(false);
    live['update' + kind + 'AlreadyOn']?.(false);
    // Notify room membership using the existing pause protocol. An explicit
    // retry reacquires capture if transport closure ends its owned track.
    live.socket?.emit('pauseProducerMedia', { mediaTag: key, roomName: live.roomName });
  }
  live.updateProducerTransport?.(null);
  live.updateTransportCreated?.(false);
  // A paused producer no longer exists after terminal teardown. The next
  // explicit microphone action must capture/publish again, not resume it.
  // audioAlreadyOn stays false: recovery never unmutes or requests capture.
  live.updateAudioPaused?.(false);
  live.showAlert?.({ message: 'Media connection could not recover. You can retry your microphone, or rejoin to restore audio and video.', type: 'danger', duration: 10000 });
}
