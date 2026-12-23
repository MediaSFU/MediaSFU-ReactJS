import { createRoomOnMediaSFU } from './createRoomOnMediaSFU';
import {
  joinRoomOnMediaSFU,
  type CreateJoinRoomResponse,
} from './joinRoomOnMediaSFU';
import { resolveMediaSFURoomApi } from './resolveMediaSFURoomApi';
import { getSignAssistOnMediaSFU, stopSignAssistOnMediaSFU } from './signAssistOnMediaSFU';
import type {
  CreateMediaSFURoomOptions,
  JoinMediaSFURoomOptions,
} from '../../@types/types';

const validApiUserName = 'sampleusr';
const validApiKey = 'a'.repeat(64);
const expectedManagedRoomApiUrl = resolveMediaSFURoomApi('', 'createRoom');

const createPayload: CreateMediaSFURoomOptions = {
  action: 'create',
  duration: 60,
  capacity: 12,
  userName: 'host01',
};

const joinPayload: JoinMediaSFURoomOptions = {
  action: 'join',
  meetingID: 'room123',
  userName: 'guest01',
};

const createPendingKey = (payload: CreateMediaSFURoomOptions) =>
  `mediasfu_pending_create_${payload.userName}_${payload.duration}_${payload.capacity}`;

const mockSuccessResponse = (
  overrides: Partial<CreateJoinRoomResponse> = {}
) => ({
  ok: true,
  json: async () => ({
    message: 'Room ready',
    roomName: 'room123',
    publicURL: 'https://sp00008.mediasfu.com/meet/room123/secret',
    link: 'https://sp00008.mediasfu.com',
    secret: 'secret',
    success: true,
    ...overrides,
  }),
});

describe('MediaSFU room helpers', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    localStorage.clear();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    localStorage.clear();
  });

  it('rejects invalid create credentials before issuing a request', async () => {
    const result = await createRoomOnMediaSFU({
      payload: createPayload,
      apiUserName: 'short',
      apiKey: 'invalid',
    });

    expect(result).toEqual({
      data: { error: 'Invalid credentials' },
      success: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates rooms against the managed API by default and clears the pending marker on success', async () => {
    fetchMock.mockResolvedValue(mockSuccessResponse());

    const result = await createRoomOnMediaSFU({
      payload: createPayload,
      apiUserName: validApiUserName,
      apiKey: validApiKey,
    });

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      expectedManagedRoomApiUrl,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: `Bearer ${validApiUserName}:${validApiKey}`,
        }),
        body: JSON.stringify(createPayload),
      })
    );
    expect(localStorage.getItem(createPendingKey(createPayload))).toBeNull();
  });

  it('forwards explicit room audio denoising opt-in and opt-out without changing defaults', async () => {
    fetchMock.mockResolvedValue(mockSuccessResponse());

    for (const policy of [{ enabled: true } as const, { enabled: false } as const]) {
      const payload: CreateMediaSFURoomOptions = {
        ...createPayload,
        backendAudioDenoise: policy,
      };
      const result = await createRoomOnMediaSFU({
        payload,
        apiUserName: validApiUserName,
        apiKey: validApiKey,
      });
      expect(result.success).toBe(true);
      expect(JSON.parse(fetchMock.mock.lastCall?.[1].body)).toMatchObject({
        backendAudioDenoise: policy,
      });
    }
    expect(createPayload.backendAudioDenoise).toBeUndefined();
  });

  it('blocks duplicate in-flight create requests', async () => {
    localStorage.setItem(
      createPendingKey(createPayload),
      JSON.stringify({ timestamp: Date.now() })
    );

    const result = await createRoomOnMediaSFU({
      payload: createPayload,
      apiUserName: validApiUserName,
      apiKey: validApiKey,
    });

    expect(result).toEqual({
      data: { error: 'Room creation already in progress' },
      success: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('routes create requests to Community Edition when a non-MediaSFU localLink is provided', async () => {
    fetchMock.mockResolvedValue(mockSuccessResponse({ roomName: 'ce-room' }));

    await createRoomOnMediaSFU({
      payload: createPayload,
      apiUserName: validApiUserName,
      apiKey: validApiKey,
      localLink: 'http://localhost:3000/',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/createRoom',
      expect.any(Object)
    );
  });

  it('joins rooms against the managed API by default', async () => {
    fetchMock.mockResolvedValue(mockSuccessResponse());

    const result = await joinRoomOnMediaSFU({
      payload: joinPayload,
      apiUserName: validApiUserName,
      apiKey: validApiKey,
    });

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      expectedManagedRoomApiUrl,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(joinPayload),
      })
    );
  });

  it('routes join requests to Community Edition when a non-MediaSFU localLink is provided', async () => {
    fetchMock.mockResolvedValue(mockSuccessResponse());

    await joinRoomOnMediaSFU({
      payload: joinPayload,
      apiUserName: validApiUserName,
      apiKey: validApiKey,
      localLink: 'http://localhost:3000/',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/joinRoom',
      expect.any(Object)
    );
  });

  it('keeps HTTP error details when join fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
    });

    const result = await joinRoomOnMediaSFU({
      payload: joinPayload,
      apiUserName: validApiUserName,
      apiKey: validApiKey,
    });

    expect(result).toEqual({
      data: { error: 'Unable to join room, HTTP error! Status: 503', status: 503 },
      success: false,
    });
  });

  it("sends signAssist and returns the answer's signAssist block", async () => {
    fetchMock.mockResolvedValue(mockSuccessResponse({
      signAssist: { state: 'joining', member: 'capsign', ratePerMinuteUsd: 0.22, maxMinutes: 60, avatar: true, signers: ['host01'], voice: false },
    }));
    const payload: CreateMediaSFURoomOptions = { ...createPayload, signAssist: { avatar: true, required: false } };

    const result = await createRoomOnMediaSFU({ payload, apiUserName: validApiUserName, apiKey: validApiKey });

    expect(JSON.parse(fetchMock.mock.lastCall?.[1].body).signAssist).toEqual({ avatar: true, required: false });
    expect(result.success).toBe(true);
    expect((result.data as CreateJoinRoomResponse).signAssist?.state).toBe('joining');
  });

  it("keeps the server's error and code when a create is refused", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 402,
      text: async () => JSON.stringify({ error: 'Not enough sign credit.', code: 'SIGN_CREDITS_REQUIRED' }),
    });

    const result = await createRoomOnMediaSFU({
      payload: { ...createPayload, signAssist: true },
      apiUserName: validApiUserName,
      apiKey: validApiKey,
    });

    expect(result).toEqual({
      data: { error: 'Unable to create room, Not enough sign credit.', code: 'SIGN_CREDITS_REQUIRED', status: 402 },
      success: false,
      raw: { error: 'Not enough sign credit.', code: 'SIGN_CREDITS_REQUIRED' },
    });
    expect(localStorage.getItem(createPendingKey(createPayload))).toBeNull();
  });

  it('keeps the old message for a refused create without a JSON body', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, text: async () => '' });

    const result = await createRoomOnMediaSFU({ payload: createPayload, apiUserName: validApiUserName, apiKey: validApiKey });

    expect(result).toEqual({
      data: { error: 'Unable to create room, HTTP error! Status: 503', status: 503 },
      success: false,
    });
  });

  it('reads and stops the sign assistant through the rooms API', async () => {
    const status = {
      state: 'joined', room: 'room123', minutes: 2, chargedUsd: 0.44, ratePerMinuteUsd: 0.22, maxMinutes: 60,
      avatar: true, signers: ['host01'], voice: false, stopReason: null, startedAt: null, endedAt: null, captions: null,
    };
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ signAssist: status }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ signAssist: { ...status, state: 'ended' } }) })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: 'No sign assistant in this room', code: 'SIGN_ASSIST_NOT_FOUND' }) });
    const options = { roomName: 'room123', apiUserName: validApiUserName, apiKey: validApiKey };

    const read = await getSignAssistOnMediaSFU(options);
    const stopped = await stopSignAssistOnMediaSFU(options);
    const missing = await getSignAssistOnMediaSFU(options);

    expect(read).toEqual({ success: true, data: status, raw: { signAssist: status } });
    expect(fetchMock.mock.calls[0][0]).toBe('https://mediasfu.com/v1/rooms/room123/sign-assist');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', headers: { Authorization: `Bearer ${validApiUserName}:${validApiKey}` } });
    expect(stopped.success && stopped.data.state).toBe('ended');
    expect(fetchMock.mock.calls[1][0]).toBe('https://mediasfu.com/v1/rooms/room123/sign-assist/stop');
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'POST' });
    expect(missing).toEqual({
      success: false,
      data: { error: 'Unable to read sign assist, No sign assistant in this room', status: 404, code: 'SIGN_ASSIST_NOT_FOUND' },
      raw: { error: 'No sign assistant in this room', code: 'SIGN_ASSIST_NOT_FOUND' },
    });
  });

  it('does not call Community Edition servers for sign assist', async () => {
    const result = await getSignAssistOnMediaSFU({
      roomName: 'room123', apiUserName: validApiUserName, apiKey: validApiKey, localLink: 'http://localhost:3000/',
    });

    expect(result).toEqual({ success: false, data: { error: 'Sign assist is available on MediaSFU Cloud only', code: 'SIGN_ASSIST_UNAVAILABLE' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends extra fields the typed ones do not set, never over typed or protected fields', async () => {
    fetchMock.mockResolvedValueOnce(mockSuccessResponse());

    await createRoomOnMediaSFU({
      payload: { ...createPayload, extra: { futureFlag: 'on', capacity: 99, action: 'join', userName: 'mallory', apiKey: 'x' } },
      apiUserName: validApiUserName,
      apiKey: validApiKey,
    });

    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toMatchObject({ action: 'create', userName: 'host01', capacity: 12, futureFlag: 'on' });
    expect(sent).not.toHaveProperty('extra');
    expect(sent).not.toHaveProperty('apiKey');
  });

  it('returns the whole server reply as raw on success and on refusal', async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify({ roomName: 'room123', secret: 's', link: 'l', publicURL: 'p', message: 'ok', success: true, futureReply: { a: 1 } }) })
      .mockResolvedValueOnce({ ok: false, status: 403, text: async () => JSON.stringify({ error: 'Room is locked', code: 'ROOM_LOCKED', futureHint: 'ask the host' }) });

    const joined = await joinRoomOnMediaSFU({ payload: { ...joinPayload, extra: { futureFlag: 1, meetingID: 'other' } }, apiUserName: validApiUserName, apiKey: validApiKey });
    const refused = await joinRoomOnMediaSFU({ payload: joinPayload, apiUserName: validApiUserName, apiKey: validApiKey });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ meetingID: 'room123', futureFlag: 1 });
    expect(joined.raw).toMatchObject({ futureReply: { a: 1 } });
    expect(refused).toEqual({
      success: false,
      data: { error: 'Unable to join room, Room is locked', status: 403, code: 'ROOM_LOCKED' },
      raw: { error: 'Room is locked', code: 'ROOM_LOCKED', futureHint: 'ask the host' },
    });
  });
});
