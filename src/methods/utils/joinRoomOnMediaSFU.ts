
import { hintCredentials } from "./developerHints";
import {
  CreateMediaSFURoomOptions,
  JoinMediaSFURoomOptions,
  SignAssistCreateResult
} from '../../@types/types';
import { resolveMediaSFURoomApi } from './resolveMediaSFURoomApi';
import { buildMediaSFURequestBody, readMediaSFURefusal, readMediaSFUReply } from './mediaSFURequest';
import { readRejoinCredential, rememberRejoinCredential } from './rejoinCredentialStore';
import { waitForRoomAdmission, WAITING_ROOM_DECLINED_MESSAGE } from './waitForRoomAdmission';

export type CreateJoinRoomType = (options: {
  payload: CreateMediaSFURoomOptions | JoinMediaSFURoomOptions;
  apiUserName: string;
  apiKey: string;
  localLink?: string;
  /** Full Cloud rooms endpoint or compatible backend proxy URL. */
  roomsEndpoint?: string;
  /**
   * Makes a retry of your own safe: the same key returns the same room for 24 hours. 8 to 128 characters, no spaces.
   * Without one, the SDK sends a new key with every create, and the same key again when the answer was lost.
   */
  idempotencyKey?: string;
}) => Promise<{
  data: CreateJoinRoomResponse | CreateJoinRoomError | null;
  success: boolean;
  /** The server's whole JSON reply, as received, on success and on refusal. */
  raw?: Record<string, unknown>;
}>;

export type CreateRoomOnMediaSFUType = (options: {
  payload: CreateMediaSFURoomOptions;
  apiUserName: string;
  apiKey: string;
  localLink?: string;
  /** Full Cloud rooms endpoint or compatible backend proxy URL. */
  roomsEndpoint?: string;
  /**
   * Makes a retry of your own safe: the same key returns the same room for 24 hours. 8 to 128 characters, no spaces.
   * Without one, the SDK sends a new key with every create, and the same key again when the answer was lost.
   */
  idempotencyKey?: string;
}) => Promise<{
  data: CreateJoinRoomResponse | CreateJoinRoomError | null;
  success: boolean;
  /** The server's whole JSON reply, as received, on success and on refusal. */
  raw?: Record<string, unknown>;
}>;


export interface CreateJoinRoomResponse {
  message: string;
  roomName: string;
  secureCode?: string;
  publicURL: string;
  link: string;
  secret: string;
  success: boolean;
  /** The sign-language assistant's state, when the create asked for `signAssist`. */
  signAssist?: SignAssistCreateResult;
}

export interface CreateJoinRoomError {
  error: string;
  success?: boolean;
  /** The server's refusal code, when it sent one (for example `SIGN_CREDITS_REQUIRED`). */
  code?: string;
  /** The HTTP status of a refused request. */
  status?: number;
}

export type JoinRoomOnMediaSFUType = (options: {
  payload: JoinMediaSFURoomOptions;
  apiUserName: string;
  apiKey: string;
  localLink?: string;
  /** Full Cloud rooms endpoint or compatible backend proxy URL. */
  roomsEndpoint?: string;
}) => Promise<{
  data: CreateJoinRoomResponse | CreateJoinRoomError | null;
  success: boolean;
  /** The server's whole JSON reply, as received, on success and on refusal. */
  raw?: Record<string, unknown>;
}>;

/**
 * Asynchronously joins a room on MediaSFU.
 *
 * This function sends a POST request to the MediaSFU API to join an existing room. 
 * It validates the provided credentials and constructs the appropriate API endpoint, 
 * including support for the Community Edition via a custom `localLink`.
 *
 * @param {object} options - Configuration options for joining the room.
 * @param {JoinMediaSFURoomOptions | CreateMediaSFURoomOptions} options.payload - The payload containing the room details and action (`join` or `create`).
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
* ```ts
* const response = await joinRoomOnMediaSFU({
*   payload: {
*     action: 'join',
*     meetingID: '123456',
*     userName: 'user123',
*   },
*   apiUserName: 'yourAPIUSERNAME',
*   apiKey: 'yourAPIKEY',
*   localLink: 'https://your-mediasfu-server.example.com', // Optional for Community Edition
* });
*
* if (response.success) {
*   console.log('Joined room:', response.data);
* } else {
*   console.error('Failed to join room:', response.data?.error);
* }
* ```
*/


/** A refused join: the server's message and, when it sent them, its code and whole reply. */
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

export const joinRoomOnMediaSFU: CreateJoinRoomType = async ({
  payload,
  apiUserName,
  apiKey,
  localLink = "",
  roomsEndpoint = "",
}: {
  payload: JoinMediaSFURoomOptions | CreateMediaSFURoomOptions;
  apiUserName: string;
  apiKey: string;
  localLink?: string;
  roomsEndpoint?: string;
}): Promise<{
  data: CreateJoinRoomResponse | CreateJoinRoomError | null;
  success: boolean;
  /** The server's whole JSON reply, as received, on success and on refusal. */
  raw?: Record<string, unknown>;
}> => {
  try {
    if (
      !apiUserName ||
      !apiKey ||
      apiUserName === "yourAPIUSERNAME" ||
      apiKey === "yourAPIKEY" ||
      apiKey.length !== 64 ||
      apiUserName.length < 6
    ) {
      hintCredentials();
      return { data: { error: "Invalid credentials" }, success: false };
    }

    const finalLink = resolveMediaSFURoomApi(localLink, 'joinRoom', roomsEndpoint);

    // Rejoin after a reload: prove this tab is the same participant with the credential it last received.
    const joinPayload = payload as JoinMediaSFURoomOptions & { rejoinSecret?: string };
    const isJoin = (payload as { action?: string })?.action === "join";
    const stored = isJoin ? readRejoinCredential(joinPayload.meetingID, joinPayload.userName) : null;
    // Typed fields as given, plus `extra` fields the typed ones do not set.
    const sent = buildMediaSFURequestBody(payload);
    const body = stored && !joinPayload.rejoinSecret ? { ...sent, rejoinSecret: stored.secret } : sent;

    const response = await fetch(finalLink,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiUserName}:${apiKey}`,
        },
        body: JSON.stringify(body),
      }
    );

    const reply = await readMediaSFUReply(response);
    if (!response.ok) {
      // The server still refuses the name (an older server, or the proof was not accepted): the stored credential
      // stays valid for the same participant, so reuse it. A revoked one (kick, ban) is refused when connecting.
      if (stored) {
        const refusal = reply.body as { error?: string } | undefined;
        if (/already taken/i.test(String(refusal?.error || ""))) {
          return {
            data: {
              message: "Room joined successfully",
              roomName: stored.roomName,
              publicURL: stored.publicURL || stored.link || "",
              link: stored.link || "",
              secret: stored.secret,
              success: true,
            },
            success: true,
            ...(reply.raw ? { raw: reply.raw } : {}),
          };
        }
      }
      // The server's own message and code, not just the status.
      const refusal = readMediaSFURefusal(reply, response.status);
      throw new RoomRequestRefused(refusal.message, refusal.code, response.status, reply.raw);
    }
    if (!reply.body || typeof reply.body !== "object") {
      throw new Error("Room service returned an invalid response.");
    }

    let data = reply.body as Record<string, any>;
    // wait-room-api-v1: the room has a waiting room; wait here until the host decides, then continue the normal join.
    if (isJoin && data?.waiting === true && data?.secret) {
      const admission = await waitForRoomAdmission({
        roomName: data.roomName || joinPayload.meetingID,
        userName: data.userName || joinPayload.userName,
        secret: data.secret,
        apiUserName,
        apiKey,
        endpoint: finalLink,
      });
      if (admission.status !== "admitted" || !admission.data) {
        return {
          data: { error: admission.error || WAITING_ROOM_DECLINED_MESSAGE },
          success: false,
          ...(reply.raw ? { raw: reply.raw } : {}),
        };
      }
      data = { ...data, ...admission.data, waiting: false, message: "Room joined successfully", success: true };
    }
    if (data?.secret && (isJoin || data?.roomName)) {
      rememberRejoinCredential({
        roomName: data.roomName || joinPayload.meetingID,
        userName: data.userName || (payload as { userName?: string }).userName || "",
        secret: data.secret,
        link: data.link,
        publicURL: data.publicURL,
      });
    }
    return reply.raw
      ? { data: data as CreateJoinRoomResponse, success: true, raw: reply.raw }
      : { data: data as CreateJoinRoomResponse, success: true };
  } catch (error) {
    const errorMessage = (
      error as { reason?: string; message?: string }
    ).reason || (
      error as { reason?: string; message?: string }
    ).message || 'unknown error';
    const refused: CreateJoinRoomError = { error: `Unable to join room, ${errorMessage}` };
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
}
