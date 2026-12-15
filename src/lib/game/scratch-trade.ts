import { randomInt, randomUUID } from 'node:crypto';
import { MIN_PLAYERS_BY_MODE } from '@/lib/content';
import type {
  HandoffSummary,
  RoomState,
  ScratchGift,
  ScratchTradeAction,
  ScratchTradeState,
  TradeOffer,
} from '@/lib/types';
import { RoomActionError } from './errors';
import { getActivePlayers, requireHost, requirePlayer } from './lobby';

export const TRADE_BLOCKED_NOTICE =
  "That swap can't be completed — try trading with someone else!";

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

function cloneScratchTradeState(state: ScratchTradeState): ScratchTradeState {
  const gifts: Record<string, ScratchGift> = {};
  for (const [giftId, gift] of Object.entries(state.gifts)) {
    gifts[giftId] = { ...gift };
  }
  return {
    gifts,
    holdings: { ...state.holdings },
    scratchedBy: { ...state.scratchedBy },
    readyBy: { ...state.readyBy },
    offers: state.offers.map((offer) => ({ ...offer })),
    revealed: state.revealed,
  };
}

function requireActiveParticipant(state: ScratchTradeState, actorId: string): void {
  if (!Object.hasOwn(state.holdings, actorId)) {
    throw new RoomActionError(
      'FORBIDDEN',
      'Only active players in the exchange can perform this action.',
      403,
    );
  }
}

function requireOffer(state: ScratchTradeState, offerId: unknown): TradeOffer {
  if (typeof offerId !== 'string' || offerId.length === 0) {
    throw new RoomActionError('INVALID_INPUT', 'Offer ID is required.', 400);
  }
  const offer = state.offers.find((item) => item.id === offerId);
  if (!offer) {
    throw new RoomActionError('INVALID_MOVE', 'Trade offer is no longer available.', 400);
  }
  return offer;
}

function buildNextRoom(
  room: RoomState,
  scratchTrade: ScratchTradeState,
  now: number,
  phase: RoomState['phase'] = room.phase,
): RoomState {
  return {
    ...room,
    phase,
    version: room.version + 1,
    updatedAt: now,
    scratchTrade,
  };
}

/**
 * Samples a uniformly random derangement (zero fixed points) via Fisher-Yates
 * rejection sampling, falling back to a random cyclic shift after 100 retries.
 */
export function generateDerangement(
  playerIds: string[],
  rng: (max: number) => number = defaultRng,
): Record<string, string> {
  if (!Array.isArray(playerIds) || playerIds.length < 2) {
    throw new RoomActionError('MIN_PLAYERS_NOT_MET', 'Need at least 2 players.', 400);
  }
  if (new Set(playerIds).size !== playerIds.length) {
    throw new RoomActionError('INVALID_INPUT', 'Player IDs must be unique.', 400);
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    const shuffled = [...playerIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = pickIndex(i + 1, rng);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.every((ownerId, idx) => ownerId !== playerIds[idx])) {
      return Object.fromEntries(playerIds.map((playerId, idx) => [playerId, shuffled[idx]]));
    }
  }

  const shift = 1 + pickIndex(playerIds.length - 1, rng);
  return Object.fromEntries(
    playerIds.map((playerId, idx) => [playerId, playerIds[(idx + shift) % playerIds.length]]),
  );
}

/**
 * Initializes Scratch & Trade state with shuffled gift IDs (preventing join-order leaks)
 * and a zero-self-gift derangement across active participants.
 */
export function startScratchTrade(
  room: RoomState,
  rng: (max: number) => number = defaultRng,
): ScratchTradeState {
  const activePlayers = getActivePlayers(room);
  const minPlayers = MIN_PLAYERS_BY_MODE.scratch_trade;
  if (activePlayers.length < minPlayers) {
    throw new RoomActionError(
      'MIN_PLAYERS_NOT_MET',
      `Need at least ${minPlayers} active players to start Scratch & Trade.`,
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
  const gifts: Record<string, ScratchGift> = {};
  const ownerToGiftId: Record<string, string> = {};
  shuffledOwners.forEach((player, index) => {
    const giftId = `gift-${index + 1}`;
    gifts[giftId] = {
      giftId,
      ownerId: player.id,
      emoji: player.hint!.emoji,
      hint: player.hint!.word,
    };
    ownerToGiftId[player.id] = giftId;
  });

  const playerIds = activePlayers.map((player) => player.id);
  const derangement = generateDerangement(playerIds, rng);

  const holdings = Object.fromEntries(
    playerIds.map((playerId) => [playerId, ownerToGiftId[derangement[playerId]]]),
  );
  const scratchedBy = Object.fromEntries(playerIds.map((playerId) => [playerId, false]));
  const readyBy = Object.fromEntries(playerIds.map((playerId) => [playerId, false]));

  return {
    gifts,
    holdings,
    scratchedBy,
    readyBy,
    offers: [],
    revealed: false,
  };
}

/**
 * Applies a pure, immutable Scratch & Trade action (scratching, ready toggle,
 * trading with anti-probing validation on accept, or host lock & reveal).
 */
export function applyScratchTradeAction(
  room: RoomState,
  actorId: string,
  action: ScratchTradeAction,
  now = Date.now(),
): { room: RoomState; notice?: string } {
  requirePlayer(room, actorId);

  if (
    room.phase !== 'playing' ||
    room.mode !== 'scratch_trade' ||
    !room.scratchTrade ||
    room.scratchTrade.revealed
  ) {
    throw new RoomActionError(
      'INVALID_PHASE',
      'Scratch & Trade actions are only allowed while a Scratch & Trade round is in progress.',
      409,
    );
  }

  if (!action || typeof action !== 'object') {
    throw new RoomActionError('INVALID_INPUT', 'Action must be an object.', 400);
  }

  const state = room.scratchTrade;

  switch (action.type) {
    case 'mark_scratched': {
      requireActiveParticipant(state, actorId);
      const nextState = cloneScratchTradeState(state);
      nextState.scratchedBy[actorId] = true;
      return { room: buildNextRoom(room, nextState, now) };
    }
    case 'set_ready': {
      requireActiveParticipant(state, actorId);
      if (typeof action.ready !== 'boolean') {
        throw new RoomActionError('INVALID_INPUT', 'Ready state must be a boolean.', 400);
      }
      if (!state.scratchedBy[actorId]) {
        throw new RoomActionError(
          'INVALID_MOVE',
          'You must scratch your card before marking ready.',
          400,
        );
      }
      const nextState = cloneScratchTradeState(state);
      nextState.readyBy[actorId] = action.ready;
      return { room: buildNextRoom(room, nextState, now) };
    }
    case 'propose_trade': {
      requireActiveParticipant(state, actorId);
      if (typeof action.toPlayerId !== 'string' || action.toPlayerId.length === 0) {
        throw new RoomActionError('INVALID_INPUT', 'Target player ID is required.', 400);
      }
      if (action.toPlayerId === actorId) {
        throw new RoomActionError(
          'INVALID_MOVE',
          'You cannot propose a swap with yourself.',
          400,
        );
      }
      if (!Object.hasOwn(state.holdings, action.toPlayerId)) {
        throw new RoomActionError(
          'INVALID_MOVE',
          'Target player is not participating in this round.',
          400,
        );
      }
      if (!state.scratchedBy[actorId]) {
        throw new RoomActionError(
          'INVALID_MOVE',
          'Scratch your card before proposing a swap.',
          400,
        );
      }
      if (!state.scratchedBy[action.toPlayerId]) {
        throw new RoomActionError(
          'INVALID_MOVE',
          'That player has not scratched their card yet.',
          400,
        );
      }

      // Intentionally skip owner checks here so players cannot probe gift ownership via proposals.
      const nextState = cloneScratchTradeState(state);
      nextState.offers = [
        ...nextState.offers.filter((offer) => offer.fromPlayerId !== actorId),
        {
          id: randomUUID(),
          fromPlayerId: actorId,
          toPlayerId: action.toPlayerId,
          createdAt: now,
        },
      ];
      return { room: buildNextRoom(room, nextState, now) };
    }
    case 'cancel_trade': {
      requireActiveParticipant(state, actorId);
      const offer = requireOffer(state, action.offerId);
      if (offer.fromPlayerId !== actorId) {
        throw new RoomActionError(
          'FORBIDDEN',
          'Only the sender can cancel this trade offer.',
          403,
        );
      }
      const nextState = cloneScratchTradeState(state);
      nextState.offers = nextState.offers.filter((item) => item.id !== offer.id);
      return { room: buildNextRoom(room, nextState, now) };
    }
    case 'respond_trade': {
      requireActiveParticipant(state, actorId);
      if (action.decision !== 'accept' && action.decision !== 'decline') {
        throw new RoomActionError('INVALID_INPUT', 'Invalid trade response decision.', 400);
      }
      const offer = requireOffer(state, action.offerId);
      if (offer.toPlayerId !== actorId) {
        throw new RoomActionError(
          'FORBIDDEN',
          'Only the recipient can respond to this trade offer.',
          403,
        );
      }

      const nextState = cloneScratchTradeState(state);
      if (action.decision === 'decline') {
        nextState.offers = nextState.offers.filter((item) => item.id !== offer.id);
        return { room: buildNextRoom(room, nextState, now) };
      }

      const playerA = offer.fromPlayerId;
      const playerB = offer.toPlayerId;
      const giftIdA = state.holdings[playerA];
      const giftIdB = state.holdings[playerB];
      const giftA = giftIdA ? state.gifts[giftIdA] : undefined;
      const giftB = giftIdB ? state.gifts[giftIdB] : undefined;
      if (!giftA || !giftB) {
        throw new RoomActionError('INVALID_PHASE', 'Held gift records are incomplete.', 409);
      }

      if (giftA.ownerId === playerB || giftB.ownerId === playerA) {
        nextState.offers = nextState.offers.filter((item) => item.id !== offer.id);
        return {
          room: buildNextRoom(room, nextState, now),
          notice: TRADE_BLOCKED_NOTICE,
        };
      }

      nextState.holdings[playerA] = giftIdB;
      nextState.holdings[playerB] = giftIdA;
      nextState.offers = nextState.offers.filter(
        (item) =>
          item.fromPlayerId !== playerA &&
          item.toPlayerId !== playerA &&
          item.fromPlayerId !== playerB &&
          item.toPlayerId !== playerB,
      );
      nextState.readyBy[playerA] = false;
      nextState.readyBy[playerB] = false;

      return { room: buildNextRoom(room, nextState, now) };
    }
    case 'host_reveal': {
      requireHost(room, actorId);
      const nextState = cloneScratchTradeState(state);
      nextState.offers = [];
      nextState.revealed = true;
      return { room: buildNextRoom(room, nextState, now, 'finished') };
    }
    default:
      throw new RoomActionError('INVALID_INPUT', 'Unsupported Scratch & Trade action.', 400);
  }
}

/**
 * Builds the personalized two-way gift handoff summary for an active player after host reveal.
 */
export function getScratchTradeHandoff(
  room: RoomState,
  playerId: string,
): HandoffSummary | null {
  if (
    room.phase !== 'finished' ||
    room.mode !== 'scratch_trade' ||
    !room.scratchTrade ||
    !room.scratchTrade.revealed
  ) {
    return null;
  }

  const activePlayers = getActivePlayers(room);
  if (!activePlayers.some((player) => player.id === playerId)) {
    return null;
  }

  const state = room.scratchTrade;
  const receivedGiftId = state.holdings[playerId];
  const receivedGift = receivedGiftId ? state.gifts[receivedGiftId] : undefined;
  const giver = receivedGift
    ? room.players.find((player) => player.id === receivedGift.ownerId)
    : undefined;

  const receiverEntry = Object.entries(state.holdings).find(
    ([, giftId]) => state.gifts[giftId]?.ownerId === playerId,
  );
  const receiver = receiverEntry
    ? room.players.find((player) => player.id === receiverEntry[0])
    : undefined;

  return {
    receiveFrom:
      receivedGift && giver
        ? {
            playerId: giver.id,
            name: giver.name,
            hint: {
              emoji: receivedGift.emoji,
              word: receivedGift.hint,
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
