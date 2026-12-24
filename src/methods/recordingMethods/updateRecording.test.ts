import { updateRecording } from "./updateRecording";

const setup = (over: Record<string, unknown> = {}) => {
  const sent: string[] = [];
  const alerts: string[] = [];
  const paused: boolean[] = [];
  const noop = () => undefined;
  const socket = {
    connected: true,
    emit: (action: string, _data: unknown, ack: (answer: unknown) => void) => {
      sent.push(action);
      ack({ success: true, reason: "", recordState: "", pauseCount: 1 });
    },
  };
  const parameters: Record<string, unknown> = {
    roomName: "s0room12345", userRecordingParams: {}, socket, localSocket: undefined,
    recordingMediaOptions: "video", videoAlreadyOn: true, audioAlreadyOn: true,
    recordStarted: true, recordPaused: false, recordResumed: false, recordStopped: false,
    recordChangeSeconds: 0, pauseRecordCount: 0, recordingVideoPausesLimit: 3, recordingAudioPausesLimit: 3,
    isTimerRunning: true, canPauseResume: true, confirmedToRecord: true, startReport: true, endReport: false, canRecord: true,
    recordElapsedTime: 20, showAlert: ({ message }: { message: string }) => alerts.push(message),
    rePort: async () => undefined,
    ...over,
  };
  const all = new Proxy(parameters, {
    get: (target, key: string) => key in target ? target[key]
      : key === "updateRecordPaused" ? (value: boolean) => paused.push(value)
        : key === "getUpdatedAllParams" ? () => all : key.startsWith("update") ? noop : undefined,
  });
  return { run: () => updateRecording({ parameters: all as never }), sent, alerts, paused };
};

describe("pausing a recording with the camera or microphone off", () => {
  it.each([["video", { videoAlreadyOn: false }], ["audio", { audioAlreadyOn: false }]])("pauses a %s recording", async (recordingMediaOptions, off) => {
    const t = setup({ recordingMediaOptions, ...off });
    await t.run();
    expect(t.sent).toEqual(["pauseRecord"]);
    expect(t.paused).toEqual([true]);
    expect(t.alerts).toEqual(["Recording paused"]);
  });

  it("pauses again after a resume", async () => {
    const t = setup({ videoAlreadyOn: false, recordResumed: true });
    await t.run();
    expect(t.sent).toEqual(["pauseRecord"]);
  });

  it("still keeps the limit of pauses and the 15 seconds", async () => {
    const limit = setup({ videoAlreadyOn: false, pauseRecordCount: 3 });
    await limit.run();
    const early = setup({ videoAlreadyOn: false, canPauseResume: false });
    await early.run();
    expect([limit.sent, early.sent]).toEqual([[], []]);
    expect([limit.alerts.length, early.alerts.length]).toEqual([1, 1]);
  });

  it.each([["video", { videoAlreadyOn: false }], ["audio", { audioAlreadyOn: false }]])("still asks for it when resuming a %s recording", async (recordingMediaOptions, off) => {
    const t = setup({ recordingMediaOptions, recordPaused: true, ...off });
    await t.run();
    expect(t.sent).toEqual([]);
    expect(t.alerts).toHaveLength(1);
  });

  it("does nothing once the recording has stopped", async () => {
    const t = setup({ videoAlreadyOn: false, recordStopped: true });
    await t.run();
    expect(t.sent).toEqual([]);
    expect(t.alerts).toEqual(["Recording has already stopped"]);
  });
});
