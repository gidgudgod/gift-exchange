import type { RoomAction, RoomState } from '@/lib/types';
import { applyChainSpinAction, startChainSpin } from './chain-spin';
import { RoomActionError } from './errors';
import {
  kickPlayer,
  playAgain,
  prepareStartGame,
  requirePlayer,
  updateHint,
  updateSettings,
} from './lobby';
import { applyMysteryBoxAction, startMysteryBox } from './mystery-box';
import { applyScratchTradeAction, startScratchTrade } from './scratch-trade';

/**
 * Routes all 17 lobby and gameplay actions to the appropriate pure engine,
 * initializing mode state on start_game and maintaining version & updatedAt invariants.
 */
export function dispatchRoomAction(
  room: RoomState,
  actorId: string,
  action: RoomAction,
  now = Date.now(),
): { room: RoomState; notice?: string } {
  requirePlayer(room, actorId);

  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    throw new RoomActionError('INVALID_INPUT', 'Action type is required.', 400);
  }

  switch (action.type) {
    case 'update_settings':
      return {
        room: updateSettings(
          room,
          actorId,
          { mode: action.mode, hostIsPlaying: action.hostIsPlaying },
          now,
        ),
      };
    case 'update_hint':
      return { room: updateHint(room, actorId, action.hint, now) };
    case 'kick_player':
      return { room: kickPlayer(room, actorId, action.targetPlayerId, now) };
    case 'start_game': {
      if (
        action.autoFillMissingHints !== undefined &&
        typeof action.autoFillMissingHints !== 'boolean'
      ) {
        throw new RoomActionError(
          'INVALID_INPUT',
          'autoFillMissingHints must be a boolean.',
          400,
        );
      }

      const prepared = prepareStartGame(room, actorId, {
        autoFillMissingHints: action.autoFillMissingHints,
      });

      return {
        room: {
          ...prepared,
          phase: 'playing',
          version: room.version + 1,
          chainSpin: prepared.mode === 'chain_spin' ? startChainSpin(prepared) : null,
          mysteryBox: prepared.mode === 'mystery_box' ? startMysteryBox(prepared) : null,
          scratchTrade: prepared.mode === 'scratch_trade' ? startScratchTrade(prepared) : null,
          updatedAt: now,
        },
      };
    }
    case 'play_again':
      return { room: playAgain(room, actorId, now) };
    case 'spin':
    case 'close_loop':
    case 'host_spin_for_current':
      return { room: applyChainSpinAction(room, actorId, action, undefined, now) };
    case 'pick_box':
    case 'golden_swap':
    case 'host_act_for_current':
      return { room: applyMysteryBoxAction(room, actorId, action, undefined, now) };
    case 'mark_scratched':
    case 'set_ready':
    case 'propose_trade':
    case 'respond_trade':
    case 'cancel_trade':
    case 'host_reveal':
      return applyScratchTradeAction(room, actorId, action, now);
    default:
      throw new RoomActionError('INVALID_INPUT', 'Unsupported room action.', 400);
  }
}
