import type { RoomErrorCode } from '@/lib/types';

const DEFAULT_STATUS_BY_CODE: Record<RoomErrorCode, number> = {
  INVALID_INPUT: 400,
  ROOM_NOT_FOUND: 404,
  ROOM_FULL: 409,
  GAME_ALREADY_STARTED: 409,
  UNAUTHORIZED: 401,
  INVALID_SESSION: 403,
  FORBIDDEN: 403,
  INVALID_PHASE: 409,
  MIN_PLAYERS_NOT_MET: 400,
  MISSING_HINTS: 400,
  INVALID_MOVE: 400,
  CONFLICT: 409,
  PIN_INVALID: 401,
  PIN_LOCKED: 429,
  LOCK_TIMEOUT: 503,
};

/**
 * Domain error thrown by pure validation, lobby, and game-mode operations.
 */
export class RoomActionError extends Error {
  readonly code: RoomErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: RoomErrorCode,
    message: string,
    status = DEFAULT_STATUS_BY_CODE[code],
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'RoomActionError';
    this.code = code;
    this.status = status;
    if (details !== undefined) {
      this.details = details;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
