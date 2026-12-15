import {
  handleRouteError,
  jsonResponse,
  parseJsonBody,
  resolveRoomCode,
  type RoomCodeContext,
} from '@/lib/api/http';
import { RoomActionError } from '@/lib/game/errors';
import { joinRoom } from '@/lib/game/lobby';
import { sanitizeRoomForPlayer } from '@/lib/game/sanitize';
import { normalizeDisplayName, validateGiftHint } from '@/lib/game/validation';
import { getRoomStore, getRoomTtlSeconds } from '@/lib/store';
import type { GiftHint, Player } from '@/lib/types';

export async function POST(request: Request, context: RoomCodeContext): Promise<Response> {
  try {
    const code = await resolveRoomCode(context);
    const body = await parseJsonBody(request);

    if (typeof body.name !== 'string') {
      throw new RoomActionError('INVALID_INPUT', 'Display name is required.', 400);
    }
    const name = normalizeDisplayName(body.name);
    const hint =
      body.hint !== undefined && body.hint !== null
        ? validateGiftHint(body.hint)
        : (body.hint as null | undefined);

    const capture: { player?: Player } = {};

    const nextRoom = await getRoomStore().mutate(code, getRoomTtlSeconds(), (room) => {
      const result = joinRoom(room, {
        name,
        hint: hint as GiftHint | null | undefined,
      });
      capture.player = result.player;
      return result.room;
    });

    if (!capture.player) {
      throw new Error('joinRoom did not produce a player');
    }

    const player = capture.player;
    return jsonResponse(
      {
        playerId: player.id,
        playerSecret: player.secret,
        state: sanitizeRoomForPlayer(nextRoom, player.id),
      },
      200,
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
