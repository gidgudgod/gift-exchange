export type RoomMode = 'chain_spin' | 'mystery_box' | 'scratch_trade';

export type RoomPhase = 'lobby' | 'playing' | 'finished';

export type RoomErrorCode =
  | 'INVALID_INPUT'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'UNAUTHORIZED'
  | 'INVALID_SESSION'
  | 'FORBIDDEN'
  | 'INVALID_PHASE'
  | 'MIN_PLAYERS_NOT_MET'
  | 'MISSING_HINTS'
  | 'INVALID_MOVE'
  | 'CONFLICT'
  | 'PIN_INVALID'
  | 'PIN_LOCKED'
  | 'LOCK_TIMEOUT';

export interface GiftHint {
  emoji: string;
  word: string;
}

export interface Player {
  id: string;
  name: string;
  secret: string;
  isHost: boolean;
  hint: GiftHint | null;
  joinedAt: number;
}

export interface PinAttemptState {
  consecutiveFailures: number;
  lockedUntil: number | null;
}

export interface ChainLink {
  giverId: string;
  receiverId: string;
}

export interface ChainSpinState {
  startPlayerId: string;
  currentSpinnerId: string;
  unvisitedIds: string[];
  chain: ChainLink[];
  lastSpin: {
    spinnerId: string;
    selectedId: string;
    spinId: number;
  } | null;
  loopClosed: boolean;
}

export interface MysteryBox {
  boxId: string;
  emoji: string;
  hint: string;
  ownerId: string;
  claimedById: string | null;
  openedOrder: number | null;
}

export interface MysteryBoxEvent {
  type: 'unwrapped' | 'kept' | 'swapped';
  actorId: string;
  boxId: string;
  emoji: string;
  hint: string;
  ownerId: string;
  targetPlayerId?: string;
}

export interface SanitizedMysteryBoxEvent {
  type: 'unwrapped' | 'kept' | 'swapped';
  actorName: string;
  boxId: string;
  emoji: string;
  hint: string;
  ownerName: string;
  targetPlayerName?: string;
}

export interface MysteryBoxState {
  boxes: MysteryBox[];
  turnOrder: string[];
  currentTurnIndex: number;
  stage: 'picking' | 'golden_swap' | 'finished';
  lastEvent: MysteryBoxEvent | null;
}

export interface ScratchGift {
  giftId: string;
  ownerId: string;
  emoji: string;
  hint: string;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  toPlayerId: string;
  createdAt: number;
}

export interface ScratchTradeState {
  gifts: Record<string, ScratchGift>;
  holdings: Record<string, string>;
  scratchedBy: Record<string, boolean>;
  readyBy: Record<string, boolean>;
  offers: TradeOffer[];
  revealed: boolean;
}

export interface RoomState {
  code: string;
  roomName: string;
  mode: RoomMode;
  phase: RoomPhase;
  version: number;
  hostId: string;
  hostPin: string;
  hostIsPlaying: boolean;
  pinAttempts: PinAttemptState;
  players: Player[];
  chainSpin: ChainSpinState | null;
  mysteryBox: MysteryBoxState | null;
  scratchTrade: ScratchTradeState | null;
  createdAt: number;
  updatedAt: number;
}

export interface SanitizedPlayer {
  id: string;
  name: string;
  isHost: boolean;
  isPlaying: boolean;
  hasHint: boolean;
}

export interface HandoffSummary {
  receiveFrom: {
    playerId: string;
    name: string;
    hint: GiftHint | null;
  } | null;
  giveTo: {
    playerId: string;
    name: string;
  } | null;
}

export interface SanitizedMysteryBox {
  boxId: string;
  emoji: string;
  hint: string;
  ownerId: string | null;
  ownerName: string | null;
  claimedById: string | null;
  claimedByName: string | null;
  openedOrder: number | null;
  isMine: boolean;
}

export interface SanitizedMysteryBoxView {
  boxes: SanitizedMysteryBox[];
  turnOrder: string[];
  currentTurnIndex: number;
  currentPlayerId: string | null;
  stage: 'picking' | 'golden_swap' | 'finished';
  mustSwap: boolean;
  validSwapTargetIds: string[];
  lastEvent: SanitizedMysteryBoxEvent | null;
}

export interface SanitizedScratchGift {
  giftId: string;
  emoji: string;
  hint: string;
  ownerId: string | null;
  ownerName: string | null;
}

export interface SanitizedScratchPlayer {
  id: string;
  name: string;
  isHost: boolean;
  scratched: boolean;
  ready: boolean;
  heldGift: SanitizedScratchGift | null;
}

export interface SanitizedTradeOffer {
  id: string;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  fromGift: {
    emoji: string;
    hint: string;
  };
  toGift: {
    emoji: string;
    hint: string;
  };
  createdAt: number;
}

export interface SanitizedScratchTradeView {
  myGift: SanitizedScratchGift | null;
  myScratched: boolean;
  myReady: boolean;
  players: SanitizedScratchPlayer[];
  incomingOffers: SanitizedTradeOffer[];
  outgoingOffer: SanitizedTradeOffer | null;
  scratchedCount: number;
  readyCount: number;
  totalPlayers: number;
  revealed: boolean;
}

export interface SanitizedRoomState {
  code: string;
  roomName: string;
  mode: RoomMode;
  phase: RoomPhase;
  version: number;
  hostPin: string | null;
  hostIsPlaying: boolean;
  me: {
    id: string;
    name: string;
    isHost: boolean;
    isPlaying: boolean;
    hint: GiftHint | null;
  };
  players: SanitizedPlayer[];
  activePlayerCount: number;
  minPlayers: number;
  maxPlayers: number;
  missingHintNames: string[];
  chainSpin: ChainSpinState | null;
  mysteryBox: SanitizedMysteryBoxView | null;
  scratchTrade: SanitizedScratchTradeView | null;
  handoff: HandoffSummary | null;
  updatedAt: number;
}

export interface PublicRoomPreview {
  code: string;
  roomName: string;
  mode: RoomMode;
  phase: RoomPhase;
  version: number;
  playerCount: number;
  activePlayerCount: number;
  requiresHint: boolean;
}

export type LobbyAction =
  | { type: 'update_settings'; mode?: RoomMode; hostIsPlaying?: boolean }
  | { type: 'update_hint'; hint: GiftHint }
  | { type: 'kick_player'; targetPlayerId: string }
  | { type: 'start_game'; autoFillMissingHints?: boolean }
  | { type: 'play_again' };

export type ChainSpinAction =
  | { type: 'spin' }
  | { type: 'close_loop' }
  | { type: 'host_spin_for_current' };

export type MysteryBoxAction =
  | { type: 'pick_box'; boxId: string }
  | { type: 'golden_swap'; decision: 'keep' }
  | { type: 'golden_swap'; decision: 'swap'; targetPlayerId: string }
  | { type: 'host_act_for_current' };

export type ScratchTradeAction =
  | { type: 'mark_scratched' }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'propose_trade'; toPlayerId: string }
  | { type: 'respond_trade'; offerId: string; decision: 'accept' | 'decline' }
  | { type: 'cancel_trade'; offerId: string }
  | { type: 'host_reveal' };

export type RoomAction =
  | LobbyAction
  | ChainSpinAction
  | MysteryBoxAction
  | ScratchTradeAction;
