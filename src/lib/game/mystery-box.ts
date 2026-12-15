import { randomInt } from 'node:crypto';
import { MIN_PLAYERS_BY_MODE } from '@/lib/content';
import type {
  HandoffSummary,
  MysteryBox,
  MysteryBoxAction,
  MysteryBoxEvent,
  MysteryBoxState,
  RoomState,
} from '@/lib/types';
import { RoomActionError } from './errors';
import { getActivePlayers, requireHost, requirePlayer } from './lobby';

function defaultRng(max: number): number {
  return randomInt(0, max);
}

function pickIndex(length: number, rng: (max: number) => number): number {
  if (length <= 0) {
    throw new RoomActionError('INVALID_MOVE', 'No selectable options remain.', 400);
  }
  const index = rng(length);
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new RoomActionError('INVALID_INPUT', 'RNG returned an out-of-range index.', 400);
  }
  return index;
}

function shuffleArray<T>(items: readonly T[], rng: (max: number) => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = pickIndex(i + 1, rng);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function performPickBox(
  room: RoomState,
  state: MysteryBoxState,
  playerId: string,
  boxId: string,
  now: number,
): RoomState {
  const targetBox = state.boxes.find((box) => box.boxId === boxId);
  if (!targetBox) {
    throw new RoomActionError('INVALID_MOVE', 'Mystery box not found.', 400);
  }
  if (targetBox.claimedById !== null) {
    throw new RoomActionError('INVALID_MOVE', 'That mystery box has already been opened.', 400);
  }

  const isFinalPick = state.currentTurnIndex === state.turnOrder.length - 1;
  if (!isFinalPick && targetBox.ownerId === playerId) {
    throw new RoomActionError(
      'INVALID_MOVE',
      'You cannot pick your own gift before the final turn.',
      400,
    );
  }

  const openedOrder = state.currentTurnIndex + 1;
  const nextBoxes = state.boxes.map((box) =>
    box.boxId === boxId ? { ...box, claimedById: playerId, openedOrder } : { ...box },
  );

  const lastEvent: MysteryBoxEvent = {
    type: 'unwrapped',
    actorId: playerId,
    boxId: targetBox.boxId,
    emoji: targetBox.emoji,
    hint: targetBox.hint,
    ownerId: targetBox.ownerId,
  };

  return {
    ...room,
    version: room.version + 1,
    updatedAt: now,
    mysteryBox: {
      boxes: nextBoxes,
      turnOrder: [...state.turnOrder],
      currentTurnIndex: isFinalPick ? state.currentTurnIndex : state.currentTurnIndex + 1,
      stage: isFinalPick ? 'golden_swap' : 'picking',
      lastEvent,
    },
  };
}

function performGoldenSwap(
  room: RoomState,
  state: MysteryBoxState,
  decision: { decision: 'keep' } | { decision: 'swap'; targetPlayerId: string },
  now: number,
): RoomState {
  const lastPlayerId = state.turnOrder[state.turnOrder.length - 1];
  const lastBox = state.boxes.find((box) => box.claimedById === lastPlayerId);
  if (!lastBox) {
    throw new RoomActionError('INVALID_PHASE', 'Final player box claim was not found.', 409);
  }

  let nextBoxes: MysteryBox[];
  let lastEvent: MysteryBoxEvent;

  if (decision.decision === 'keep') {
    if (lastBox.ownerId === lastPlayerId) {
      throw new RoomActionError(
        'INVALID_MOVE',
        'You opened your own gift and must swap with another player.',
        400,
      );
    }

    nextBoxes = state.boxes.map((box) => ({ ...box }));
    lastEvent = {
      type: 'kept',
      actorId: lastPlayerId,
      boxId: lastBox.boxId,
      emoji: lastBox.emoji,
      hint: lastBox.hint,
      ownerId: lastBox.ownerId,
    };
  } else {
    const validTargets = getValidGoldenSwapTargets(state);
    if (!validTargets.includes(decision.targetPlayerId)) {
      throw new RoomActionError(
        'INVALID_MOVE',
        'Selected player is not a valid Golden Swap target.',
        400,
      );
    }

    const targetBox = state.boxes.find((box) => box.claimedById === decision.targetPlayerId);
    if (!targetBox) {
      throw new RoomActionError('INVALID_MOVE', 'Target player box was not found.', 400);
    }

    nextBoxes = state.boxes.map((box) => {
      if (box.boxId === lastBox.boxId) {
        return { ...box, claimedById: decision.targetPlayerId };
      }
      if (box.boxId === targetBox.boxId) {
        return { ...box, claimedById: lastPlayerId };
      }
      return { ...box };
    });

    lastEvent = {
      type: 'swapped',
      actorId: lastPlayerId,
      boxId: targetBox.boxId,
      emoji: targetBox.emoji,
      hint: targetBox.hint,
      ownerId: targetBox.ownerId,
      targetPlayerId: decision.targetPlayerId,
    };
  }

  return {
    ...room,
    phase: 'finished',
    version: room.version + 1,
    updatedAt: now,
    mysteryBox: {
      boxes: nextBoxes,
      turnOrder: [...state.turnOrder],
      currentTurnIndex: state.currentTurnIndex,
      stage: 'finished',
      lastEvent,
    },
  };
}

/**
 * Initializes Mystery Box Pick state with shuffled boxes (assigning boxIds after
 * shuffling so IDs never leak join order) and a shuffled player turn order.
 */
export function startMysteryBox(
  room: RoomState,
  rng: (max: number) => number = defaultRng,
): MysteryBoxState {
  const activePlayers = getActivePlayers(room);
  const minPlayers = MIN_PLAYERS_BY_MODE.mystery_box;
  if (activePlayers.length < minPlayers) {
    throw new RoomActionError(
      'MIN_PLAYERS_NOT_MET',
      `Need at least ${minPlayers} active players to start Mystery Box Pick.`,
      400,
      { minPlayers, activeCount: activePlayers.length },
    );
  }

  const missingHintPlayers = activePlayers.filter((player) => player.hint === null);
  if (missingHintPlayers.length > 0) {
    const missingNames = missingHintPlayers.map((player) => player.name);
    throw new RoomActionError(
      'MISSING_HINTS',
      `Waiting on gift hints from: ${missingNames.join(', ')}.`,
      400,
      { missingNames },
    );
  }

  const shuffledOwners = shuffleArray(activePlayers, rng);
  const boxes: MysteryBox[] = shuffledOwners.map((player, index) => ({
    boxId: `box-${index + 1}`,
    emoji: player.hint!.emoji,
    hint: player.hint!.word,
    ownerId: player.id,
    claimedById: null,
    openedOrder: null,
  }));

  const turnOrder = shuffleArray(
    activePlayers.map((player) => player.id),
    rng,
  );

  return {
    boxes,
    turnOrder,
    currentTurnIndex: 0,
    stage: 'picking',
    lastEvent: null,
  };
}

/**
 * Returns player IDs with whom the final player can swap without creating any self-gift.
 */
export function getValidGoldenSwapTargets(state: MysteryBoxState): string[] {
  const lastPlayerId = state.turnOrder[state.turnOrder.length - 1];
  const lastBox = state.boxes.find((box) => box.claimedById === lastPlayerId);
  if (!lastBox) {
    return [];
  }

  return state.boxes
    .filter(
      (box) =>
        box.claimedById &&
        box.claimedById !== lastPlayerId &&
        box.ownerId !== lastPlayerId &&
        lastBox.ownerId !== box.claimedById,
    )
    .map((box) => box.claimedById as string);
}

/**
 * Applies a pure, immutable Mystery Box Pick action (box pick, Golden Swap, or host rescue).
 */
export function applyMysteryBoxAction(
  room: RoomState,
  actorId: string,
  action: MysteryBoxAction,
  rng: (max: number) => number = defaultRng,
  now = Date.now(),
): RoomState {
  requirePlayer(room, actorId);

  if (
    room.phase !== 'playing' ||
    room.mode !== 'mystery_box' ||
    !room.mysteryBox ||
    room.mysteryBox.stage === 'finished'
  ) {
    throw new RoomActionError(
      'INVALID_PHASE',
      'Mystery Box actions are only allowed while a Mystery Box round is in progress.',
      409,
    );
  }

  if (!action || typeof action !== 'object') {
    throw new RoomActionError('INVALID_INPUT', 'Action must be an object.', 400);
  }

  const state = room.mysteryBox;

  switch (action.type) {
    case 'pick_box': {
      if (state.stage !== 'picking') {
        throw new RoomActionError('INVALID_PHASE', 'All boxes have already been opened.', 409);
      }
      const currentPlayerId = state.turnOrder[state.currentTurnIndex];
      if (!currentPlayerId || actorId !== currentPlayerId) {
        throw new RoomActionError(
          'FORBIDDEN',
          'It is not your turn to pick a mystery box.',
          403,
        );
      }
      if (typeof action.boxId !== 'string' || action.boxId.length === 0) {
        throw new RoomActionError('INVALID_INPUT', 'Box ID is required.', 400);
      }
      return performPickBox(room, state, currentPlayerId, action.boxId, now);
    }
    case 'golden_swap': {
      if (state.stage !== 'golden_swap') {
        throw new RoomActionError(
          'INVALID_PHASE',
          'Golden Swap is only available after the final box is opened.',
          409,
        );
      }
      const lastPlayerId = state.turnOrder[state.turnOrder.length - 1];
      if (!lastPlayerId || actorId !== lastPlayerId) {
        throw new RoomActionError(
          'FORBIDDEN',
          'Only the final player can decide the Golden Swap.',
          403,
        );
      }
      if (action.decision === 'keep') {
        return performGoldenSwap(room, state, { decision: 'keep' }, now);
      }
      if (action.decision === 'swap') {
        if (typeof action.targetPlayerId !== 'string' || action.targetPlayerId.length === 0) {
          throw new RoomActionError('INVALID_INPUT', 'Swap target player ID is required.', 400);
        }
        return performGoldenSwap(
          room,
          state,
          { decision: 'swap', targetPlayerId: action.targetPlayerId },
          now,
        );
      }
      throw new RoomActionError('INVALID_INPUT', 'Invalid Golden Swap decision.', 400);
    }
    case 'host_act_for_current': {
      requireHost(room, actorId);
      if (state.stage === 'picking') {
        const currentPlayerId = state.turnOrder[state.currentTurnIndex];
        const isFinalPick = state.currentTurnIndex === state.turnOrder.length - 1;
        const legalBoxes = state.boxes.filter(
          (box) =>
            box.claimedById === null && (isFinalPick || box.ownerId !== currentPlayerId),
        );
        const chosenBox = legalBoxes[pickIndex(legalBoxes.length, rng)];
        return performPickBox(room, state, currentPlayerId, chosenBox.boxId, now);
      }

      const lastPlayerId = state.turnOrder[state.turnOrder.length - 1];
      const lastBox = state.boxes.find((box) => box.claimedById === lastPlayerId);
      if (!lastBox) {
        throw new RoomActionError('INVALID_PHASE', 'Final player box claim was not found.', 409);
      }

      if (lastBox.ownerId === lastPlayerId) {
        const validTargets = getValidGoldenSwapTargets(state);
        if (validTargets.length === 0) {
          throw new RoomActionError(
            'INVALID_MOVE',
            'No valid Golden Swap target is available.',
            400,
          );
        }
        const targetPlayerId = validTargets[pickIndex(validTargets.length, rng)];
        return performGoldenSwap(room, state, { decision: 'swap', targetPlayerId }, now);
      }

      return performGoldenSwap(room, state, { decision: 'keep' }, now);
    }
    default:
      throw new RoomActionError('INVALID_INPUT', 'Unsupported Mystery Box action.', 400);
  }
}

/**
 * Builds the personalized two-way gift handoff summary for an active player after the round ends.
 */
export function getMysteryBoxHandoff(room: RoomState, playerId: string): HandoffSummary | null {
  if (
    room.phase !== 'finished' ||
    room.mode !== 'mystery_box' ||
    !room.mysteryBox ||
    room.mysteryBox.stage !== 'finished'
  ) {
    return null;
  }

  const activePlayers = getActivePlayers(room);
  if (!activePlayers.some((player) => player.id === playerId)) {
    return null;
  }

  const receivedBox = room.mysteryBox.boxes.find((box) => box.claimedById === playerId);
  const ownedBox = room.mysteryBox.boxes.find((box) => box.ownerId === playerId);

  const giver = receivedBox
    ? room.players.find((player) => player.id === receivedBox.ownerId)
    : undefined;
  const receiver = ownedBox?.claimedById
    ? room.players.find((player) => player.id === ownedBox.claimedById)
    : undefined;

  return {
    receiveFrom:
      receivedBox && giver
        ? {
            playerId: giver.id,
            name: giver.name,
            hint: {
              emoji: receivedBox.emoji,
              word: receivedBox.hint,
            },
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
