import { MAX_PARTICIPANTS, MIN_PLAYERS_BY_MODE } from '@/lib/content';
import type {
  ChainSpinState,
  HandoffSummary,
  Player,
  PublicRoomPreview,
  RoomState,
  SanitizedMysteryBoxView,
  SanitizedPlayer,
  SanitizedRoomState,
  SanitizedScratchGift,
  SanitizedScratchTradeView,
  SanitizedTradeOffer,
  ScratchGift,
  TradeOffer,
} from '@/lib/types';
import { getChainSpinHandoff } from './chain-spin';
import { getActivePlayers, getMissingHintPlayers, requirePlayer } from './lobby';
import { getMysteryBoxHandoff, getValidGoldenSwapTargets } from './mystery-box';
import { getScratchTradeHandoff } from './scratch-trade';

function isPlayerPlaying(room: RoomState, player: Player): boolean {
  return room.hostIsPlaying || (!player.isHost && player.id !== room.hostId);
}

function buildChainSpinView(room: RoomState): ChainSpinState | null {
  if (room.mode !== 'chain_spin' || !room.chainSpin) {
    return null;
  }
  return {
    startPlayerId: room.chainSpin.startPlayerId,
    currentSpinnerId: room.chainSpin.currentSpinnerId,
    unvisitedIds: [...room.chainSpin.unvisitedIds],
    chain: room.chainSpin.chain.map((link) => ({ ...link })),
    lastSpin: room.chainSpin.lastSpin ? { ...room.chainSpin.lastSpin } : null,
    loopClosed: room.chainSpin.loopClosed,
  };
}

function buildMysteryBoxView(
  room: RoomState,
  playerId: string,
  playerNameById: Map<string, string>,
): SanitizedMysteryBoxView | null {
  if (room.mode !== 'mystery_box' || !room.mysteryBox) {
    return null;
  }

  const mb = room.mysteryBox;
  const boxes = mb.boxes.map((box) => {
    const isOpened = box.claimedById !== null;
    return {
      boxId: box.boxId,
      emoji: box.emoji,
      hint: box.hint,
      ownerId: isOpened ? box.ownerId : null,
      ownerName: isOpened ? (playerNameById.get(box.ownerId) ?? null) : null,
      claimedById: box.claimedById,
      claimedByName: box.claimedById ? (playerNameById.get(box.claimedById) ?? null) : null,
      openedOrder: box.openedOrder,
      isMine: box.ownerId === playerId,
    };
  });

  const lastPlayerId = mb.turnOrder[mb.turnOrder.length - 1];
  const lastBox = lastPlayerId
    ? mb.boxes.find((box) => box.claimedById === lastPlayerId)
    : undefined;

  const currentPlayerId =
    mb.stage === 'finished' ? null : (mb.turnOrder[mb.currentTurnIndex] ?? null);
  const mustSwap =
    mb.stage === 'golden_swap' && Boolean(lastBox && lastBox.ownerId === lastPlayerId);
  const validSwapTargetIds =
    mb.stage === 'golden_swap' ? getValidGoldenSwapTargets(mb) : [];

  const lastEvent = mb.lastEvent
    ? {
        type: mb.lastEvent.type,
        actorName: playerNameById.get(mb.lastEvent.actorId) ?? 'Unknown',
        boxId: mb.lastEvent.boxId,
        emoji: mb.lastEvent.emoji,
        hint: mb.lastEvent.hint,
        ownerName: playerNameById.get(mb.lastEvent.ownerId) ?? 'Unknown',
        ...(mb.lastEvent.targetPlayerId !== undefined
          ? {
              targetPlayerName:
                playerNameById.get(mb.lastEvent.targetPlayerId) ?? 'Unknown',
            }
          : {}),
      }
    : null;

  return {
    boxes,
    turnOrder: [...mb.turnOrder],
    currentTurnIndex: mb.currentTurnIndex,
    currentPlayerId,
    stage: mb.stage,
    mustSwap,
    validSwapTargetIds,
    lastEvent,
  };
}

function sanitizeScratchGift(
  gift: ScratchGift,
  revealed: boolean,
  playerNameById: Map<string, string>,
): SanitizedScratchGift {
  return {
    giftId: gift.giftId,
    emoji: gift.emoji,
    hint: gift.hint,
    ownerId: revealed ? gift.ownerId : null,
    ownerName: revealed ? (playerNameById.get(gift.ownerId) ?? null) : null,
  };
}

function sanitizeTradeOffer(
  offer: TradeOffer,
  gifts: Record<string, ScratchGift>,
  holdings: Record<string, string>,
  playerNameById: Map<string, string>,
): SanitizedTradeOffer {
  const fromGift = gifts[holdings[offer.fromPlayerId]];
  const toGift = gifts[holdings[offer.toPlayerId]];
  return {
    id: offer.id,
    fromPlayerId: offer.fromPlayerId,
    fromPlayerName: playerNameById.get(offer.fromPlayerId) ?? 'Unknown',
    toPlayerId: offer.toPlayerId,
    toPlayerName: playerNameById.get(offer.toPlayerId) ?? 'Unknown',
    fromGift: {
      emoji: fromGift?.emoji ?? '🎁',
      hint: fromGift?.hint ?? 'Mystery',
    },
    toGift: {
      emoji: toGift?.emoji ?? '🎁',
      hint: toGift?.hint ?? 'Mystery',
    },
    createdAt: offer.createdAt,
  };
}

function buildScratchTradeView(
  room: RoomState,
  actorId: string,
  meIsPlaying: boolean,
  playerNameById: Map<string, string>,
): SanitizedScratchTradeView | null {
  if (room.mode !== 'scratch_trade' || !room.scratchTrade) {
    return null;
  }

  const st = room.scratchTrade;
  const activePlayers = getActivePlayers(room);

  const rawMyGift = meIsPlaying && st.holdings[actorId] ? st.gifts[st.holdings[actorId]] : undefined;
  const myGift = rawMyGift ? sanitizeScratchGift(rawMyGift, st.revealed, playerNameById) : null;
  const myScratched = meIsPlaying ? Boolean(st.scratchedBy[actorId]) : false;
  const myReady = meIsPlaying ? Boolean(st.readyBy[actorId]) : false;

  const players = activePlayers.map((player) => {
    const scratched = Boolean(st.scratchedBy[player.id]);
    const ready = Boolean(st.readyBy[player.id]);
    const rawHeldGift = st.holdings[player.id] ? st.gifts[st.holdings[player.id]] : undefined;
    const heldGift =
      (st.revealed || scratched) && rawHeldGift
        ? sanitizeScratchGift(rawHeldGift, st.revealed, playerNameById)
        : null;

    return {
      id: player.id,
      name: player.name,
      isHost: player.isHost,
      scratched,
      ready,
      heldGift,
    };
  });

  const incomingOffers =
    meIsPlaying && !st.revealed
      ? st.offers
          .filter((offer) => offer.toPlayerId === actorId)
          .map((offer) => sanitizeTradeOffer(offer, st.gifts, st.holdings, playerNameById))
      : [];

  const rawOutgoing =
    meIsPlaying && !st.revealed
      ? st.offers.find((offer) => offer.fromPlayerId === actorId)
      : undefined;
  const outgoingOffer = rawOutgoing
    ? sanitizeTradeOffer(rawOutgoing, st.gifts, st.holdings, playerNameById)
    : null;

  return {
    myGift,
    myScratched,
    myReady,
    players,
    incomingOffers,
    outgoingOffer,
    scratchedCount: players.filter((player) => player.scratched).length,
    readyCount: players.filter((player) => player.ready).length,
    totalPlayers: players.length,
    revealed: st.revealed,
  };
}

function buildHandoffSummary(
  room: RoomState,
  actorId: string,
  meIsPlaying: boolean,
): HandoffSummary | null {
  if (room.phase !== 'finished' || !meIsPlaying) {
    return null;
  }

  switch (room.mode) {
    case 'chain_spin':
      return getChainSpinHandoff(room, actorId);
    case 'mystery_box':
      return getMysteryBoxHandoff(room, actorId);
    case 'scratch_trade':
      return getScratchTradeHandoff(room, actorId);
  }
}

/**
 * Serializes a room view tailored to a single player while stripping secrets,
 * non-host PINs, lobby hints, unopened Mystery Box owners, unrevealed Scratch & Trade
 * owners, unscratched others' gifts, and unrelated trade offers.
 */
export function sanitizeRoomForPlayer(room: RoomState, playerId: string): SanitizedRoomState {
  const actor = requirePlayer(room, playerId);
  const isHost = actor.isHost && actor.id === room.hostId;
  const meIsPlaying = isPlayerPlaying(room, actor);
  const playerNameById = new Map(room.players.map((player) => [player.id, player.name]));

  const players: SanitizedPlayer[] = room.players.map((player) => ({
    id: player.id,
    name: player.name,
    isHost: player.isHost,
    isPlaying: isPlayerPlaying(room, player),
    hasHint: player.hint !== null,
  }));

  return {
    code: room.code,
    roomName: room.roomName,
    mode: room.mode,
    phase: room.phase,
    version: room.version,
    hostPin: isHost ? room.hostPin : null,
    hostIsPlaying: room.hostIsPlaying,
    me: {
      id: actor.id,
      name: actor.name,
      isHost,
      isPlaying: meIsPlaying,
      hint: actor.hint ? { ...actor.hint } : null,
    },
    players,
    activePlayerCount: getActivePlayers(room).length,
    minPlayers: MIN_PLAYERS_BY_MODE[room.mode],
    maxPlayers: MAX_PARTICIPANTS,
    missingHintNames: getMissingHintPlayers(room).map((player) => player.name),
    chainSpin: buildChainSpinView(room),
    mysteryBox: buildMysteryBoxView(room, actor.id, playerNameById),
    scratchTrade: buildScratchTradeView(room, actor.id, meIsPlaying, playerNameById),
    handoff: buildHandoffSummary(room, actor.id, meIsPlaying),
    updatedAt: room.updatedAt,
  };
}

/**
 * Returns minimal, spoiler-free room metadata for unauthenticated visitors before joining.
 */
export function getPublicRoomPreview(room: RoomState): PublicRoomPreview {
  return {
    code: room.code,
    roomName: room.roomName,
    mode: room.mode,
    phase: room.phase,
    version: room.version,
    playerCount: room.players.length,
    activePlayerCount: getActivePlayers(room).length,
    requiresHint: room.mode !== 'chain_spin',
  };
}
