import { describe, expect, it } from 'vitest';
import type { RoomState } from '@/lib/types';
import { RoomActionError } from '@/lib/game/errors';
import { createRoomState, joinRoom } from '@/lib/game/lobby';
import {
  applyChainSpinAction,
  getChainSpinHandoff,
  startChainSpin,
} from '@/lib/game/chain-spin';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function makeChainRoom(
  playerCount: number,
  options?: { hostIsPlaying?: boolean; rng?: (max: number) => number },
): RoomState {
  const hostIsPlaying = options?.hostIsPlaying ?? true;
  let { room } = createRoomState({
    code: 'SPIN',
    hostName: 'Host',
    mode: 'chain_spin',
    hostIsPlaying,
    now: 1_000,
  });

  const guestCount = hostIsPlaying ? playerCount - 1 : playerCount;
  for (let i = 1; i <= guestCount; i++) {
    room = joinRoom(room, { name: `P${i}`, now: 1_000 + i }).room;
  }

  const chainSpin = startChainSpin(room, options?.rng);
  return {
    ...room,
    phase: 'playing',
    version: room.version + 1,
    chainSpin,
  };
}

describe('Chain Spin engine', () => {
  it('builds one unbroken single-loop cycle with zero self-gifts for N=3 and N=8', () => {
    for (const n of [3, 8]) {
      let room = makeChainRoom(n);
      expect(getChainSpinHandoff(room, room.players[0].id)).toBeNull();

      for (let i = 0; i < n - 1; i++) {
        const expectedSpinner = room.chainSpin!.currentSpinnerId;
        room = applyChainSpinAction(
          deepFreeze(room),
          expectedSpinner,
          { type: 'spin' },
          undefined,
          2_000 + i,
        );
        expect(room.chainSpin!.lastSpin).toMatchObject({
          spinnerId: expectedSpinner,
          selectedId: room.chainSpin!.currentSpinnerId,
          spinId: i + 1,
        });
        expect(room.chainSpin!.loopClosed).toBe(false);
        expect(room.phase).toBe('playing');
      }

      expect(room.chainSpin!.unvisitedIds).toHaveLength(0);
      room = applyChainSpinAction(
        deepFreeze(room),
        room.chainSpin!.currentSpinnerId,
        { type: 'close_loop' },
        undefined,
        9_000,
      );

      expect(room.phase).toBe('finished');
      expect(room.chainSpin!.loopClosed).toBe(true);
      expect(room.updatedAt).toBe(9_000);
      expect(room.chainSpin!.chain).toHaveLength(n);
      expect(new Set(room.chainSpin!.chain.map((l) => l.giverId)).size).toBe(n);
      expect(new Set(room.chainSpin!.chain.map((l) => l.receiverId)).size).toBe(n);
      for (const l of room.chainSpin!.chain) {
        expect(l.giverId).not.toBe(l.receiverId);
      }

      // Verify all N links form a single connected cycle of length N (no sub-cycles).
      const giveMap = new Map(room.chainSpin!.chain.map((l) => [l.giverId, l.receiverId]));
      const startId = room.players[0].id;
      const visited = new Set<string>();
      let cursor = startId;
      for (let step = 0; step < n; step++) {
        visited.add(cursor);
        cursor = giveMap.get(cursor)!;
      }
      expect(visited.size).toBe(n);
      expect(cursor).toBe(startId);

      for (const player of room.players) {
        const handoff = getChainSpinHandoff(room, player.id);
        expect(handoff).not.toBeNull();
        expect(handoff?.receiveFrom?.playerId).not.toBe(player.id);
        expect(handoff?.receiveFrom?.hint).toBeNull();
        expect(handoff?.giveTo?.playerId).not.toBe(player.id);
        expect(giveMap.get(player.id)).toBe(handoff?.giveTo?.playerId);
        expect(giveMap.get(handoff!.receiveFrom!.playerId)).toBe(player.id);
      }
    }
  });

  it('rejects out-of-turn spins, invalid phases/moves, and enforces minimum players', () => {
    const smallRoom = createRoomState({
      code: 'SMAL',
      hostName: 'Host',
      mode: 'chain_spin',
    }).room;
    const twoPlayers = joinRoom(smallRoom, { name: 'P2' }).room;
    expect(() => startChainSpin(twoPlayers)).toThrowError(
      expect.objectContaining({ code: 'MIN_PLAYERS_NOT_MET' }),
    );

    const lobbyRoom = joinRoom(twoPlayers, { name: 'P3' }).room;
    expect(() => applyChainSpinAction(lobbyRoom, lobbyRoom.hostId, { type: 'spin' })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PHASE' }),
    );

    let room = makeChainRoom(3);
    expect(() =>
      applyChainSpinAction(room, 'unknown-player', { type: 'spin' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_SESSION', status: 403 }));

    expect(() =>
      applyChainSpinAction(room, room.chainSpin!.unvisitedIds[0], { type: 'spin' }),
    ).toThrow(RoomActionError);
    expect(() =>
      applyChainSpinAction(room, room.chainSpin!.unvisitedIds[0], { type: 'spin' }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));

    expect(() =>
      applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, { type: 'close_loop' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    const nonHost = room.players.find((p) => p.id !== room.hostId)!;
    expect(() =>
      applyChainSpinAction(room, nonHost.id, { type: 'host_spin_for_current' }),
    ).toThrowError(expect.objectContaining({ code: 'FORBIDDEN' }));

    room = applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, { type: 'spin' });
    room = applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, { type: 'spin' });
    expect(() =>
      applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, { type: 'spin' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_MOVE' }));

    const finished = applyChainSpinAction(room, room.chainSpin!.currentSpinnerId, {
      type: 'close_loop',
    });
    expect(() =>
      applyChainSpinAction(finished, finished.hostId, { type: 'host_spin_for_current' }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_PHASE' }));
  });

  it('supports host_spin_for_current through loop closure and excludes MC-only host', () => {
    let room = makeChainRoom(3);
    for (let i = 0; i < 3; i++) {
      room = applyChainSpinAction(deepFreeze(room), room.hostId, { type: 'host_spin_for_current' });
    }
    expect(room.phase).toBe('finished');
    expect(room.chainSpin!.loopClosed).toBe(true);
    expect(room.chainSpin!.chain).toHaveLength(3);

    let mcRoom = makeChainRoom(3, { hostIsPlaying: false, rng: () => 0 });
    expect(mcRoom.chainSpin!.startPlayerId).not.toBe(mcRoom.hostId);
    expect(mcRoom.chainSpin!.unvisitedIds).not.toContain(mcRoom.hostId);

    // MC-only host cannot call regular spin directly, only host_spin_for_current.
    expect(() => applyChainSpinAction(mcRoom, mcRoom.hostId, { type: 'spin' })).toThrowError(
      expect.objectContaining({ code: 'FORBIDDEN' }),
    );

    for (let i = 0; i < 3; i++) {
      const spinnerBefore = mcRoom.chainSpin!.currentSpinnerId;
      mcRoom = applyChainSpinAction(deepFreeze(mcRoom), mcRoom.hostId, {
        type: 'host_spin_for_current',
      });
      if (i < 2) {
        expect(mcRoom.chainSpin!.lastSpin?.spinnerId).toBe(spinnerBefore);
      }
    }

    expect(mcRoom.phase).toBe('finished');
    expect(mcRoom.chainSpin!.chain).toHaveLength(3);
    expect(getChainSpinHandoff(mcRoom, mcRoom.hostId)).toBeNull();

    for (const guest of mcRoom.players.filter((p) => p.id !== mcRoom.hostId)) {
      const handoff = getChainSpinHandoff(mcRoom, guest.id);
      expect(handoff?.receiveFrom?.playerId).not.toBe(guest.id);
      expect(handoff?.giveTo?.playerId).not.toBe(guest.id);
    }
  });
});
