import {
  findPlayerBySecret,
  getPlayerSecret,
  handleRouteError,
  isPlainObject,
  jsonResponse,
  parseJsonBody,
  resolveRoomCode,
  type RoomCodeContext,
} from '@/lib/api/http';
import { dispatchRoomAction } from '@/lib/game/dispatch';
import { RoomActionError } from '@/lib/game/errors';
import { sanitizeRoomForPlayer } from '@/lib/game/sanitize';
import { getRoomStore, getRoomTtlSeconds } from '@/lib/store';
import type { RoomAction } from '@/lib/types';

export async function POST(request: Request, context: RoomCodeContext): Promise<Response> {
  try {
    const code = await resolveRoomCode(context);
    const secret = getPlayerSecret(request);
    if (!secret) {
      throw new RoomActionError('INVALID_SESSION', 'Player session is required.', 403);
    }

    const body = await parseJsonBody(request);
    if (
      !isPlainObject(body.action) ||
      typeof body.action.type !== 'string' ||
      body.action.type.length === 0
    ) {
      throw new RoomActionError(
        'INVALID_INPUT',
        'Request body must include an action object with a string type.',
        400,
      );
    }

    const action = body.action as unknown as RoomAction;
    const capture: { actorId?: string; notice?: string } = {};

    const nextRoom = await getRoomStore().mutate(code, getRoomTtlSeconds(), (room) => {
      const actor = findPlayerBySecret(room, secret);
      if (!actor) {
        throw new RoomActionError('INVALID_SESSION', 'Player session is no longer valid.', 403);
      }

      capture.actorId = actor.id;
      const result = dispatchRoomAction(room, actor.id, action);
      capture.notice = result.notice;
      return result.room;
    });

    if (!capture.actorId) {
      throw new Error('dispatchRoomAction did not resolve an actor');
    }

    const state = sanitizeRoomForPlayer(nextRoom, capture.actorId);
    return jsonResponse(capture.notice !== undefined ? { state, notice: capture.notice } : { state }, 200);
  } catch (error) {
    return handleRouteError(error);
  }
}
