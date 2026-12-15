import {
  handleRouteError,
  jsonResponse,
  parseJsonBody,
  resolveRoomCode,
  type RoomCodeContext,
} from '@/lib/api/http';
import { RoomActionError } from '@/lib/game/errors';
import { reclaimHost } from '@/lib/game/lobby';
import { sanitizeRoomForPlayer } from '@/lib/game/sanitize';
import { getRoomStore, getRoomTtlSeconds } from '@/lib/store';

export async function POST(request: Request, context: RoomCodeContext): Promise<Response> {
  try {
    const code = await resolveRoomCode(context);
    const body = await parseJsonBody(request);

    if (typeof body.pin !== 'string') {
      throw new RoomActionError('INVALID_INPUT', 'Host PIN must be a 4-digit code.', 400);
    }
    const pin = body.pin.trim();
    if (!/^\d{4}$/.test(pin)) {
      throw new RoomActionError('INVALID_INPUT', 'Host PIN must be a 4-digit code.', 400);
    }

    const capture: { result?: ReturnType<typeof reclaimHost> } = {};

    const nextRoom = await getRoomStore().mutate(code, getRoomTtlSeconds(), (room) => {
      const result = reclaimHost(room, pin);
      capture.result = result;
      // Always persist the updated pinAttempts / lockedUntil state before returning 401 or 429.
      return result.room;
    });

    if (!capture.result) {
      throw new Error('reclaimHost did not produce an outcome');
    }

    const result = capture.result;

    if (!result.ok) {
      if (result.locked) {
        const retryAfterSeconds = result.retryAfterSeconds ?? 60;
        return jsonResponse(
          {
            code: 'PIN_LOCKED',
            error: `Too many wrong PIN attempts. Try again in ${retryAfterSeconds}s.`,
            retryAfterSeconds,
          },
          429,
          { 'Retry-After': String(retryAfterSeconds) },
        );
      }

      return jsonResponse(
        {
          code: 'PIN_INVALID',
          error: 'Incorrect host PIN.',
        },
        401,
      );
    }

    return jsonResponse(
      {
        playerId: result.hostPlayer.id,
        playerSecret: result.hostPlayer.secret,
        hostPin: nextRoom.hostPin,
        state: sanitizeRoomForPlayer(nextRoom, result.hostPlayer.id),
      },
      200,
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
