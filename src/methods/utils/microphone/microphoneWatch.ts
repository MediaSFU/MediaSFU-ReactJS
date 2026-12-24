import {
  captureMicrophone, isOwnMicrophone, isWebKit, markBroken, MediaDevicesLike, microphoneConstraints, MicrophoneHolders,
  releaseMicrophone,
} from './microphoneCapture';

/**
 * - `stopped`: the microphone delivers nothing any more, though it should. The SDK restarts it by itself.
 * - `interrupted` / `resumed`: the device took the microphone away (a phone call, another app) and gave it back.
 * - `restarting`: a new microphone is being taken, see `attempt`.
 * - `recovered`: the others can hear this person again.
 * - `failed`: the restarts did not help. Offer `restartMicrophone()` on a button; some devices need the tap.
 */
export type MicrophoneState = 'stopped' | 'interrupted' | 'resumed' | 'restarting' | 'recovered' | 'failed';
export type MicrophoneCause = 'no-sound-data' | 'ended' | 'device' | 'request';

export interface MicrophoneEvent {
  state: MicrophoneState;
  cause: MicrophoneCause;
  /** Which try this is, from 1. */
  attempt?: number;
  /** The browser's name for the problem, for example `NotAllowedError`. */
  error?: string;
  /** With `stopped`: how many seconds nothing had come when it was noticed. */
  secondsWithoutSound?: number;
  /** With `stopped`: true when the own camera, the players or the people had changed just before. */
  afterChange?: boolean;
  /** With `recovered` and `failed`: how many seconds after `stopped`, or after the tap. */
  secondsToResult?: number;
  /** The device's name for the microphone, for example "iPad Microphone" or a headset. */
  microphone?: string;
  /** What an iPhone or iPad says about the page's sound, where the browser tells: `play-and-record, active`. */
  audioSession?: string;
}

interface ProducerLike {
  id?: string;
  closed?: boolean;
  paused?: boolean;
  track?: MediaStreamTrack | null;
  rtpSender?: { getStats: () => Promise<any> };
  getStats?: () => Promise<any>;
  replaceTrack: (options: { track: MediaStreamTrack }) => Promise<void>;
}

/** What the watch reads from the room, and what it hands back. It is asked for every time, never kept. */
export interface MicrophoneRoom extends MicrophoneHolders {
  audioAlreadyOn?: boolean;
  audioProducer?: ProducerLike | null;
  localAudioProducer?: ProducerLike | null;
  producerTransport?: { connectionState?: string } | null;
  mediaDevices?: MediaDevicesLike;
  /** Read only to see that something changed around the microphone. */
  videoAlreadyOn?: boolean;
  audioOnlyStreams?: unknown[];
  allVideoStreams?: unknown[];
  participants?: Array<{ muted?: boolean; videoOn?: boolean }>;
  audioParams?: any;
  updateLocalStream?: (stream: MediaStream | null) => void;
  updateLocalStreamAudio?: (stream: MediaStream | null) => void;
  updateAudioParams?: (params: any) => void;
  updateDefAudioID?: (id: string) => void;
}

export interface MicrophoneWatchOptions {
  getRoom: () => MicrophoneRoom;
  onEvent: (event: MicrophoneEvent) => void;
  isHidden?: () => boolean;
  /** Only for tests. */
  timing?: Partial<typeof TIMING>;
}

const TIMING = {
  /** How often the microphone is looked at. */
  every: 1000,
  /** How long it may deliver nothing. Silence is data too, so quiet people are no problem. */
  still: 5000,
  /**
   * The same shortly after a change, on Safari and the iPhone: they rearrange the sound of the page when the own camera stops or
   * somebody's sound starts or ends, and that is when a microphone was seen to stand still. Other browsers can pause for
   * a second or two with a wireless headset, so they keep the longer time.
   */
  stillAfterChange: 2000,
  /** How long "shortly after" is. */
  alert: 10000,
  /** The pause before each try: the device needs a moment to let the old microphone go. */
  pauses: [1000, 2000, 3000],
  /** How long a new microphone has to show that it delivers. */
  prove: 3000,
};

export interface MicrophoneWatch {
  /** Looks once. The watch does it by itself while it runs. */
  check: () => Promise<void>;
  /** Lets the microphone go and takes a new one. For a button: call it from the tap. Resolves to true when it delivers. */
  restart: () => Promise<boolean>;
  stop: () => void;
}

const audioSession = (): string | undefined => {
  const session = typeof navigator === 'undefined' ? undefined : (navigator as unknown as { audioSession?: { type?: string; state?: string } }).audioSession;
  return session ? [session.type, session.state].filter(Boolean).join(', ') : undefined;
};
const inSeconds = (ms: number) => Math.round(ms / 100) / 10;

const pause = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** Seconds of sound that the microphone has delivered so far, or null when this browser doesn't tell. */
export const deliveredSeconds = async (producer: ProducerLike): Promise<number | null> => {
  const report = await (producer.rtpSender?.getStats() ?? producer.getStats?.());
  let seconds: number | null = null;
  report?.forEach?.((entry: any) => {
    if (entry.type === 'media-source' && entry.kind === 'audio' && typeof entry.totalSamplesDuration === 'number') {
      seconds = entry.totalSamplesDuration;
    }
  });
  return seconds;
};

/** Puts a new microphone in the place of the old one, for the room and for what is being sent. The others notice only the sound. */
export const putMicrophone = async (room: MicrophoneRoom, stream: MediaStream): Promise<void> => {
  const track = stream.getAudioTracks()[0];
  for (const producer of [room.audioProducer, room.localAudioProducer]) {
    if (producer && !producer.closed) await producer.replaceTrack({ track });
  }
  const local = room.localStream ?? new MediaStream();
  local.getAudioTracks().forEach((old) => { if (old !== track) local.removeTrack(old); });
  local.addTrack(track);
  room.updateLocalStream?.(local);
  room.updateLocalStreamAudio?.(stream);
  room.updateAudioParams?.({ ...(room.audioParams ?? {}), track });
  room.updateDefAudioID?.(track.getSettings?.().deviceId ?? '');
};

/** One new microphone, without the watch: for turning the microphone on again when the old one is of no use. */
export const renewMicrophone = async (room: MicrophoneRoom): Promise<void> => {
  const constraints = microphoneConstraints(room.audioProducer?.track ?? room.localStream?.getAudioTracks?.()[0]);
  releaseMicrophone(room);
  await pause(300);
  const devices = room.mediaDevices ?? navigator.mediaDevices;
  await putMicrophone(room, await captureMicrophone(devices, { audio: constraints, video: false }));
};

/**
 * Notices a microphone that is "live" and not muted but delivers nothing, and one that the device ended, and takes a new one.
 * It leaves alone: silence, a muted or paused microphone, a page in the background, a connection that is down, and sound that
 * the app publishes itself.
 */
export const watchMicrophone = ({ getRoom, onEvent, isHidden, timing }: MicrophoneWatchOptions): MicrophoneWatch => {
  const { every, still, stillAfterChange, alert, pauses, prove } = { ...TIMING, ...timing };
  const hidden = isHidden ?? (() => typeof document !== 'undefined' && document.visibilityState === 'hidden');
  let last: { producer: ProducerLike; track: MediaStreamTrack; seconds: number; since: number } | null = null;
  let looked = 0;
  let around = '';
  let alertUntil = 0;
  let running: Promise<boolean> | null = null;
  let stopped = false;
  let looking = false;
  let heard: MediaStreamTrack | null = null;
  /** After a failure, or for the app's own sound: told once, then quiet until there is another track. */
  let told: MediaStreamTrack | null = null;

  let began = 0;

  const tell = (event: MicrophoneEvent) => {
    if (stopped) return;
    const full = { ...event };
    const name = heard?.label || getRoom().audioProducer?.track?.label;
    const session = audioSession();
    if (name) full.microphone = name;
    if (session) full.audioSession = session;
    if (event.state === 'recovered' || event.state === 'failed') full.secondsToResult = inSeconds(Date.now() - began);
    onEvent(full);
  };
  const wanted = (producer: ProducerLike) => {
    const room = getRoom();
    return !stopped && Boolean(room.audioAlreadyOn) && room.audioProducer === producer && !producer.closed && !producer.paused;
  };

  const beAlert = () => { if (isWebKit()) alertUntil = Date.now() + alert; };
  /** The own camera, the players and the people. A change here is when the device rearranges its sound. */
  const noticeChanges = (room: MicrophoneRoom) => {
    const people = room.participants ?? [];
    const next = [
      Boolean(room.videoAlreadyOn), room.audioOnlyStreams?.length, room.allVideoStreams?.length, people.length,
      people.filter((person) => person.muted === false).length, people.filter((person) => person.videoOn).length,
    ].join();
    if (around && next !== around) beAlert();
    around = next;
  };

  const onEnded = () => { void check(); };
  const onMute = () => { last = null; if (getRoom().audioAlreadyOn && !running) tell({ state: 'interrupted', cause: 'device' }); };
  const onUnmute = () => { last = null; if (getRoom().audioAlreadyOn && !running) tell({ state: 'resumed', cause: 'device' }); };
  const listen = (track: MediaStreamTrack | null) => {
    if (track === heard) return;
    heard?.removeEventListener?.('ended', onEnded);
    heard?.removeEventListener?.('mute', onMute);
    heard?.removeEventListener?.('unmute', onUnmute);
    heard = track;
    track?.addEventListener?.('ended', onEnded);
    track?.addEventListener?.('mute', onMute);
    track?.addEventListener?.('unmute', onUnmute);
  };

  const delivers = async (producer: ProducerLike) => {
    const first = await deliveredSeconds(producer);
    if (first === null) return true;
    for (let waited = 0; waited < prove; waited += prove / 10) {
      await pause(prove / 10);
      if (!wanted(producer)) return true;
      const now = await deliveredSeconds(producer);
      if (now !== null && now > first) return true;
    }
    return false;
  };

  const run = async (cause: MicrophoneCause): Promise<boolean> => {
    const producer = getRoom().audioProducer;
    if (!producer || !wanted(producer)) return false;
    const old = producer.track;
    markBroken(old);
    let error: string | undefined;
    for (let attempt = 1; attempt <= pauses.length; attempt += 1) {
      tell({ state: 'restarting', cause, attempt });
      listen(null);
      releaseMicrophone(getRoom());
      await pause(pauses[attempt - 1]);
      // Muted or gone meanwhile: turning the microphone on again takes a new one.
      if (!wanted(producer)) return false;
      try {
        const room = getRoom();
        // The last try takes whatever microphone the device offers.
        const audio = microphoneConstraints(old, attempt < pauses.length);
        const stream = await captureMicrophone(room.mediaDevices ?? navigator.mediaDevices, { audio, video: false });
        if (stopped || producer.closed || getRoom().audioProducer !== producer) {
          stream.getTracks().forEach((track) => track.stop());
          return false;
        }
        await putMicrophone(getRoom(), stream);
        listen(producer.track ?? null);
        if (await delivers(producer)) {
          last = null;
          told = null;
          tell({ state: 'recovered', cause, attempt });
          return true;
        }
        markBroken(producer.track);
        error = 'NoSoundData';
      } catch (problem) {
        error = (problem as Error | undefined)?.name ?? 'Error';
        // Asking again would only ask the person again.
        if (error === 'NotAllowedError' || error === 'SecurityError') break;
      }
    }
    told = producer.track ?? null;
    tell({ state: 'failed', cause, error });
    return false;
  };

  const begin = (cause: MicrophoneCause) => {
    if (!running && cause === 'request') began = Date.now();
    running ??= run(cause).finally(() => { running = null; last = null; });
    return running;
  };

  const trouble = (track: MediaStreamTrack, cause: MicrophoneCause) => {
    const quiet = last ? inSeconds(Date.now() - last.since) : undefined;
    last = null;
    if (told === track) return;
    began = Date.now();
    tell({ state: 'stopped', cause, ...(quiet === undefined ? {} : { secondsWithoutSound: quiet }), ...(began < alertUntil ? { afterChange: true } : {}) });
    if (isOwnMicrophone(track)) void begin(cause);
    else told = track;
  };

  async function check() {
    if (stopped || running || looking) return;
    looking = true;
    try {
      const room = getRoom();
      const producer = room.audioProducer;
      const track = producer?.track ?? null;
      listen(track);
      noticeChanges(room);
      if (!producer || !track || !wanted(producer) || !track.enabled || hidden()) { last = null; return; }
      if (track.readyState === 'ended') { trouble(track, 'ended'); return; }
      const connection = room.producerTransport?.connectionState;
      if (track.muted || (connection && connection !== 'connected')) { last = null; return; }
      const seconds = await deliveredSeconds(producer);
      const now = Date.now();
      const slept = now - looked > every * 2.5;
      looked = now;
      // A browser that never counts would always look stuck. Only WebKit is known to start with a stuck microphone.
      if (seconds === null || (seconds === 0 && !isWebKit())) { last = null; return; }
      if (!last || last.producer !== producer || last.track !== track || last.seconds !== seconds) {
        last = { producer, track, seconds, since: now };
        return;
      }
      // The page itself stood still: that proves nothing about the microphone.
      if (slept) { last.since = now; return; }
      if (now - last.since >= (now < alertUntil ? stillAfterChange : still) && wanted(producer)) trouble(track, 'no-sound-data');
    } catch {
      last = null;
    } finally {
      looking = false;
    }
  }

  // Headphones in or out, and the device taking or giving back the sound, rearrange it, too.
  const devices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
  const session = typeof navigator === 'undefined' ? undefined : (navigator as unknown as { audioSession?: EventTarget }).audioSession;
  devices?.addEventListener?.('devicechange', beAlert);
  session?.addEventListener?.('statechange', beAlert);
  const timer = setInterval(() => { void check(); }, every);
  return {
    check,
    restart: () => { told = null; return begin('request'); },
    stop: () => {
      stopped = true;
      clearInterval(timer);
      devices?.removeEventListener?.('devicechange', beAlert);
      session?.removeEventListener?.('statechange', beAlert);
      listen(null);
    },
  };
};
