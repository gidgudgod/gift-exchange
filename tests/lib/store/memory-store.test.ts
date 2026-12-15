import { describe, expect, it, vi } from 'vitest';
import type { RoomState } from '@/lib/types';
import { MemoryRoomStore } from '@/lib/store/memory-store';
import { RoomStoreError } from '@/lib/store/types';

function makeRoom(code: string, version = 1): RoomState {
  return {
    code,
    roomName: `Room ${code}`,
    mode: 'chain_spin',
    phase: 'lobby',
    version,
    hostId: 'p1',
    hostPin: '1234',
    hostIsPlaying: true,
    pinAttempts: { consecutiveFailures: 0, lockedUntil: null },
    players: [
      {
        id: 'p1',
        name: 'Host',
        secret: 'sec-1',
        isHost: true,
        hint: null,
        joinedAt: 10_000,
      },
    ],
    chainSpin: null,
    mysteryBox: null,
    scratchTrade: null,
    createdAt: 10_000,
    updatedAt: 10_000,
  };
}

describe('MemoryRoomStore', () => {
  it('enforces create collision check, refreshes TTL on mutate, and expires after TTL', async () => {
    let clock = 10_000;
    const store = new MemoryRoomStore({ now: () => clock, sweepIntervalMs: 60_000 });

    expect(await store.create('ABCD', makeRoom('ABCD'), 60)).toBe(true);
    expect(await store.create('ABCD', makeRoom('ABCD'), 60)).toBe(false);

    clock += 50_000;
    await store.mutate('ABCD', 60, (r) => ({ ...r, version: r.version + 1 }));

    clock += 50_000;
    expect((await store.get('ABCD'))?.version).toBe(2);

    clock += 11_000;
    expect(await store.get('ABCD')).toBeNull();

    // Expired room code can be recreated cleanly
    expect(await store.create('ABCD', makeRoom('ABCD', 5), 60)).toBe(true);
    expect((await store.get('ABCD'))?.version).toBe(5);

    await store.delete('ABCD');
    expect(await store.get('ABCD')).toBeNull();

    store.dispose();
  });

  it('serializes 10 concurrent mutate calls with zero lost updates', async () => {
    const store = new MemoryRoomStore();
    await store.create('RACE', makeRoom('RACE', 1), 86400);

    await Promise.all(
      Array.from({ length: 10 }, () =>
        store.mutate('RACE', 86400, async (r) => {
          await new Promise((res) => setTimeout(res, 5));
          return { ...r, version: r.version + 1 };
        }),
      ),
    );

    expect((await store.get('RACE'))?.version).toBe(11);
    await expect(store.mutate('GONE', 60, (r) => r)).rejects.toThrow(RoomStoreError);
    await expect(store.mutate('GONE', 60, (r) => r)).rejects.toMatchObject({
      code: 'ROOM_NOT_FOUND',
    });

    store.dispose();
  });

  it('rejects a failing updater without corrupting state or breaking subsequent queued mutations', async () => {
    const store = new MemoryRoomStore();
    await store.create('ERR1', makeRoom('ERR1', 1), 60);

    const first = store.mutate('ERR1', 60, async (r) => {
      await new Promise((res) => setTimeout(res, 5));
      r.roomName = 'MutatedBeforeFailure';
      throw new Error('updater failed');
    });
    const second = store.mutate('ERR1', 60, (r) => ({
      ...r,
      version: r.version + 1,
    }));

    await expect(first).rejects.toThrow('updater failed');
    await expect(second).resolves.toMatchObject({
      version: 2,
      roomName: 'Room ERR1',
    });
    expect((await store.get('ERR1'))?.version).toBe(2);
    expect((await store.get('ERR1'))?.roomName).toBe('Room ERR1');

    store.dispose();
  });

  it('clones stored state on read/write and sweeps expired rooms via background timer', async () => {
    vi.useFakeTimers();
    try {
      let clock = 1_000;
      const store = new MemoryRoomStore({ now: () => clock, sweepIntervalMs: 5_000 });
      const input = makeRoom('CLNE', 1);

      await store.create('CLNE', input, 10);
      input.roomName = 'TamperedExternal';

      const fetched = await store.get('CLNE');
      expect(fetched?.roomName).toBe('Room CLNE');
      if (fetched) {
        fetched.roomName = 'TamperedFetched';
      }
      expect((await store.get('CLNE'))?.roomName).toBe('Room CLNE');

      clock += 15_000;
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await store.get('CLNE')).toBeNull();

      store.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
