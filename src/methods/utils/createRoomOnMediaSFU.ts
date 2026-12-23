import { hintCredentials } from './developerHints';
import { CreateJoinRoomError, CreateJoinRoomResponse, CreateJoinRoomType, CreateMediaSFURoomOptions, JoinMediaSFURoomOptions } from '../../@types/types';
import { resolveMediaSFURoomApi } from './resolveMediaSFURoomApi';
import { buildMediaSFURequestBody, readMediaSFURefusal, readMediaSFUReply } from './mediaSFURequest';
import { rememberRejoinCredential } from './rejoinCredentialStore';
import { isDefiniteRoomAnswer, isMediaSFUCloudUrl, takeRoomRequestKey } from './roomRequestKey';
import type { RoomRequestKey } from './roomRequestKey';

/** A refused create: the server's message and, when it sent them, its code (for example SIGN_CREDITS_REQUIRED) and whole reply. */
class RoomRequestRefused extends Error {
  code: string | undefined;
  status: number;
  raw: Record<string, unknown> | undefined;

  constructor(message: string, code: string | undefined, status: number, raw: Record<string, unknown> | undefined) {
    super(message);
    this.code = code;
    this.status = status;
    this.raw = raw;
  }
}

const browserKeyStorage = {
  getItem: async (key: string) => localStorage.getItem(key),
  setItem: async (key: string, value: string) => localStorage.setItem(key, value),
  removeItem: async (key: string) => localStorage.removeItem(key),
};

/**
 * Asynchronously creates a room on MediaSFU.
 *
 * This function sends a POST request to the MediaSFU API to create a new room. 
 * It validates the provided credentials and constructs the appropriate API endpoint, 
 * including support for the Community Edition via a custom `localLink`.
 *
 * @param {object} options - Configuration options for creating the room.
 * @param {CreateMediaSFURoomOptions} options.payload - The payload containing the room creation details.
 * @param {string} options.apiUserName - The API username, used for authentication.
 * @param {string} options.apiKey - The API key, used for authentication.
 * @param {string} [options.localLink=""] - The local link for Community Edition users. If provided, it overrides the default API URL.
 * 
 * @returns {Promise<{ 
*   data: CreateJoinRoomResponse | CreateJoinRoomError | null; 
*   success: boolean; 
* }>} A promise resolving to an object containing the API response:
* - `data`: The response object, either `CreateJoinRoomResponse` or `CreateJoinRoomError`.
* - `success`: Boolean indicating whether the operation was successful.
*
* @throws {Error} Throws an error if the request fails or if the provided credentials are invalid.
*
* @example
* const response = await createRoomOnMediaSFU({
*   payload: {
*     action: 'create',
*     duration: 60, // Duration in minutes
*     capacity: 10, // Max participants
*     userName: 'hostUser',
*     scheduledDate: Date.now() + 3600000, // One hour from now
*     secureCode: 'secure123', // Optional
*     eventType: 'conference', // Optional
*   },
*   apiUserName: 'yourAPIUSERNAME',
*   apiKey: 'yourAPIKEY',
*   localLink: 'https://your-mediasfu-server.example.com', // Optional for Community Edition
* });
*
* if (response.success) {
*   console.log('Room created successfully:', response.data);
* } else {
*   console.error('Failed to create room:', response.data?.error);
* }
*
* @example
* // With the sign-language assistant (MediaSFU Cloud, billed from sign credit). A refused create keeps the
* // server's code, for example SIGN_CREDITS_REQUIRED (HTTP 402).
* const signed = await createRoomOnMediaSFU({
*   payload: { action: 'create', duration: 60, capacity: 10, userName: 'hostUser', signAssist: { avatar: true } },
*   apiUserName: 'yourAPIUSERNAME',
*   apiKey: 'yourAPIKEY',
* });
* if (!signed.success && signed.data && 'code' in signed.data) console.error(signed.data.code);
* else if (signed.data && 'signAssist' in signed.data) console.log(signed.data.signAssist?.state);
*/

export const createRoomOnMediaSFU: CreateJoinRoomType = async ({
    payload,
    apiUserName,
    apiKey,
    localLink = '',
    roomsEndpoint = '',
    idempotencyKey,
}: {
    payload: CreateMediaSFURoomOptions | JoinMediaSFURoomOptions;
    apiUserName: string;
    apiKey: string;
    localLink?: string;
    /** Full Cloud rooms endpoint or compatible backend proxy URL. */
    roomsEndpoint?: string;
    idempotencyKey?: string;
}): Promise<{
    data: CreateJoinRoomResponse | CreateJoinRoomError | null;
    success: boolean;
    raw?: Record<string, unknown>;
}> => {
  // Create a unique key for this room creation request
  const roomIdentifier = payload.action === 'create' 
    ? `create_${(payload as CreateMediaSFURoomOptions).userName}_${(payload as CreateMediaSFURoomOptions).duration}_${(payload as CreateMediaSFURoomOptions).capacity}`
    : `join_${(payload as JoinMediaSFURoomOptions).meetingID}_${payload.userName}`;
  
  const pendingKey = `mediasfu_pending_${roomIdentifier}`;
  let requestKey: RoomRequestKey | undefined;
  const PENDING_TIMEOUT = 30 * 1000; // 30 seconds

  try {
        // Check if there's already a pending request for this room
        const pendingRequest = localStorage.getItem(pendingKey);
        if (pendingRequest) {
        const pendingData = JSON.parse(pendingRequest);
        const timeSincePending = Date.now() - pendingData.timestamp;
        
        if (timeSincePending < PENDING_TIMEOUT) {
            return {
            data: { error: "Room creation already in progress" },
            success: false,
            };
        } else {
            // Timeout exceeded, clear stale pending request
            localStorage.removeItem(pendingKey);
        }
        }

        if (
            !apiUserName ||
            !apiKey ||
            apiUserName === 'yourAPIUSERNAME' ||
            apiKey === 'yourAPIKEY' ||
            apiKey.length !== 64 ||
            apiUserName.length < 6
        ) {
            hintCredentials();
            return { data: { error: 'Invalid credentials' }, success: false };
        }

        const finalLink = resolveMediaSFURoomApi(localLink, 'createRoom', roomsEndpoint);


    // Mark request as pending
    localStorage.setItem(pendingKey, JSON.stringify({
      timestamp: Date.now(),
      payload: {
        action: payload.action,
        userName: payload.userName,
        meetingID: (payload as any).meetingID || 'create'
      }
    }));

    // Set timeout to clear pending status
    setTimeout(() => {
      try {
        localStorage.removeItem(pendingKey);
      } catch (error) {
        // Ignore localStorage errors
      }
    }, PENDING_TIMEOUT);

    // Typed fields as given, plus `extra` fields the typed ones do not set.
    const body = buildMediaSFURequestBody(payload);
    // Your own key as given; else one per new room, kept when the same request is repeated after a lost connection.
    if (!idempotencyKey && payload.action === 'create' && isMediaSFUCloudUrl(finalLink)) {
      requestKey = await takeRoomRequestKey({ url: finalLink, apiUserName, body, storage: browserKeyStorage });
    }
    const sentKey = idempotencyKey || requestKey?.key;

    const response = await fetch(finalLink,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiUserName}:${apiKey}`,
                ...(sentKey ? { 'Idempotency-Key': sentKey } : {}),
            },
            body: JSON.stringify(body),
        }
    );

        const reply = await readMediaSFUReply(response);
        if (!response.ok) {
            if (isDefiniteRoomAnswer(response.status)) await requestKey?.settle();
            // The server's own message and code (for example 402 SIGN_CREDITS_REQUIRED), not just the status.
            const refusal = readMediaSFURefusal(reply, response.status);
            throw new RoomRequestRefused(refusal.message, refusal.code, response.status, reply.raw);
        }
        if (!reply.body || typeof reply.body !== 'object') {
            throw new Error('Room service returned an invalid response.');
        }

    const data = reply.body as CreateJoinRoomResponse;
    await requestKey?.settle();
    
    // Clear pending status on success
    localStorage.removeItem(pendingKey);

    // The host's own credential, so a reload of this tab rejoins as the same host.
    if (data?.secret && data?.roomName) {
      rememberRejoinCredential({
        roomName: data.roomName,
        userName: (data as { userName?: string }).userName || (payload as { userName?: string }).userName || "",
        secret: data.secret,
        link: data.link,
        publicURL: data.publicURL,
      });
    }

    return reply.raw ? { data, success: true, raw: reply.raw } : { data, success: true };
  } catch (error) {
    // Clear pending status on error
    try {
      localStorage.removeItem(pendingKey);
    } catch (e) {
      // Ignore localStorage errors
    }
    
        const errorMessage = (error as Error).message || 'unknown error';
        const refused: CreateJoinRoomError = { error: `Unable to create room, ${errorMessage}` };
        if (error instanceof RoomRequestRefused) {
            refused.status = error.status;
            if (error.code) refused.code = error.code;
            if (error.raw) return { data: refused, success: false, raw: error.raw };
        }
        return {
            data: refused,
            success: false,
        };
    }
};

