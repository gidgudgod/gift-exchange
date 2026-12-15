import { describe, expect, it } from 'vitest';
import { GIFT_EMOJIS, HINT_PRESETS } from '@/lib/content';
import type { RoomState } from '@/lib/types';
import { RoomActionError } from '@/lib/game/errors';
import { createRoomState, joinRoom } from '@/lib/game/lobby';
import { dispatchRoomAction } from '@/lib/game/dispatch';
import {
  TRADE_BLOCKED_NOTICE,
  applyScratchTradeAction,
  generateDerangement,
  getScratchTradeHandoff,
  startScratchTrade,
} from '@/lib/game/scratch-trade';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeScratchLobby(
  playerCount: number,
  options?: { hostIsPlaying?: boolean },
): RoomState {
  const hostIsPlaying = options?.hostIsPlaying ?? true;
  let { room } = createRoomState({
    code: 'SCRT',
    hostName: 'Host',
    mode: 'scratch_trade',
    hostIsPlaying,
    hostHint: hostIsPlaying ? { emoji: GIFT_EMOJIS[0], word: HINT_PRESETS[0] } : null,
    now: 1_000,
  });

  const guestCount = hostIsPlaying ? playerCount - 1 : playerCount;
  for (let i = 1; i <= guestCount; i++) {
    room = joinRoom(room, {
      name: `P${i}`,
      hint: {
        emoji: GIFT_EMOJIS[i % GIFT_EMOJIS.length],
        word: HINT_PRESETS[i % HINT_PRESETS.length],
      },
      now: 1_000 + i,
    }).room;
  }

  return room;
}

function makePlayingScratchRoom(
  playerCount: number,
  options?: { hostIsPlaying?: boolean; rng?: (max: number) => number },
): RoomState {
  const lobby = makeScratchLobby(playerCount, options);
  if (options?.rng) {
    const scratchTrade = startScratchTrade(lobby, options.rng);
    return {
      ...lobby,
      phase: 'playing',
      version: lobby.version + 1,
      scratchTrade,
    };
  }
  return dispatchRoomAction(deepFreeze(lobby), lobby.hostId, { type: 'start_game' }, 2_000).room;
}

function scratchAllActivePlayers(room: RoomState, nowStart = 3_000): RoomState {
  let next = room;
  const activeIds = Object.keys(next.scratchTrade!.holdings);
  activeIds.forEach((id, idx) => {
    next = applyScratchTradeAction(
      deepFreeze(next),
      id,
      { type: 'mark_scratched' },
      nowStart + idx,
    ).room;
  });
  return next;
}

describe('Scratch & Trade engine', () => {
  it('samples uniformly random derangements with zero self-gifts including both 2-cycles and 4-cycles for N=4', () => {
    expect(() => generateDerangement(['only-one'])).toThrowError(
      expect.objectContaining({ code: 'MIN_PLAYERS_NOT_MET' }),
    );
    expect(() => generateDerangement(['a', 'a'])).toThrowError(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    );

    const ids = ['a', 'b', 'c', 'd'];
    let saw2 = false;
    let saw4 = false;
    for (let i = 0; i < 200; i++) {
      const m = generateDerangement(ids);
      expect(new Set(Object.values(m)).size).toBe(4);
      for (const id of ids) {
        expect(m[id]).not.toBe(id);
      }
      if (m[m.a] === 'a') saw2 = true;
      else saw4 = true;
    }
    expect(saw2 && saw4).toBe(true);

    // Deterministic fallback cyclic shift still returns a valid derangement
    const fallback = generateDerangement(ids, () => 0);
    expect(new Set(Object.values(fallback)).size).toBe(4);
    for (const id of ids) {
      expect(fallback[id]).not.toBe(id);
    }
  });

  it('validates startup minimum players & missing hints and allows proposing self-violating swaps (anti-probing) while neutrally clearing on Accept', () => {
    const threePlayers = makeScratchLobby(3);
    expect(() => startScratchTrade(threePlayers)).toThrowError(
      expect.objectContaining({ code: 'MIN_PLAYERS_NOT_MET' }),
    );

    let missingHintLobby = createRoomState({
      code: 'MISS',
      hostName: 'Host',
      mode: 'chain_spin',
    }).room;
    missingHintLobby = joinRoom(missingHintLobby, { name: 'P1' }).room;
    missingHintLobby = joinRoom(missingHintLobby, { name: 'P2' }).room;
    missingHintLobby = joinRoom(missingHintLobby, { name: 'P3' }).room;
    expect(() =>
      startScratchTrade({ ...missingHintLobby, mode: 'scratch_trade' }),
    ).toThrowError(expect.objectContaining({ code: 'MISSING_HINTS' }));

    let room = makePlayingScratchRoom(4);
    const st = room.scratchTrade!;
    const activeIds = Object.keys(st.holdings);
    expect(activeIds).toHaveLength(4);
    for (const id of activeIds) {
      expect(st.gifts[st.holdings[id]].ownerId).not.toBe(id);
      expect(st.scratchedBy[id]).toBe(false);
      expect(st.readyBy[id]).toBe(false);
    }
    expect(getScratchTradeHandoff(room, activeIds[0])).toBeNull();

    // Unscratched players cannot mark ready or propose/receive trades
    expect(() =>
      applyScratchTradeAction(room, activeIds[0], { type: 'set_ready', ready: true }),
    ).toThrow(RoomActionError);
    expect(() =>
      applyScratchTradeAction(room, activeIds[0], { type: 'set_ready', ready: true }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));
    expect(() =>
      applyScratchTradeAction(room, activeIds[0], {
        type: 'propose_trade',
        toPlayerId: activeIds[1],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    // Scratch one player only, then reject trading with an unscratched target or self
    room = applyScratchTradeAction(deepFreeze(room), activeIds[0], { type: 'mark_scratched' }).room;
    expect(() =>
      applyScratchTradeAction(room, activeIds[0], {
        type: 'propose_trade',
        toPlayerId: activeIds[0],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));
    expect(() =>
      applyScratchTradeAction(room, activeIds[0], {
        type: 'propose_trade',
        toPlayerId: activeIds[1],
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    // Scratch all remaining players
    room = scratchAllActivePlayers(room);

    // Pick aId and bId = owner of gift held by aId (self-violating swap!)
    const aId = activeIds[0];
    const beforeA = room.scratchTrade!.holdings[aId];
    const bId = room.scratchTrade!.gifts[beforeA].ownerId;
    const beforeB = room.scratchTrade!.holdings[bId];
    const otherId = activeIds.find((id) => id !== aId && id !== bId)!;

    // Sender can propose to otherId, then replace outgoing offer by proposing to bId (no owner check!)
    room = applyScratchTradeAction(
      deepFreeze(room),
      aId,
      { type: 'propose_trade', toPlayerId: otherId },
      4_000,
    ).room;
    expect(room.scratchTrade!.offers).toHaveLength(1);
    expect(room.scratchTrade!.offers[0].toPlayerId).toBe(otherId);

    room = applyScratchTradeAction(
      deepFreeze(room),
      aId,
      { type: 'propose_trade', toPlayerId: bId },
      4_001,
    ).room;
    expect(room.scratchTrade!.offers).toHaveLength(1);
    expect(room.scratchTrade!.offers[0].toPlayerId).toBe(bId);

    // Non-recipient cannot respond; non-sender cannot cancel
    const offerId = room.scratchTrade!.offers[0].id;
    expect(() =>
      applyScratchTradeAction(room, otherId, {
        type: 'respond_trade',
        offerId,
        decision: 'accept',
      }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));
    expect(() =>
      applyScratchTradeAction(room, bId, { type: 'cancel_trade', offerId }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));

    // Accepting self-violating swap clears the offer and returns neutral notice without swapping
    const versionBefore = room.version;
    const res = applyScratchTradeAction(
      deepFreeze(room),
      bId,
      { type: 'respond_trade', offerId, decision: 'accept' },
      5_000,
    );
    expect(res.notice).toBe(TRADE_BLOCKED_NOTICE);
    expect(res.notice).toBe("That swap can't be completed — try trading with someone else!");
    expect(res.room.scratchTrade!.offers).toHaveLength(0);
    expect(res.room.scratchTrade!.holdings[aId]).toBe(beforeA);
    expect(res.room.scratchTrade!.holdings[bId]).toBe(beforeB);
    expect(res.room.version).toBe(versionBefore + 1);
    expect(res.room.updatedAt).toBe(5_000);
  });

  it('executes valid swap atomically, clears all offers touching either player, resets Ready flags, and reveals cleanly', () => {
    let room = scratchAllActivePlayers(makePlayingScratchRoom(4));
    const st = room.scratchTrade!;
    const activeIds = Object.keys(st.holdings);

    // Find a valid pair (aId, bId) where ownerA !== bId and ownerB !== aId
    let aId = '';
    let bId = '';
    outer: for (const candA of activeIds) {
      for (const candB of activeIds) {
        if (candA === candB) continue;
        const ownerA = st.gifts[st.holdings[candA]].ownerId;
        const ownerB = st.gifts[st.holdings[candB]].ownerId;
        if (ownerA !== candB && ownerB !== candA) {
          aId = candA;
          bId = candB;
          break outer;
        }
      }
    }
    expect(aId).not.toBe('');
    expect(bId).not.toBe('');

    const [cId, dId] = activeIds.filter((id) => id !== aId && id !== bId);

    // Mark aId and bId ready; add an offer touching aId (cId -> aId) plus the offer aId -> bId
    room = applyScratchTradeAction(deepFreeze(room), aId, { type: 'set_ready', ready: true }).room;
    room = applyScratchTradeAction(deepFreeze(room), bId, { type: 'set_ready', ready: true }).room;
    room = applyScratchTradeAction(deepFreeze(room), cId, {
      type: 'propose_trade',
      toPlayerId: aId,
    }).room;
    room = applyScratchTradeAction(deepFreeze(room), aId, {
      type: 'propose_trade',
      toPlayerId: bId,
    }).room;
    expect(room.scratchTrade!.offers).toHaveLength(2);

    const prevA = room.scratchTrade!.holdings[aId];
    const prevB = room.scratchTrade!.holdings[bId];
    const offerId = room.scratchTrade!.offers.find(
      (o) => o.fromPlayerId === aId && o.toPlayerId === bId,
    )!.id;

    const res = applyScratchTradeAction(
      deepFreeze(room),
      bId,
      { type: 'respond_trade', offerId, decision: 'accept' },
      6_000,
    );
    expect(res.notice).toBeUndefined();
    expect(res.room.scratchTrade!.holdings[aId]).toBe(prevB);
    expect(res.room.scratchTrade!.holdings[bId]).toBe(prevA);
    expect(res.room.scratchTrade!.offers).toHaveLength(0);
    expect(res.room.scratchTrade!.readyBy[aId]).toBe(false);
    expect(res.room.scratchTrade!.readyBy[bId]).toBe(false);
    expect(res.room.updatedAt).toBe(6_000);

    // Unrelated offers (not touching aId or bId) survive a swap, and decline/cancel work cleanly
    let roomWithUnrelated = applyScratchTradeAction(deepFreeze(res.room), cId, {
      type: 'propose_trade',
      toPlayerId: dId,
    }).room;
    roomWithUnrelated = applyScratchTradeAction(deepFreeze(roomWithUnrelated), aId, {
      type: 'propose_trade',
      toPlayerId: bId,
    }).room;
    const abOfferId = roomWithUnrelated.scratchTrade!.offers.find(
      (o) => o.fromPlayerId === aId && o.toPlayerId === bId,
    )!.id;
    const declined = applyScratchTradeAction(deepFreeze(roomWithUnrelated), bId, {
      type: 'respond_trade',
      offerId: abOfferId,
      decision: 'decline',
    }).room;
    expect(declined.scratchTrade!.offers).toHaveLength(1);
    expect(declined.scratchTrade!.offers[0].fromPlayerId).toBe(cId);

    const cancelled = applyScratchTradeAction(
      deepFreeze(declined),
      cId,
      { type: 'cancel_trade', offerId: declined.scratchTrade!.offers[0].id },
    ).room;
    expect(cancelled.scratchTrade!.offers).toHaveLength(0);

    // Non-host cannot reveal
    expect(() =>
      dispatchRoomAction(cancelled, bId, { type: 'host_reveal' }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));

    // Re-add an offer to verify host_reveal clears pending offers
    const withPending = applyScratchTradeAction(deepFreeze(cancelled), dId, {
      type: 'propose_trade',
      toPlayerId: cId,
    }).room;
    const revealed = dispatchRoomAction(
      deepFreeze(withPending),
      withPending.hostId,
      { type: 'host_reveal' },
      7_000,
    ).room;
    expect(revealed.phase).toBe('finished');
    expect(revealed.scratchTrade!.revealed).toBe(true);
    expect(revealed.scratchTrade!.offers).toHaveLength(0);
    expect(revealed.updatedAt).toBe(7_000);

    for (const id of activeIds) {
      const handoff = getScratchTradeHandoff(revealed, id);
      expect(handoff).not.toBeNull();
      expect(handoff?.receiveFrom?.playerId).not.toBe(id);
      expect(handoff?.receiveFrom?.hint).not.toBeNull();
      expect(handoff?.giveTo?.playerId).not.toBe(id);
      const heldGift = revealed.scratchTrade!.gifts[revealed.scratchTrade!.holdings[id]];
      expect(handoff?.receiveFrom?.playerId).toBe(heldGift.ownerId);
      expect(handoff?.receiveFrom?.hint).toEqual({
        emoji: heldGift.emoji,
        word: heldGift.hint,
      });
    }

    // Post-reveal actions reject cleanly
    expect(() =>
      applyScratchTradeAction(revealed, aId, { type: 'mark_scratched' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_PHASE' }));

    // Play again returns everyone to lobby
    const reset = dispatchRoomAction(
      deepFreeze(revealed),
      revealed.hostId,
      { type: 'play_again' },
      8_000,
    ).room;
    expect(reset.phase).toBe('lobby');
    expect(reset.scratchTrade).toBeNull();
    expect(reset.players).toHaveLength(4);
  });

  it('excludes MC-only host from active Scratch & Trade play while allowing host_reveal', () => {
    let mcRoom = makePlayingScratchRoom(4, { hostIsPlaying: false });
    expect(Object.keys(mcRoom.scratchTrade!.holdings)).toHaveLength(4);
    expect(mcRoom.scratchTrade!.holdings[mcRoom.hostId]).toBeUndefined();

    expect(() =>
      applyScratchTradeAction(mcRoom, mcRoom.hostId, { type: 'mark_scratched' }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));

    expect(() =>
      applyScratchTradeAction(mcRoom, 'unknown-session', { type: 'mark_scratched' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SESSION', status: 403 }));

    mcRoom = dispatchRoomAction(deepFreeze(mcRoom), mcRoom.hostId, { type: 'host_reveal' }).room;
    expect(mcRoom.phase).toBe('finished');
    expect(getScratchTradeHandoff(mcRoom, mcRoom.hostId)).toBeNull();

    for (const guest of mcRoom.players.filter((p) => !p.isHost)) {
      const handoff = getScratchTradeHandoff(mcRoom, guest.id);
      expect(handoff?.receiveFrom?.playerId).not.toBe(guest.id);
      expect(handoff?.giveTo?.playerId).not.toBe(guest.id);
    }
  });
});
