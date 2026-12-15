import { handleRouteError, jsonResponse, parseJsonBody } from '@/lib/api/http';
import { RoomActionError } from '@/lib/game/errors';
import { createRoomState } from '@/lib/game/lobby';
import { sanitizeRoomForPlayer } from '@/lib/game/sanitize';
import { generateRoomCode } from '@/lib/game/validation';
import { getRoomStore, getRoomTtlSeconds } from '@/lib/store';
import type { GiftHint, RoomMode } from '@/lib/types';

const VALID_MODES: ReadonlySet<RoomMode> = new Set([
  'chain_spin',
  'mystery_box',
  'scratch_trade',
]);

const MAX_CREATE_ATTEMPTS = 10;

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await parseJsonBody(request);

    if (typeof body.hostName !== 'string') {
      throw new RoomActionError('INVALID_INPUT', 'Host display name is required.', 400);
    }
    if (typeof body.mode !== 'string' || !VALID_MODES.has(body.mode as RoomMode)) {
      throw new RoomActionError('INVALID_INPUT', 'Invalid game mode.', 400);
    }
    if (body.roomName !== undefined && body.roomName !== null && typeof body.roomName !== 'string') {
      throw new RoomActionError('INVALID_INPUT', 'Room name must be a string.', 400);
    }
    if (body.hostIsPlaying !== undefined && typeof body.hostIsPlaying !== 'boolean') {
      throw new RoomActionError('INVALID_INPUT', 'hostIsPlaying must be a boolean.', 400);
    }

    const mode = body.mode as RoomMode;
    const hostName = body.hostName;
    const roomName = typeof body.roomName === 'string' ? body.roomName : undefined;
    const hostIsPlaying = body.hostIsPlaying as boolean | undefined;
    const hostHint = body.hostHint as GiftHint | null | undefined;

    const store = getRoomStore();
    const ttlSeconds = getRoomTtlSeconds();

    for (let attempt = 0; attempt < MAX_CREATE_ATTEMPTS; attempt++) {
      const code = generateRoomCode();
      const { room, hostPlayer } = createRoomState({
        code,
        roomName,
        hostName,
        mode,
        hostIsPlaying,
        hostHint,
      });

      const created = await store.create(room.code, room, ttlSeconds);
      if (created) {
        return jsonResponse(
          {
            roomCode: room.code,
            playerId: hostPlayer.id,
            playerSecret: hostPlayer.secret,
            hostPin: room.hostPin,
            state: sanitizeRoomForPlayer(room, hostPlayer.id),
          },
          201,
        );
      }
    }

    throw new RoomActionError(
      'CONFLICT',
      'Could not allocate a unique room code. Please try again.',
      409,
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
