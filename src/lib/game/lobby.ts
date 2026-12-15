import { randomUUID } from 'node:crypto';
import { DEFAULT_FALLBACK_HINT, MAX_PARTICIPANTS, MIN_PLAYERS_BY_MODE } from '@/lib/content';
import type { GiftHint, Player, RoomMode, RoomState } from '@/lib/types';
import { RoomActionError } from './errors';
import {
  disambiguateDisplayName,
  generateHostPin,
  generateSecret,
  normalizeDisplayName,
  normalizeRoomCode,
  safeEqual,
  validateGiftHint,
} from './validation';

const MAX_PIN_FAILURES = 5;
const PIN_LOCKOUT_MS = 60_000;
const MAX_ROOM_NAME_LENGTH = 60;
const VALID_MODES: ReadonlySet<RoomMode> = new Set([
  'chain_spin',
  'mystery_box',
  'scratch_trade',
]);

function modeRequiresHints(mode: RoomMode): boolean {
  return mode !== 'chain_spin';
}

function clonePlayer(player: Player): Player {
  return {
    ...player,
    hint: player.hint ? { ...player.hint } : null,
  };
}

function normalizeRoomName(roomName?: string): string {
  if (roomName === undefined || roomName === null) {
    return 'Gift Exchange';
  }
  if (typeof roomName !== 'string') {
    throw new RoomActionError('INVALID_INPUT', 'Room name must be a string.', 400);
  }
  const normalized = roomName.trim().replace(/\s+/g, ' ');
  if (normalized.length === 0) {
    return 'Gift Exchange';
  }
  if (normalized.length > MAX_ROOM_NAME_LENGTH) {
    throw new RoomActionError(
      'INVALID_INPUT',
      `Room name must be ${MAX_ROOM_NAME_LENGTH} characters or fewer.`,
      400,
    );
  }
  return normalized;
}

function validateMode(mode: unknown): RoomMode {
  if (typeof mode !== 'string' || !VALID_MODES.has(mode as RoomMode)) {
    throw new RoomActionError('INVALID_INPUT', 'Invalid game mode.', 400);
  }
  return mode as RoomMode;
}

function resolveJoinHint(
  hint: GiftHint | null | undefined,
  required: boolean,
  missingMessage: string,
): GiftHint | null {
  if (required) {
    if (hint == null) {
      throw new RoomActionError('INVALID_INPUT', missingMessage, 400);
    }
    return validateGiftHint(hint);
  }
  return hint != null ? validateGiftHint(hint) : null;
}

export function requirePlayer(room: RoomState, actorId: string): Player {
  const player = room.players.find((p) => p.id === actorId);
  if (!player) {
    throw new RoomActionError('INVALID_SESSION', 'Player session is no longer valid.', 403);
  }
  return player;
}

export function requireHost(room: RoomState, actorId: string): Player {
  const player = requirePlayer(room, actorId);
  if (!player.isHost || player.id !== room.hostId) {
    throw new RoomActionError('FORBIDDEN', 'Only the host can perform this action.', 403);
  }
  return player;
}

export function getActivePlayers(room: RoomState): Player[] {
  return room.hostIsPlaying
    ? [...room.players]
    : room.players.filter((p) => !p.isHost && p.id !== room.hostId);
}

export function getMissingHintPlayers(room: RoomState): Player[] {
  if (!modeRequiresHints(room.mode)) {
    return [];
  }
  return getActivePlayers(room).filter((p) => p.hint === null);
}

export function createRoomState(input: {
  code: string;
  roomName?: string;
  hostName: string;
  mode: RoomMode;
  hostIsPlaying?: boolean;
  hostHint?: GiftHint | null;
  now?: number;
}): { room: RoomState; hostPlayer: Player } {
  const code = normalizeRoomCode(input.code);
  if (!code) {
    throw new RoomActionError('INVALID_INPUT', 'Room code is required.', 400);
  }

  const mode = validateMode(input.mode);
  const roomName = normalizeRoomName(input.roomName);
  const hostName = normalizeDisplayName(input.hostName);
  const hostIsPlaying = input.hostIsPlaying ?? true;
  if (typeof hostIsPlaying !== 'boolean') {
    throw new RoomActionError('INVALID_INPUT', 'hostIsPlaying must be a boolean.', 400);
  }

  const hint = hostIsPlaying
    ? resolveJoinHint(
        input.hostHint,
        modeRequiresHints(mode),
        'Gift emoji and 1-word hint are required for this mode.',
      )
    : null;

  const now = input.now ?? Date.now();
  const hostPlayer: Player = {
    id: randomUUID(),
    name: hostName,
    secret: generateSecret(),
    isHost: true,
    hint,
    joinedAt: now,
  };

  const room: RoomState = {
    code,
    roomName,
    mode,
    phase: 'lobby',
    version: 1,
    hostId: hostPlayer.id,
    hostPin: generateHostPin(),
    hostIsPlaying,
    pinAttempts: {
      consecutiveFailures: 0,
      lockedUntil: null,
    },
    players: [hostPlayer],
    chainSpin: null,
    mysteryBox: null,
    scratchTrade: null,
    createdAt: now,
    updatedAt: now,
  };

  return { room, hostPlayer: clonePlayer(hostPlayer) };
}

export function joinRoom(
  room: RoomState,
  input: { name: string; hint?: GiftHint | null; now?: number },
): { room: RoomState; player: Player } {
  if (room.phase !== 'lobby') {
    throw new RoomActionError('GAME_ALREADY_STARTED', 'This game has already started.', 409);
  }

  if (getActivePlayers(room).length >= MAX_PARTICIPANTS) {
    throw new RoomActionError(
      'ROOM_FULL',
      `Room has reached the maximum of ${MAX_PARTICIPANTS} active players.`,
      409,
    );
  }

  const name = disambiguateDisplayName(
    input.name,
    room.players.map((p) => p.name),
  );

  const hint = resolveJoinHint(
    input.hint,
    modeRequiresHints(room.mode),
    'Gift emoji and 1-word hint are required to join.',
  );

  const now = input.now ?? Date.now();
  const player: Player = {
    id: randomUUID(),
    name,
    secret: generateSecret(),
    isHost: false,
    hint,
    joinedAt: now,
  };

  const nextRoom: RoomState = {
    ...room,
    version: room.version + 1,
    players: [...room.players, player],
    updatedAt: now,
  };

  return { room: nextRoom, player: clonePlayer(player) };
}

export function reclaimHost(
  room: RoomState,
  pin: string,
  now = Date.now(),
):
  | { room: RoomState; ok: true; hostPlayer: Player }
  | { room: RoomState; ok: false; locked: boolean; retryAfterSeconds?: number } {
  const { consecutiveFailures, lockedUntil } = room.pinAttempts;
  if (lockedUntil !== null && now < lockedUntil) {
    return {
      room,
      ok: false,
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntil - now) / 1000)),
    };
  }

  const candidate = typeof pin === 'string' ? pin.trim() : '';
  if (!safeEqual(candidate, room.hostPin)) {
    // Expired lockouts reset prior failure count so the next wrong guess starts at 1.
    const baseFailures = lockedUntil !== null ? 0 : consecutiveFailures;
    const nextFailures = baseFailures + 1;

    if (nextFailures >= MAX_PIN_FAILURES) {
      const nextRoom: RoomState = {
        ...room,
        pinAttempts: {
          consecutiveFailures: 0,
          lockedUntil: now + PIN_LOCKOUT_MS,
        },
        updatedAt: now,
      };
      return {
        room: nextRoom,
        ok: false,
        locked: true,
        retryAfterSeconds: Math.ceil(PIN_LOCKOUT_MS / 1000),
      };
    }

    const nextRoom: RoomState = {
      ...room,
      pinAttempts: {
        consecutiveFailures: nextFailures,
        lockedUntil: null,
      },
      updatedAt: now,
    };
    return {
      room: nextRoom,
      ok: false,
      locked: false,
    };
  }

  const existingHost = room.players.find((p) => p.id === room.hostId);
  if (!existingHost) {
    throw new RoomActionError('ROOM_NOT_FOUND', 'Host seat not found in room.', 404);
  }

  const rotatedHost: Player = {
    ...clonePlayer(existingHost),
    secret: generateSecret(),
  };

  const nextRoom: RoomState = {
    ...room,
    version: room.version + 1,
    pinAttempts: {
      consecutiveFailures: 0,
      lockedUntil: null,
    },
    players: room.players.map((p) => (p.id === room.hostId ? rotatedHost : p)),
    updatedAt: now,
  };

  return {
    room: nextRoom,
    ok: true,
    hostPlayer: clonePlayer(rotatedHost),
  };
}

export function updateSettings(
  room: RoomState,
  actorId: string,
  patch: { mode?: RoomMode; hostIsPlaying?: boolean },
  now = Date.now(),
): RoomState {
  requireHost(room, actorId);
  if (room.phase !== 'lobby') {
    throw new RoomActionError('INVALID_PHASE', 'Settings can only be updated in the lobby.', 409);
  }

  if (!patch || typeof patch !== 'object') {
    throw new RoomActionError('INVALID_INPUT', 'Settings patch must be an object.', 400);
  }

  const nextMode = patch.mode !== undefined ? validateMode(patch.mode) : room.mode;
  let nextHostIsPlaying = room.hostIsPlaying;
  if (patch.hostIsPlaying !== undefined) {
    if (typeof patch.hostIsPlaying !== 'boolean') {
      throw new RoomActionError('INVALID_INPUT', 'hostIsPlaying must be a boolean.', 400);
    }
    nextHostIsPlaying = patch.hostIsPlaying;
  }

  if (
    nextHostIsPlaying &&
    getActivePlayers({ ...room, hostIsPlaying: true }).length > MAX_PARTICIPANTS
  ) {
    throw new RoomActionError(
      'ROOM_FULL',
      `Room already has ${MAX_PARTICIPANTS} active players.`,
      409,
    );
  }

  return {
    ...room,
    mode: nextMode,
    hostIsPlaying: nextHostIsPlaying,
    version: room.version + 1,
    updatedAt: now,
  };
}

export function updateHint(
  room: RoomState,
  actorId: string,
  hint: GiftHint,
  now = Date.now(),
): RoomState {
  const actor = requirePlayer(room, actorId);
  if (room.phase !== 'lobby') {
    throw new RoomActionError('INVALID_PHASE', 'Gift hints can only be updated in the lobby.', 409);
  }

  const validHint = validateGiftHint(hint);
  return {
    ...room,
    version: room.version + 1,
    players: room.players.map((p) => (p.id === actor.id ? { ...p, hint: validHint } : p)),
    updatedAt: now,
  };
}

export function kickPlayer(
  room: RoomState,
  actorId: string,
  targetPlayerId: string,
  now = Date.now(),
): RoomState {
  requireHost(room, actorId);
  if (room.phase !== 'lobby') {
    throw new RoomActionError('INVALID_PHASE', 'Players can only be removed in the lobby.', 409);
  }

  if (typeof targetPlayerId !== 'string' || targetPlayerId.length === 0) {
    throw new RoomActionError('INVALID_INPUT', 'Target player ID is required.', 400);
  }
  if (targetPlayerId === room.hostId) {
    throw new RoomActionError('INVALID_MOVE', 'The host cannot be removed from the room.', 400);
  }
  if (!room.players.some((p) => p.id === targetPlayerId)) {
    throw new RoomActionError('INVALID_INPUT', 'Player not found in this room.', 400);
  }

  return {
    ...room,
    version: room.version + 1,
    players: room.players.filter((p) => p.id !== targetPlayerId),
    updatedAt: now,
  };
}

export function prepareStartGame(
  room: RoomState,
  actorId: string,
  options?: { autoFillMissingHints?: boolean },
): RoomState {
  requireHost(room, actorId);
  if (room.phase !== 'lobby') {
    throw new RoomActionError('INVALID_PHASE', 'Game can only be started from the lobby.', 409);
  }

  const activePlayers = getActivePlayers(room);
  const minPlayers = MIN_PLAYERS_BY_MODE[room.mode];
  if (activePlayers.length < minPlayers) {
    throw new RoomActionError(
      'MIN_PLAYERS_NOT_MET',
      `Need at least ${minPlayers} active players to start this mode.`,
      400,
      { minPlayers, activeCount: activePlayers.length },
    );
  }

  if (modeRequiresHints(room.mode)) {
    const missingPlayers = getMissingHintPlayers(room);
    if (missingPlayers.length > 0) {
      if (!options?.autoFillMissingHints) {
        const missingNames = missingPlayers.map((p) => p.name);
        throw new RoomActionError(
          'MISSING_HINTS',
          `Waiting on gift hints from: ${missingNames.join(', ')}.`,
          400,
          { missingNames },
        );
      }

      const missingIds = new Set(missingPlayers.map((p) => p.id));
      return {
        ...room,
        players: room.players.map((p) =>
          missingIds.has(p.id)
            ? { ...p, hint: { ...DEFAULT_FALLBACK_HINT } }
            : clonePlayer(p),
        ),
      };
    }
  }

  return {
    ...room,
    players: room.players.map(clonePlayer),
  };
}

export function playAgain(room: RoomState, actorId: string, now = Date.now()): RoomState {
  requireHost(room, actorId);
  if (room.phase !== 'finished') {
    throw new RoomActionError(
      'INVALID_PHASE',
      'Play Again is only available after the round finishes.',
      409,
    );
  }

  return {
    ...room,
    phase: 'lobby',
    version: room.version + 1,
    chainSpin: null,
    mysteryBox: null,
    scratchTrade: null,
    players: room.players.map(clonePlayer),
    updatedAt: now,
  };
}
