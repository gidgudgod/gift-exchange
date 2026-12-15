import { describe, expect, it } from 'vitest';
import { GIFT_EMOJIS, HINT_PRESETS } from '@/lib/content';
import type { RoomState } from '@/lib/types';
import { RoomActionError } from '@/lib/game/errors';
import { createRoomState, joinRoom } from '@/lib/game/lobby';
import {
  applyMysteryBoxAction,
  getMysteryBoxHandoff,
  getValidGoldenSwapTargets,
  startMysteryBox,
} from '@/lib/game/mystery-box';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeMysteryRoom(
  playerCount: number,
  options?: { hostIsPlaying?: boolean; rng?: (max: number) => number },
): RoomState {
  const hostIsPlaying = options?.hostIsPlaying ?? true;
  let { room } = createRoomState({
    code: 'MBOX',
    hostName: 'Host',
    mode: 'mystery_box',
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

  const mysteryBox = startMysteryBox(room, options?.rng);
  return {
    ...room,
    phase: 'playing',
    version: room.version + 1,
    mysteryBox,
  };
}

describe('Mystery Box Pick engine', () => {
  it('validates startup, shuffles boxes and turn order, and blocks picking own box on turns T_1..T_{N-1}', () => {
    const missingHintRoom = createRoomState({
      code: 'NOHN',
      hostName: 'Host',
      mode: 'chain_spin',
    }).room;
    const twoPlayers = joinRoom(missingHintRoom, { name: 'P2' }).room;
    expect(() => startMysteryBox(twoPlayers)).toThrowError(
      expect.objectContaining({ code: 'MIN_PLAYERS_NOT_MET' }),
    );
    const threeNoHint = joinRoom(twoPlayers, { name: 'P3' }).room;
    expect(() => startMysteryBox({ ...threeNoHint, mode: 'mystery_box' })).toThrowError(
      expect.objectContaining({ code: 'MISSING_HINTS' }),
    );

    const room = makeMysteryRoom(4, { rng: () => 0 });
    expect(room.mysteryBox!.boxes).toHaveLength(4);
    expect(room.mysteryBox!.turnOrder).toHaveLength(4);
    expect(room.mysteryBox!.stage).toBe('picking');
    expect(room.mysteryBox!.currentTurnIndex).toBe(0);
    expect(getMysteryBoxHandoff(room, room.players[0].id)).toBeNull();

    const first = room.mysteryBox!.turnOrder[0];
    const second = room.mysteryBox!.turnOrder[1];
    const ownBox = room.mysteryBox!.boxes.find((b) => b.ownerId === first)!;
    const otherBox = room.mysteryBox!.boxes.find((b) => b.ownerId !== first)!;

    expect(() =>
      applyMysteryBoxAction(room, first, { type: 'pick_box', boxId: ownBox.boxId }),
    ).toThrow(RoomActionError);
    expect(() =>
      applyMysteryBoxAction(room, first, { type: 'pick_box', boxId: ownBox.boxId }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    // Out-of-turn and invalid box picks fail cleanly.
    expect(() =>
      applyMysteryBoxAction(room, second, { type: 'pick_box', boxId: otherBox.boxId }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));
    expect(() =>
      applyMysteryBoxAction(room, first, { type: 'pick_box', boxId: 'missing-box' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));
    expect(() =>
      applyMysteryBoxAction(room, 'bad-session', { type: 'pick_box', boxId: otherBox.boxId }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SESSION', status: 403 }));
    expect(() =>
      applyMysteryBoxAction(room, first, { type: 'golden_swap', decision: 'keep' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_PHASE' }));
  });

  it('handles N=3 mandatory Golden Swap on self-box and 0-target Keep on non-self box', () => {
    // Case A: T_1 picks T_2, T_2 picks T_1, T_3 opens T_3 -> mandatory swap
    let roomA = makeMysteryRoom(3);
    const [t1, t2, t3] = roomA.mysteryBox!.turnOrder;
    const boxOwnedBy = (ownerId: string, state: RoomState) =>
      state.mysteryBox!.boxes.find((b) => b.ownerId === ownerId)!;

    roomA = applyMysteryBoxAction(
      deepFreeze(roomA),
      t1,
      { type: 'pick_box', boxId: boxOwnedBy(t2, roomA).boxId },
      undefined,
      2_000,
    );
    expect(() =>
      applyMysteryBoxAction(roomA, t2, { type: 'pick_box', boxId: boxOwnedBy(t2, roomA).boxId }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    roomA = applyMysteryBoxAction(
      deepFreeze(roomA),
      t2,
      { type: 'pick_box', boxId: boxOwnedBy(t1, roomA).boxId },
      undefined,
      2_001,
    );
    // T_3 can open their own remaining box on the final turn.
    const t3SelfBox = boxOwnedBy(t3, roomA);
    roomA = applyMysteryBoxAction(
      deepFreeze(roomA),
      t3,
      { type: 'pick_box', boxId: t3SelfBox.boxId },
      undefined,
      2_002,
    );

    expect(roomA.mysteryBox!.stage).toBe('golden_swap');
    expect(roomA.mysteryBox!.currentTurnIndex).toBe(2);
    expect(roomA.mysteryBox!.lastEvent).toEqual({
      type: 'unwrapped',
      actorId: t3,
      boxId: t3SelfBox.boxId,
      emoji: t3SelfBox.emoji,
      hint: t3SelfBox.hint,
      ownerId: t3,
    });
    expect(getValidGoldenSwapTargets(roomA.mysteryBox!).sort()).toEqual([t1, t2].sort());

    expect(() =>
      applyMysteryBoxAction(roomA, t3, { type: 'golden_swap', decision: 'keep' }),
    ).toThrow(RoomActionError);
    expect(() =>
      applyMysteryBoxAction(roomA, t1, {
        type: 'golden_swap',
        decision: 'swap',
        targetPlayerId: t2,
      }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));
    expect(() =>
      applyMysteryBoxAction(roomA, t3, {
        type: 'golden_swap',
        decision: 'swap',
        targetPlayerId: t3,
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    const t1HeldBox = roomA.mysteryBox!.boxes.find((b) => b.claimedById === t1)!;
    roomA = applyMysteryBoxAction(
      deepFreeze(roomA),
      t3,
      { type: 'golden_swap', decision: 'swap', targetPlayerId: t1 },
      undefined,
      2_003,
    );
    expect(roomA.phase).toBe('finished');
    expect(roomA.mysteryBox!.stage).toBe('finished');
    expect(roomA.updatedAt).toBe(2_003);
    expect(roomA.mysteryBox!.lastEvent).toEqual({
      type: 'swapped',
      actorId: t3,
      boxId: t1HeldBox.boxId,
      emoji: t1HeldBox.emoji,
      hint: t1HeldBox.hint,
      ownerId: t1HeldBox.ownerId,
      targetPlayerId: t1,
    });
    expect(roomA.mysteryBox!.boxes.every((b) => b.claimedById !== b.ownerId)).toBe(true);
    expect(getMysteryBoxHandoff(roomA, t3)).toEqual({
      receiveFrom: {
        playerId: t2,
        name: roomA.players.find((p) => p.id === t2)!.name,
        hint: { emoji: t1HeldBox.emoji, word: t1HeldBox.hint },
      },
      giveTo: {
        playerId: t1,
        name: roomA.players.find((p) => p.id === t1)!.name,
      },
    });

    // Case B: T_1 picks T_2, T_2 picks T_3, T_3 opens T_1 -> 0 valid swaps -> Keep succeeds
    let roomB = makeMysteryRoom(3);
    const [b1, b2, b3] = roomB.mysteryBox!.turnOrder;
    roomB = applyMysteryBoxAction(deepFreeze(roomB), b1, {
      type: 'pick_box',
      boxId: boxOwnedBy(b2, roomB).boxId,
    });
    roomB = applyMysteryBoxAction(deepFreeze(roomB), b2, {
      type: 'pick_box',
      boxId: boxOwnedBy(b3, roomB).boxId,
    });
    const b1Box = boxOwnedBy(b1, roomB);
    roomB = applyMysteryBoxAction(deepFreeze(roomB), b3, {
      type: 'pick_box',
      boxId: b1Box.boxId,
    });

    expect(roomB.mysteryBox!.stage).toBe('golden_swap');
    expect(getValidGoldenSwapTargets(roomB.mysteryBox!)).toEqual([]);

    roomB = applyMysteryBoxAction(deepFreeze(roomB), b3, {
      type: 'golden_swap',
      decision: 'keep',
    });
    expect(roomB.phase).toBe('finished');
    expect(roomB.mysteryBox!.stage).toBe('finished');
    expect(roomB.mysteryBox!.lastEvent).toEqual({
      type: 'kept',
      actorId: b3,
      boxId: b1Box.boxId,
      emoji: b1Box.emoji,
      hint: b1Box.hint,
      ownerId: b1,
    });
    expect(getMysteryBoxHandoff(roomB, b3)?.receiveFrom?.playerId).toBe(b1);
    expect(getMysteryBoxHandoff(roomB, b3)?.receiveFrom?.hint).toEqual({
      emoji: b1Box.emoji,
      word: b1Box.hint,
    });

    // N=4 optional Golden Swap allows both Keep and Swap when T_4 opens a non-self box
    let room4 = makeMysteryRoom(4);
    const [p1, p2, p3, p4] = room4.mysteryBox!.turnOrder;
    room4 = applyMysteryBoxAction(room4, p1, {
      type: 'pick_box',
      boxId: boxOwnedBy(p2, room4).boxId,
    });
    room4 = applyMysteryBoxAction(room4, p2, {
      type: 'pick_box',
      boxId: boxOwnedBy(p3, room4).boxId,
    });
    room4 = applyMysteryBoxAction(room4, p3, {
      type: 'pick_box',
      boxId: boxOwnedBy(p4, room4).boxId,
    });
    room4 = applyMysteryBoxAction(room4, p4, {
      type: 'pick_box',
      boxId: boxOwnedBy(p1, room4).boxId,
    });
    expect(getValidGoldenSwapTargets(room4.mysteryBox!)).toEqual([p2]);
    const kept4 = applyMysteryBoxAction(deepFreeze(room4), p4, {
      type: 'golden_swap',
      decision: 'keep',
    });
    expect(kept4.phase).toBe('finished');
    expect(kept4.mysteryBox!.boxes.every((b) => b.claimedById !== b.ownerId)).toBe(true);
    const swapped4 = applyMysteryBoxAction(deepFreeze(room4), p4, {
      type: 'golden_swap',
      decision: 'swap',
      targetPlayerId: p2,
    });
    expect(swapped4.phase).toBe('finished');
    expect(swapped4.mysteryBox!.boxes.every((b) => b.claimedById !== b.ownerId)).toBe(true);
    expect(() =>
      applyMysteryBoxAction(swapped4, swapped4.hostId, { type: 'host_act_for_current' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_PHASE' }));
  });

  it('guarantees >= 1 valid Golden Swap target for N>=4 and completes via host_act_for_current', () => {
    for (let trial = 0; trial < 20; trial++) {
      let room = makeMysteryRoom(5);
      for (let i = 0; i < 5; i++) {
        room = applyMysteryBoxAction(deepFreeze(room), room.hostId, {
          type: 'host_act_for_current',
        });
      }
      expect(room.mysteryBox!.stage).toBe('golden_swap');
      expect(getValidGoldenSwapTargets(room.mysteryBox!).length).toBeGreaterThanOrEqual(1);

      const openedOrders = room.mysteryBox!.boxes
        .map((b) => b.openedOrder)
        .sort((a, b) => (a ?? 0) - (b ?? 0));
      expect(openedOrders).toEqual([1, 2, 3, 4, 5]);

      room = applyMysteryBoxAction(deepFreeze(room), room.hostId, {
        type: 'host_act_for_current',
      });
      expect(room.phase).toBe('finished');
      expect(room.mysteryBox!.stage).toBe('finished');
      expect(room.mysteryBox!.boxes.every((b) => b.claimedById !== b.ownerId)).toBe(true);
    }

    // MC-only host rescue and handoff exclusion
    let mcRoom = makeMysteryRoom(4, { hostIsPlaying: false });
    expect(mcRoom.mysteryBox!.boxes).toHaveLength(4);
    expect(mcRoom.mysteryBox!.turnOrder).not.toContain(mcRoom.hostId);
    const nonHost = mcRoom.players.find((p) => p.id !== mcRoom.hostId)!;
    expect(() =>
      applyMysteryBoxAction(mcRoom, nonHost.id, { type: 'host_act_for_current' }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));

    for (let i = 0; i < 5; i++) {
      mcRoom = applyMysteryBoxAction(deepFreeze(mcRoom), mcRoom.hostId, {
        type: 'host_act_for_current',
      });
    }
    expect(mcRoom.phase).toBe('finished');
    expect(getMysteryBoxHandoff(mcRoom, mcRoom.hostId)).toBeNull();
    for (const guest of mcRoom.players.filter((p) => p.id !== mcRoom.hostId)) {
      const handoff = getMysteryBoxHandoff(mcRoom, guest.id);
      expect(handoff?.receiveFrom?.playerId).not.toBe(guest.id);
      expect(handoff?.giveTo?.playerId).not.toBe(guest.id);
    }
  });
});
