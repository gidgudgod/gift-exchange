import { RoomActionError } from '@/lib/game/errors';
import { isValidRoomCode, normalizeRoomCode, safeEqual } from '@/lib/game/validation';
import { RoomStoreError } from '@/lib/store';
import type { Player, RoomState } from '@/lib/types';

export type RoomCodeContext = {
  params: Promise<{ code: string }>;
};

const NO_STORE_VALUE = 'no-store';

/**
 * Returns a Web Standard JSON Response with `Cache-Control: no-store`.
 */
export function jsonResponse(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', NO_STORE_VALUE);
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * Returns a Web Standard `304 Not Modified` Response with `Cache-Control: no-store`.
 */
export function notModifiedResponse(): Response {
  return new Response(null, {
    status: 304,
    headers: { 'Cache-Control': NO_STORE_VALUE },
  });
}

/**
 * Checks whether a value is a non-null, non-array plain object.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Strictly parses a Request body as a JSON object, throwing 400 INVALID_INPUT otherwise.
 */
export async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    throw new RoomActionError('INVALID_INPUT', 'Request body must be valid JSON.', 400);
  }

  if (!isPlainObject(parsed)) {
    throw new RoomActionError('INVALID_INPUT', 'Request body must be a JSON object.', 400);
  }

  return parsed;
}

/**
 * Extracts the trimmed `x-player-secret` header, returning `null` only when the header is absent.
 */
export function getPlayerSecret(request: Request): string | null {
  const raw = request.headers.get('x-player-secret');
  return raw === null ? null : raw.trim();
}

/**
 * Normalizes and validates the Next.js 15 async `[code]` route param.
 * Malformed codes throw 404 ROOM_NOT_FOUND consistently with missing or expired rooms.
 */
export async function resolveRoomCode(context: RoomCodeContext): Promise<string> {
  const { code: rawCode } = await context.params;
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code)) {
    throw new RoomActionError('ROOM_NOT_FOUND', 'Room not found or expired.', 404);
  }
  return code;
}

/**
 * Finds a player in the room matching the given session secret using constant-time comparison.
 */
export function findPlayerBySecret(room: RoomState, secret: string): Player | null {
  return room.players.find((player) => safeEqual(secret, player.secret)) ?? null;
}

/**
 * Maps domain and store errors into Web Standard JSON error Responses with `Cache-Control: no-store`.
 */
export function handleRouteError(error: unknown): Response {
  if (error instanceof RoomActionError) {
    return jsonResponse(
      {
        code: error.code,
        error: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
      error.status,
    );
  }

  if (error instanceof RoomStoreError) {
    if (error.code === 'ROOM_NOT_FOUND') {
      return jsonResponse(
        { code: 'ROOM_NOT_FOUND', error: 'Room not found or expired.' },
        404,
      );
    }
    if (error.code === 'LOCK_TIMEOUT') {
      return jsonResponse(
        { code: 'LOCK_TIMEOUT', error: 'Room is busy, please try again.' },
        503,
      );
    }
  }

  console.error('[api] Unexpected route error:', error);
  return jsonResponse(
    { code: 'INTERNAL_ERROR', error: 'An unexpected error occurred.' },
    500,
  );
}
