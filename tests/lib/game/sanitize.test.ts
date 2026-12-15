import { describe, expect, it } from 'vitest';
import { GIFT_EMOJIS, MAX_PARTICIPANTS, MIN_PLAYERS_BY_MODE } from '@/lib/content';
import { dispatchRoomAction } from '@/lib/game/dispatch';
import { createRoomState, joinRoom } from '@/lib/game/lobby';
import { getPublicRoomPreview, sanitizeRoomForPlayer } from '@/lib/game/sanitize';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

describe('sanitizeRoomForPlayer anti-spoiler guarantees', () => {
  it('strips hostPin, player secrets, and all lobby hints from non-host responses and public preview', () => {
    let { room } = createRoomState({
      code: 'SAFE',
      roomName: 'Party Exchange',
      hostName: 'Host',
      mode: 'mystery_box',
      hostHint: { emoji: '🎁', word: 'SecretHost' },
      now: 1_000,
    });

    const mayaJoin = joinRoom(room, {
      name: 'Maya',
      hint: { emoji: '🍫', word: 'SecretMaya' },
      now: 1_001,
    });
    room = mayaJoin.room;
    const guestId = mayaJoin.player.id;

    const benJoin = joinRoom(room, {
      name: 'Ben',
      hint: { emoji: '☕', word: 'SecretBen' },
      now: 1_002,
    });
    room = benJoin.room;

    const hostView = sanitizeRoomForPlayer(deepFreeze(room), room.hostId);
    expect(hostView.hostPin).toBe(room.hostPin);
    expect(hostView.me.hint).toEqual({ emoji: '🎁', word: 'SecretHost' });
    expect(hostView.minPlayers).toBe(MIN_PLAYERS_BY_MODE.mystery_box);
    expect(hostView.maxPlayers).toBe(MAX_PARTICIPANTS);
    expect(hostView.activePlayerCount).toBe(3);

    const guestView = sanitizeRoomForPlayer(deepFreeze(room), guestId);
    expect(guestView.hostPin).toBeNull();
    expect(guestView.me.hint).toEqual({ emoji: '🍫', word: 'SecretMaya' });
    expect(JSON.stringify(guestView)).not.toContain(room.hostPin);
    expect(JSON.stringify(guestView)).not.toContain('SecretHost');
    expect(JSON.stringify(guestView)).not.toContain('SecretBen');
    expect(JSON.stringify(guestView)).not.toContain(room.players[0].secret);
    expect(JSON.stringify(guestView)).not.toContain(room.players[1].secret);
    expect(guestView.players.every((p) => !('hint' in p) && !('secret' in p))).toBe(true);

    const preview = getPublicRoomPreview(room);
    expect(preview).toEqual({
      code: 'SAFE',
      roomName: 'Party Exchange',
      mode: 'mystery_box',
      phase: 'lobby',
      version: room.version,
      playerCount: 3,
      activePlayerCount: 3,
      requiresHint: true,
    });
    expect(JSON.stringify(preview)).not.toContain('Maya');
    expect(JSON.stringify(preview)).not.toContain(room.hostPin);
    expect(JSON.stringify(preview)).not.toContain(room.players[0].secret);

    expect(() => sanitizeRoomForPlayer(room, 'non-existent-player')).toThrowError(
      expect.objectContaining({ code: 'INVALID_SESSION', status: 403 }),
    );
  });

  it('strips unopened Mystery Box owners and all Scratch & Trade owners + unscratched others until reveal', () => {
    // Part A: Mystery Box Pick sanitization across picking, golden_swap, and finished
    let { room: mbLobby } = createRoomState({
      code: 'MBOX',
      hostName: 'Host',
      mode: 'mystery_box',
      hostHint: { emoji: GIFT_EMOJIS[0], word: 'SecretHost' },
    });
    const m1 = joinRoom(mbLobby, { name: 'Maya', hint: { emoji: '🍫', word: 'Sweet' } });
    mbLobby = m1.room;
    const m2 = joinRoom(mbLobby, { name: 'Ben', hint: { emoji: '☕', word: 'Warm' } });
    mbLobby = m2.room;

    let mbRoom = dispatchRoomAction(deepFreeze(mbLobby), mbLobby.hostId, { type: 'start_game' }).room;
    const initialMbView = sanitizeRoomForPlayer(deepFreeze(mbRoom), m1.player.id);
    expect(initialMbView.hostPin).toBeNull();
    expect(initialMbView.handoff).toBeNull();
    expect(initialMbView.mysteryBox).not.toBeNull();
    expect(initialMbView.mysteryBox!.mustSwap).toBe(false);
    expect(initialMbView.mysteryBox!.validSwapTargetIds).toEqual([]);
    expect(initialMbView.mysteryBox!.boxes.every((b) => b.ownerId === null && b.ownerName === null)).toBe(true);
    expect(initialMbView.mysteryBox!.boxes.filter((b) => b.isMine)).toHaveLength(1);

    // T_1 picks a non-self box; only that opened box reveals its owner
    const t1 = mbRoom.mysteryBox!.turnOrder[0];
    const t1TargetBox = mbRoom.mysteryBox!.boxes.find((b) => b.ownerId !== t1)!;
    mbRoom = dispatchRoomAction(deepFreeze(mbRoom), t1, {
      type: 'pick_box',
      boxId: t1TargetBox.boxId,
    }).room;

    const midMbView = sanitizeRoomForPlayer(deepFreeze(mbRoom), m1.player.id);
    const opened = midMbView.mysteryBox!.boxes.filter((b) => b.claimedById !== null);
    const unopened = midMbView.mysteryBox!.boxes.filter((b) => b.claimedById === null);
    expect(opened).toHaveLength(1);
    expect(opened[0].ownerId).toBe(t1TargetBox.ownerId);
    expect(opened[0].ownerName).not.toBeNull();
    expect(unopened).toHaveLength(2);
    expect(unopened.every((b) => b.ownerId === null && b.ownerName === null)).toBe(true);

    // Complete Mystery Box via host_act_for_current into golden_swap and finished
    mbRoom = dispatchRoomAction(deepFreeze(mbRoom), mbRoom.hostId, {
      type: 'host_act_for_current',
    }).room;
    mbRoom = dispatchRoomAction(deepFreeze(mbRoom), mbRoom.hostId, {
      type: 'host_act_for_current',
    }).room;
    expect(mbRoom.mysteryBox!.stage).toBe('golden_swap');

    const swapStageView = sanitizeRoomForPlayer(deepFreeze(mbRoom), m1.player.id);
    const lastId = mbRoom.mysteryBox!.turnOrder[2];
    const lastClaimedBox = mbRoom.mysteryBox!.boxes.find((b) => b.claimedById === lastId)!;
    expect(swapStageView.mysteryBox!.mustSwap).toBe(lastClaimedBox.ownerId === lastId);
    expect(swapStageView.handoff).toBeNull();

    mbRoom = dispatchRoomAction(deepFreeze(mbRoom), mbRoom.hostId, {
      type: 'host_act_for_current',
    }).room;
    const finishedMbView = sanitizeRoomForPlayer(deepFreeze(mbRoom), m1.player.id);
    expect(finishedMbView.phase).toBe('finished');
    expect(finishedMbView.mysteryBox!.currentPlayerId).toBeNull();
    expect(finishedMbView.mysteryBox!.validSwapTargetIds).toEqual([]);
    expect(finishedMbView.handoff?.receiveFrom?.playerId).not.toBe(m1.player.id);
    expect(finishedMbView.handoff?.giveTo?.playerId).not.toBe(m1.player.id);

    // Part B: Scratch & Trade sanitization before scratch, during trade offers, and after reveal
    let { room: scratchLobby } = createRoomState({
      code: 'SCRT',
      hostName: 'Host',
      mode: 'scratch_trade',
      hostHint: { emoji: GIFT_EMOJIS[0], word: 'SecretHost' },
    });
    const g2 = joinRoom(scratchLobby, { name: 'Maya', hint: { emoji: '🍫', word: 'Sweet' } });
    scratchLobby = g2.room;
    const g3 = joinRoom(scratchLobby, { name: 'Ben', hint: { emoji: '☕', word: 'Warm' } });
    scratchLobby = g3.room;
    const g4 = joinRoom(scratchLobby, { name: 'Zoe', hint: { emoji: '🧸', word: 'Cozy' } });
    scratchLobby = g4.room;

    const g2Id = g2.player.id;
    const g3Id = g3.player.id;
    const g4Id = g4.player.id;

    let scratchRoom = dispatchRoomAction(
      deepFreeze(scratchLobby),
      scratchLobby.hostId,
      { type: 'start_game' },
    ).room;

    const view = sanitizeRoomForPlayer(deepFreeze(scratchRoom), scratchRoom.hostId);
    expect(view.scratchTrade!.myGift).not.toBeNull();
    expect(view.scratchTrade!.myGift?.ownerId).toBeNull();
    expect(view.scratchTrade!.myGift?.ownerName).toBeNull();
    expect(view.scratchTrade!.myScratched).toBe(false);
    expect(view.scratchTrade!.players.every((p) => p.heldGift === null)).toBe(true);
    expect(view.handoff).toBeNull();

    // Scratch g2 and g3 only, then send trade offer g2 -> g3; g4 must not see g2->g3 offer or unscratched gifts
    scratchRoom = dispatchRoomAction(deepFreeze(scratchRoom), g2Id, {
      type: 'mark_scratched',
    }).room;
    scratchRoom = dispatchRoomAction(deepFreeze(scratchRoom), g3Id, {
      type: 'mark_scratched',
    }).room;
    scratchRoom = dispatchRoomAction(deepFreeze(scratchRoom), g2Id, {
      type: 'propose_trade',
      toPlayerId: g3Id,
    }).room;

    const g2View = sanitizeRoomForPlayer(deepFreeze(scratchRoom), g2Id);
    const g3View = sanitizeRoomForPlayer(deepFreeze(scratchRoom), g3Id);
    const g4View = sanitizeRoomForPlayer(deepFreeze(scratchRoom), g4Id);

    expect(g2View.scratchTrade!.outgoingOffer?.toPlayerId).toBe(g3Id);
    expect(g2View.scratchTrade!.incomingOffers).toHaveLength(0);
    expect(g3View.scratchTrade!.incomingOffers).toHaveLength(1);
    expect(g3View.scratchTrade!.incomingOffers[0].fromPlayerId).toBe(g2Id);
    expect(g3View.scratchTrade!.outgoingOffer).toBeNull();

    // Unrelated player g4 sees zero offers and still sees heldGift only for scratched players (with null owner)
    expect(g4View.scratchTrade!.incomingOffers).toHaveLength(0);
    expect(g4View.scratchTrade!.outgoingOffer).toBeNull();
    expect(g4View.scratchTrade!.scratchedCount).toBe(2);
    expect(g4View.scratchTrade!.totalPlayers).toBe(4);
    for (const p of g4View.scratchTrade!.players) {
      if (p.id === g2Id || p.id === g3Id) {
        expect(p.heldGift).not.toBeNull();
        expect(p.heldGift!.ownerId).toBeNull();
        expect(p.heldGift!.ownerName).toBeNull();
      } else {
        expect(p.heldGift).toBeNull();
      }
    }

    const after = sanitizeRoomForPlayer(
      dispatchRoomAction(deepFreeze(scratchRoom), scratchRoom.hostId, {
        type: 'host_reveal',
      }).room,
      g2Id,
    );
    expect(after.scratchTrade!.revealed).toBe(true);
    expect(after.scratchTrade!.myGift?.ownerId).not.toBeNull();
    expect(after.scratchTrade!.myGift?.ownerName).not.toBeNull();
    expect(
      after.scratchTrade!.players.every(
        (p) => p.heldGift !== null && p.heldGift.ownerId !== null && p.heldGift.ownerName !== null,
      ),
    ).toBe(true);
    expect(after.handoff?.receiveFrom?.playerId).not.toBe(g2Id);
    expect(after.handoff?.giveTo?.playerId).not.toBe(g2Id);
  });

  it('routes all 17 RoomActions through dispatchRoomAction and excludes MC-only host views', () => {
    let { room } = createRoomState({
      code: 'DISP',
      hostName: 'MC',
      mode: 'chain_spin',
      hostIsPlaying: false,
      now: 100,
    });
    const p1 = joinRoom(room, { name: 'A', now: 101 });
    room = p1.room;
    const p2 = joinRoom(room, { name: 'B', now: 102 });
    room = p2.room;
    const p3 = joinRoom(room, { name: 'C', now: 103 });
    room = p3.room;
    const p4 = joinRoom(room, { name: 'D', now: 104 });
    room = p4.room;

    // Lobby actions via dispatchRoomAction
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'kick_player', targetPlayerId: p4.player.id },
      105,
    ).room;
    expect(room.players).toHaveLength(4);

    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'update_settings', mode: 'mystery_box', hostIsPlaying: false },
      106,
    ).room;
    expect(room.mode).toBe('mystery_box');

    room = dispatchRoomAction(
      deepFreeze(room),
      p1.player.id,
      { type: 'update_hint', hint: { emoji: '🎁', word: 'Warm' } },
      107,
    ).room;
    expect(room.players.find((p) => p.id === p1.player.id)?.hint).toEqual({
      emoji: '🎁',
      word: 'Warm',
    });

    // start_game with autoFillMissingHints fills missing active player hints (leaving MC host null)
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'start_game', autoFillMissingHints: true },
      108,
    ).room;
    expect(room.phase).toBe('playing');
    expect(room.mysteryBox).not.toBeNull();
    expect(room.updatedAt).toBe(108);

    const mcMbView = sanitizeRoomForPlayer(deepFreeze(room), room.hostId);
    expect(mcMbView.me.isPlaying).toBe(false);
    expect(mcMbView.mysteryBox!.boxes.every((b) => b.isMine === false)).toBe(true);

    // Switch back via Chain Spin full flow through dispatchRoomAction
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'host_act_for_current' },
      109,
    ).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'host_act_for_current' },
      110,
    ).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'host_act_for_current' },
      111,
    ).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'host_act_for_current' },
      112,
    ).room;
    expect(room.phase).toBe('finished');
    expect(sanitizeRoomForPlayer(room, room.hostId).handoff).toBeNull();

    // Play again -> switch to chain_spin -> spin & close_loop
    room = dispatchRoomAction(deepFreeze(room), room.hostId, { type: 'play_again' }, 113).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'update_settings', mode: 'chain_spin' },
      114,
    ).room;
    room = dispatchRoomAction(deepFreeze(room), room.hostId, { type: 'start_game' }, 115).room;
    expect(room.chainSpin).not.toBeNull();

    const playingChainView = sanitizeRoomForPlayer(deepFreeze(room), p1.player.id);
    expect(playingChainView.chainSpin).not.toBeNull();
    expect(playingChainView.mysteryBox).toBeNull();
    expect(playingChainView.scratchTrade).toBeNull();
    expect(playingChainView.handoff).toBeNull();

    room = dispatchRoomAction(
      deepFreeze(room),
      room.chainSpin!.currentSpinnerId,
      { type: 'spin' },
      116,
    ).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'host_spin_for_current' },
      117,
    ).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.chainSpin!.currentSpinnerId,
      { type: 'close_loop' },
      118,
    ).room;
    expect(room.phase).toBe('finished');
    expect(sanitizeRoomForPlayer(room, room.hostId).handoff).toBeNull();
    expect(sanitizeRoomForPlayer(room, p1.player.id).handoff).not.toBeNull();

    // Play again -> add 4th guest -> scratch_trade MC host sanitization
    room = dispatchRoomAction(deepFreeze(room), room.hostId, { type: 'play_again' }, 119).room;
    room = joinRoom(room, { name: 'D', now: 120 }).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'update_settings', mode: 'scratch_trade' },
      121,
    ).room;
    room = dispatchRoomAction(
      deepFreeze(room),
      room.hostId,
      { type: 'start_game', autoFillMissingHints: true },
      122,
    ).room;

    const mcScratchView = sanitizeRoomForPlayer(deepFreeze(room), room.hostId);
    expect(mcScratchView.me.isPlaying).toBe(false);
    expect(mcScratchView.scratchTrade!.myGift).toBeNull();
    expect(mcScratchView.scratchTrade!.totalPlayers).toBe(4);
    expect(mcScratchView.scratchTrade!.players).toHaveLength(4);
    expect(mcScratchView.scratchTrade!.players.every((p) => !p.isHost)).toBe(true);

    expect(() =>
      dispatchRoomAction(room, room.hostId, { type: 'bogus_action' } as never),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT', status: 400 }));

    const backToLobby = dispatchRoomAction(
      deepFreeze(
        dispatchRoomAction(deepFreeze(room), room.hostId, { type: 'host_reveal' }, 123).room,
      ),
      room.hostId,
      { type: 'play_again' },
      124,
    ).room;
    expect(() =>
      dispatchRoomAction(backToLobby, backToLobby.hostId, {
        type: 'start_game',
        autoFillMissingHints: 'yes' as unknown as boolean,
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT', status: 400 }));
  });
});
