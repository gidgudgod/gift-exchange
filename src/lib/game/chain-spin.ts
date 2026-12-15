import { randomInt } from 'node:crypto';
import { MIN_PLAYERS_BY_MODE } from '@/lib/content';
import type {
  ChainLink,
  ChainSpinAction,
  ChainSpinState,
  HandoffSummary,
  RoomState,
} from '@/lib/types';
import { RoomActionError } from './errors';
import { getActivePlayers, requireHost, requirePlayer } from './lobby';

function defaultRng(max: number): number {
  return randomInt(0, max);
}

function pickIndex(length: number, rng: (max: number) => number): number {
  if (length <= 0) {
    throw new RoomActionError('INVALID_MOVE', 'No selectable players remain.', 400);
  }
  const index = rng(length);
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new RoomActionError('INVALID_INPUT', 'RNG returned an out-of-range index.', 400);
  }
  return index;
}

function performSpin(
  room: RoomState,
  state: ChainSpinState,
  rng: (max: number) => number,
  now: number,
): RoomState {
  if (state.unvisitedIds.length === 0) {
    throw new RoomActionError(
      'INVALID_MOVE',
      'All players have already been visited. Close the loop to finish.',
      400,
    );
  }

  const pickIdx = pickIndex(state.unvisitedIds.length, rng);
  const selectedId = state.unvisitedIds[pickIdx];
  const nextUnvisitedIds = state.unvisitedIds.filter((_, idx) => idx !== pickIdx);
  const nextChain: ChainLink[] = [
    ...state.chain.map((link) => ({ ...link })),
    { giverId: selectedId, receiverId: state.currentSpinnerId },
  ];

  return {
    ...room,
    version: room.version + 1,
    updatedAt: now,
    chainSpin: {
      ...state,
      currentSpinnerId: selectedId,
      unvisitedIds: nextUnvisitedIds,
      chain: nextChain,
      lastSpin: {
        spinnerId: state.currentSpinnerId,
        selectedId,
        spinId: (state.lastSpin?.spinId ?? 0) + 1,
      },
      loopClosed: false,
    },
  };
}

function performCloseLoop(room: RoomState, state: ChainSpinState, now: number): RoomState {
  if (state.unvisitedIds.length > 0) {
    throw new RoomActionError(
      'INVALID_MOVE',
      'Cannot close the loop before everyone has been visited.',
      400,
    );
  }
  if (state.startPlayerId === state.currentSpinnerId) {
    throw new RoomActionError('INVALID_MOVE', 'Cannot close a single-player loop.', 400);
  }

  const nextChain: ChainLink[] = [
    ...state.chain.map((link) => ({ ...link })),
    { giverId: state.startPlayerId, receiverId: state.currentSpinnerId },
  ];

  return {
    ...room,
    phase: 'finished',
    version: room.version + 1,
    updatedAt: now,
    chainSpin: {
      ...state,
      unvisitedIds: [],
      chain: nextChain,
      lastSpin: state.lastSpin ? { ...state.lastSpin } : null,
      loopClosed: true,
    },
  };
}

/**
 * Initializes Chain Spin state by selecting a random starting spinner and placing
 * all remaining active players in the unvisited pool.
 */
export function startChainSpin(
  room: RoomState,
  rng: (max: number) => number = defaultRng,
): ChainSpinState {
  const activePlayers = getActivePlayers(room);
  const minPlayers = MIN_PLAYERS_BY_MODE.chain_spin;
  if (activePlayers.length < minPlayers) {
    throw new RoomActionError(
      'MIN_PLAYERS_NOT_MET',
      `Need at least ${minPlayers} active players to start Chain Spin.`,
      400,
      { minPlayers, activeCount: activePlayers.length },
    );
  }

  const startIndex = pickIndex(activePlayers.length, rng);
  const startPlayerId = activePlayers[startIndex].id;
  const unvisitedIds = activePlayers
    .filter((player) => player.id !== startPlayerId)
    .map((player) => player.id);

  return {
    startPlayerId,
    currentSpinnerId: startPlayerId,
    unvisitedIds,
    chain: [],
    lastSpin: null,
    loopClosed: false,
  };
}

/**
 * Applies a pure, immutable Chain Spin turn or host-rescue action to a playing room.
 */
export function applyChainSpinAction(
  room: RoomState,
  actorId: string,
  action: ChainSpinAction,
  rng: (max: number) => number = defaultRng,
  now = Date.now(),
): RoomState {
  requirePlayer(room, actorId);

  if (
    room.phase !== 'playing' ||
    room.mode !== 'chain_spin' ||
    !room.chainSpin ||
    room.chainSpin.loopClosed
  ) {
    throw new RoomActionError(
      'INVALID_PHASE',
      'Chain Spin actions are only allowed while a Chain Spin round is in progress.',
      409,
    );
  }

  if (!action || typeof action !== 'object') {
    throw new RoomActionError('INVALID_INPUT', 'Action must be an object.', 400);
  }

  const state = room.chainSpin;

  switch (action.type) {
    case 'host_spin_for_current': {
      requireHost(room, actorId);
      return state.unvisitedIds.length > 0
        ? performSpin(room, state, rng, now)
        : performCloseLoop(room, state, now);
    }
    case 'spin': {
      if (actorId !== state.currentSpinnerId) {
        throw new RoomActionError('FORBIDDEN', 'Only the current spinner can spin.', 403);
      }
      return performSpin(room, state, rng, now);
    }
    case 'close_loop': {
      if (actorId !== state.currentSpinnerId) {
        throw new RoomActionError('FORBIDDEN', 'Only the final spinner can close the loop.', 403);
      }
      return performCloseLoop(room, state, now);
    }
    default:
      throw new RoomActionError('INVALID_INPUT', 'Unsupported Chain Spin action.', 400);
  }
}

/**
 * Builds the personalized two-way gift handoff summary for an active player after loop closure.
 */
export function getChainSpinHandoff(room: RoomState, playerId: string): HandoffSummary | null {
  if (
    room.phase !== 'finished' ||
    room.mode !== 'chain_spin' ||
    !room.chainSpin ||
    !room.chainSpin.loopClosed
  ) {
    return null;
  }

  const activePlayers = getActivePlayers(room);
  if (!activePlayers.some((player) => player.id === playerId)) {
    return null;
  }

  const receiveLink = room.chainSpin.chain.find((link) => link.receiverId === playerId);
  const giveLink = room.chainSpin.chain.find((link) => link.giverId === playerId);

  const giver = receiveLink
    ? room.players.find((player) => player.id === receiveLink.giverId)
    : undefined;
  const receiver = giveLink
    ? room.players.find((player) => player.id === giveLink.receiverId)
    : undefined;

  return {
    receiveFrom: giver
      ? {
          playerId: giver.id,
          name: giver.name,
          hint: null,
        }
      : null,
    giveTo: receiver
      ? {
          playerId: receiver.id,
          name: receiver.name,
        }
      : null,
  };
}
