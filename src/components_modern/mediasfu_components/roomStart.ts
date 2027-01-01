import { phoneAccess } from '../../methods/utils/phoneAccess';
import { useEffect, useMemo, useRef } from 'react';
import type { ModernMediasfuGenericOptions } from './ModernMediasfuGeneric';
import { hintOnce } from '../../methods/utils/developerHints';
import type { PreJoinError } from '../../methods/utils/developerHints';
import type { CreateMediaSFURoomOptions, JoinMediaSFURoomOptions } from '../../@types/types';
import { ROOM_PRESETS, roomServerFunctions } from './roomConfig';
import type { RoomConfig, RoomPart, RoomPreset, RoomServer } from './roomConfig';

/** Which room, for whom, and who holds the key. */
export interface RoomStartOptions {
  /** The kind of room and the buttons it shows. Default `meeting`. When someone joins, the room keeps the kind it was made as. */
  preset?: RoomPreset;
  /** The room to join, for example `p12345678`. Leave it out to create one. */
  room?: string;
  /** The person: 2 to 10 letters or digits, starting with a letter. */
  name?: string;
  /**
   * Your server, for example `/api/mediasfu`. It answers `/create-room` and `/join-room` and holds your API key:
   * https://mediasfu.com/docs/usage/secure-backend-proxy/
   */
  server?: RoomServer;
  /** Your API user name and key, in place of `server`. Only on your own computer: anyone who opens the page can read them. */
  credentials?: { apiUserName: string; apiKey: string };
  /**
   * For a room this creates: minutes it lasts, and how many people fit. Default 60 minutes, 10 people.
   * `supportSIP: true` lets people join by phone; such a room has up to 5 places.
   */
  newRoom?: { duration?: number; capacity?: number; supportSIP?: boolean };
  /** Logo, colors, hidden buttons, and what is on at the start. */
  config?: RoomConfig;
  /** The room could not be created or joined. The person sees the reason, too. */
  onError?: (error: PreJoinError) => void;
  /** This person is out of the room: they left, were removed, or it ended. Runs once. */
  onEnded?: () => void;
}

export const presetOf = (preset: RoomPreset | undefined) => {
  if (preset && !ROOM_PRESETS[preset]) {
    hintOnce(`preset:${preset}`, `There is no preset \`${preset}\`. Choose one of: ${Object.keys(ROOM_PRESETS).join(', ')}.`);
  }
  return ROOM_PRESETS[preset ?? 'meeting'] ?? ROOM_PRESETS.meeting;
};

export const startOptions = ({ preset, room, name, newRoom }: RoomStartOptions): CreateMediaSFURoomOptions | JoinMediaSFURoomOptions =>
  room
    ? { action: 'join', meetingID: room, userName: name ?? '' }
    : {
      action: 'create',
      userName: name ?? '',
      duration: newRoom?.duration ?? 60,
      capacity: newRoom?.capacity ?? 10,
      ...phoneAccess(newRoom?.capacity ?? 10, newRoom?.supportSIP),
      eventType: presetOf(preset).eventType,
    };

/** The preset's hidden buttons and yours, together. The same object while nothing changes. */
export const useMergedConfig = (preset: RoomPreset | undefined, config: RoomConfig | undefined): RoomConfig => {
  const text = JSON.stringify(config ?? {});
  return useMemo(() => {
    const own = JSON.parse(text) as RoomConfig;
    const hide = [...new Set<RoomPart>([...presetOf(preset).hide, ...(own.hide ?? [])])];
    return { ...own, hide };
  }, [preset, text]);
};

export const useServer = (server: RoomServer | undefined, credentials: RoomStartOptions['credentials']) => {
  const latest = useRef(server);
  latest.current = server;
  const url = typeof server === 'string' ? server : server?.url;
  useEffect(() => {
    if (!url && !credentials) {
      hintOnce('room-server', 'A room needs `server` (your two routes, which hold the key) or, on your own computer, `credentials`: '
        + 'https://mediasfu.com/docs/usage/secure-backend-proxy/');
    }
  }, []);
  return useMemo(() => {
    if (!url) return {};
    // Read at the time of the request, so a new sign-in token counts without a new room.
    const functions = () => roomServerFunctions(latest.current ?? url);
    return {
      createMediaSFURoom: ((options) => functions().createMediaSFURoom(options)) as ModernMediasfuGenericOptions['createMediaSFURoom'],
      joinMediaSFURoom: ((options) => functions().joinMediaSFURoom(options)) as ModernMediasfuGenericOptions['joinMediaSFURoom'],
    };
  }, [url]);
};
