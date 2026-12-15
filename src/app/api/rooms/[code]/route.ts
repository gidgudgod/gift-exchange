import {
  findPlayerBySecret,
  getPlayerSecret,
  handleRouteError,
  jsonResponse,
  notModifiedResponse,
  resolveRoomCode,
  type RoomCodeContext,
} from '@/lib/api/http';
import { RoomActionError } from '@/lib/game/errors';
import { getPublicRoomPreview, sanitizeRoomForPlayer } from '@/lib/game/sanitize';
import { getRoomStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: RoomCodeContext): Promise<Response> {
  try {
    const code = await resolveRoomCode(context);
    const room = await getRoomStore().get(code);
    if (!room) {
      throw new RoomActionError('ROOM_NOT_FOUND', 'Room not found or expired.', 404);
    }

    // Verify any presented x-player-secret before checking ?v= so kicked/rotated sessions get 403, not 304.
    const secret = getPlayerSecret(request);
    const matchedPlayer = secret !== null ? findPlayerBySecret(room, secret) : null;
    if (secret !== null && !matchedPlayer) {
      throw new RoomActionError('INVALID_SESSION', 'Player session is no longer valid.', 403);
    }

    const rawVersion = new URL(request.url).searchParams.get('v');
    if (rawVersion !== null && /^\d+$/.test(rawVersion)) {
      const clientVersion = Number(rawVersion);
      if (Number.isSafeInteger(clientVersion) && clientVersion === room.version) {
        return notModifiedResponse();
      }
    }

    if (matchedPlayer) {
      return jsonResponse(
        {
          joined: true,
          state: sanitizeRoomForPlayer(room, matchedPlayer.id),
        },
        200,
      );
    }

    return jsonResponse(
      {
        joined: false,
        preview: getPublicRoomPreview(room),
      },
      200,
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
