import {
  waitForRoomAdmission,
  WAITING_ROOM_DECLINED_MESSAGE,
  WAITING_ROOM_UNSUPPORTED_MESSAGE,
} from "./waitForRoomAdmission";
import { joinRoomOnMediaSFU } from "./joinRoomOnMediaSFU";

const secret = "a".repeat(64);
const apiKey = "b".repeat(64);
const base = { roomName: "s123abc", userName: "guest1", secret, apiUserName: "acct123", apiKey, endpoint: "https://x/v1/rooms/" };

function scripted(answers: Array<{ status: number; body: unknown } | Error>) {
  const calls: Array<{ url: string; body: unknown }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const next = answers.shift();
    if (!next) throw new Error("no more answers");
    if (next instanceof Error) throw next;
    return { status: next.status, ok: next.status < 300, json: async () => next.body } as Response;
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const instant = { sleep: async () => {}, intervalMs: 1000 };

test("polls waitStatus until admitted and returns the join fields", async () => {
  const { calls, fetchImpl } = scripted([
    { status: 200, body: { status: "waiting", waiting: true, success: true } },
    { status: 504, body: { code: "wait-status-timeout" } },
    { status: 200, body: { status: "admitted", roomName: "s123abc", secret, link: "https://sp00901.mediasfu.com", publicURL: "u" } },
  ]);
  const seen: string[] = [];
  const result = await waitForRoomAdmission({ ...base, ...instant, fetchImpl, onStatus: (s) => seen.push(s) });
  expect(result.status).toBe("admitted");
  expect(result.data).toEqual({ roomName: "s123abc", userName: "guest1", secret, link: "https://sp00901.mediasfu.com", publicURL: "u" });
  expect(calls[0].body).toEqual({ action: "waitStatus", meetingID: "s123abc", userName: "guest1", secret });
  expect(seen).toEqual(["waiting", "admitted"]);
});

test("declined, ended and an older server stop waiting with a clear message", async () => {
  expect((await waitForRoomAdmission({ ...base, ...instant, fetchImpl: scripted([{ status: 403, body: { status: "declined" } }]).fetchImpl })).error)
    .toBe(WAITING_ROOM_DECLINED_MESSAGE);
  expect((await waitForRoomAdmission({ ...base, ...instant, fetchImpl: scripted([{ status: 410, body: { status: "ended" } }]).fetchImpl })).status)
    .toBe("ended");
  expect((await waitForRoomAdmission({ ...base, ...instant, fetchImpl: scripted([{ status: 400, body: { error: "action must be" } }]).fetchImpl })).error)
    .toBe(WAITING_ROOM_UNSUPPORTED_MESSAGE);
});

test("gives up after the time limit and can be cancelled", async () => {
  let t = 0;
  const waiting = Array.from({ length: 50 }, () => ({ status: 200, body: { status: "waiting" } }));
  const timedOut = await waitForRoomAdmission({
    ...base, fetchImpl: scripted(waiting).fetchImpl, timeoutMs: 10_000, intervalMs: 3000,
    now: () => t, sleep: async (ms) => { t += ms; },
  });
  expect(timedOut.status).toBe("timeout");
  const controller = new AbortController();
  controller.abort();
  expect((await waitForRoomAdmission({ ...base, ...instant, signal: controller.signal, fetchImpl: scripted([]).fetchImpl })).status)
    .toBe("cancelled");
});

test("never hands out an admitted answer without a link", async () => {
  const { fetchImpl } = scripted([
    { status: 200, body: { status: "admitted", link: "" } },
    { status: 200, body: { status: "admitted", link: "https://sp00901.mediasfu.com" } },
  ]);
  expect((await waitForRoomAdmission({ ...base, ...instant, fetchImpl })).data?.link).toBe("https://sp00901.mediasfu.com");
});

test("joinRoomOnMediaSFU waits for admission and resolves as a normal join", async () => {
  const realFetch = global.fetch;
  const realSetTimeout = global.setTimeout;
  const answers = [
    { status: 200, body: { waiting: true, roomName: "s123abc", userName: "guest1", secret, link: null, success: true } },
    { status: 200, body: { status: "admitted", roomName: "s123abc", secret, link: "https://sp00901.mediasfu.com", publicURL: "u" } },
  ];
  global.fetch = (async () => {
    const next = answers.shift()!;
    return { status: next.status, ok: true, json: async () => next.body, text: async () => JSON.stringify(next.body) } as Response;
  }) as unknown as typeof fetch;
  (global as unknown as { setTimeout: unknown }).setTimeout = ((fn: () => void) => { fn(); return 0; }) as unknown;
  try {
    const result = await joinRoomOnMediaSFU({
      payload: { action: "join", meetingID: "s123abc", userName: "guest1" },
      apiUserName: "acct123",
      apiKey,
    });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ roomName: "s123abc", secret, link: "https://sp00901.mediasfu.com", waiting: false });
  } finally {
    global.fetch = realFetch;
    global.setTimeout = realSetTimeout;
  }
});
