import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoomState } from '@/lib/types';
import {
  getRoomStore,
  getRoomTtlSeconds,
  resetRoomStoreForTests,
} from '@/lib/store/index';
import { MemoryRoomStore } from '@/lib/store/memory-store';
import { RedisRoomStore } from '@/lib/store/redis-store';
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

describe('RedisRoomStore and store factory', () => {
  const originalEnv = {
    REDIS_REST_URL: process.env.REDIS_REST_URL,
    REDIS_REST_TOKEN: process.env.REDIS_REST_TOKEN,
    ROOM_TTL_SECONDS: process.env.ROOM_TTL_SECONDS,
  };

  afterEach(() => {
    for (const key of ['REDIS_REST_URL', 'REDIS_REST_TOKEN', 'ROOM_TTL_SECONDS'] as const) {
      const value = originalEnv[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    resetRoomStoreForTests();
  });

  it('uses SET EX NX on create, retries lock on contention, refreshes EX TTL, and unlocks via Lua even on error', async () => {
    const kv = new Map<string, string>();
    const commands: string[][] = [];
    const seenUrls: string[] = [];
    const seenAuth: Array<string | null> = [];
    let lockAttempts = 0;

    const fetchFn: typeof fetch = async (input, init) => {
      seenUrls.push(String(input));
      const headers = new Headers(init?.headers);
      seenAuth.push(headers.get('Authorization'));
      const cmd = JSON.parse(String(init?.body)) as string[];
      commands.push(cmd);

      const [op, key, val] = cmd;
      if (op === 'GET') {
        return new Response(JSON.stringify({ result: kv.get(key) ?? null }), { status: 200 });
      }
      if (op === 'SET') {
        if (key.startsWith('lock:')) {
          lockAttempts += 1;
          if (lockAttempts === 1) {
            return new Response(JSON.stringify({ result: null }), { status: 200 });
          }
          kv.set(key, val);
          return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
        }
        const hasNx = cmd.includes('NX');
        if (hasNx && kv.has(key)) {
          return new Response(JSON.stringify({ result: null }), { status: 200 });
        }
        kv.set(key, val);
        return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
      }
      if (op === 'DEL') {
        const existed = kv.delete(key);
        return new Response(JSON.stringify({ result: existed ? 1 : 0 }), { status: 200 });
      }
      if (op === 'EVAL') {
        const lockKey = cmd[3];
        const lockToken = cmd[4];
        const deleted = kv.get(lockKey) === lockToken ? (kv.delete(lockKey), 1) : 0;
        return new Response(JSON.stringify({ result: deleted }), { status: 200 });
      }
      throw new Error(`Unexpected Redis command: ${op}`);
    };

    const store = new RedisRoomStore({
      url: 'https://redis.example.com///',
      token: 'secret-token',
      fetchFn,
      lockRetries: 3,
      retryDelayMs: 1,
    });

    expect(await store.create('WXYZ', makeRoom('WXYZ'), 86400)).toBe(true);
    expect(await store.create('WXYZ', makeRoom('WXYZ'), 86400)).toBe(false);
    expect(commands[0]).toEqual(['SET', 'room:WXYZ', expect.any(String), 'EX', '86400', 'NX']);
    expect(seenUrls[0]).toBe('https://redis.example.com');
    expect(seenAuth[0]).toBe('Bearer secret-token');

    const updated = await store.mutate('WXYZ', 86400, (r) => ({ ...r, version: r.version + 1 }));
    expect(updated.version).toBe(2);
    expect(lockAttempts).toBe(2);
    expect(
      commands.some(
        (c) => c[0] === 'SET' && c[1] === 'room:WXYZ' && c[3] === 'EX' && c[4] === '86400',
      ),
    ).toBe(true);
    expect(commands.at(-1)?.[0]).toBe('EVAL');

    // Error inside updater still unlocks via EVAL without masking error
    await expect(
      store.mutate('WXYZ', 86400, () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(commands.at(-1)?.[0]).toBe('EVAL');

    // Missing room throws ROOM_NOT_FOUND and still unlocks via EVAL
    const evalCountBeforeMissing = commands.filter((c) => c[0] === 'EVAL').length;
    await expect(store.mutate('MISS', 86400, (r) => r)).rejects.toMatchObject({
      code: 'ROOM_NOT_FOUND',
    });
    expect(commands.filter((c) => c[0] === 'EVAL').length).toBe(evalCountBeforeMissing + 1);

    await store.delete('WXYZ');
    expect(await store.get('WXYZ')).toBeNull();
  });

  it('throws LOCK_TIMEOUT when lock retries exhaust and does not mask original error if unlock fails', async () => {
    const busyFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ result: null }), { status: 200 });

    const busyStore = new RedisRoomStore({
      url: 'https://redis.example.com',
      token: 'tok',
      fetchFn: busyFetch,
      lockRetries: 2,
      retryDelayMs: 1,
    });

    await expect(busyStore.mutate('BUSY', 60, (r) => r)).rejects.toBeInstanceOf(RoomStoreError);
    await expect(busyStore.mutate('BUSY', 60, (r) => r)).rejects.toMatchObject({
      code: 'LOCK_TIMEOUT',
    });

    // Unlock failure in finally must not mask ROOM_NOT_FOUND
    const failingUnlockFetch: typeof fetch = async (_url, init) => {
      const cmd = JSON.parse(String(init?.body)) as string[];
      if (cmd[0] === 'SET' && cmd[1].startsWith('lock:')) {
        return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
      }
      if (cmd[0] === 'GET') {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      if (cmd[0] === 'EVAL') {
        return new Response('unlock error', { status: 500, statusText: 'Server Error' });
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    };

    const failUnlockStore = new RedisRoomStore({
      url: 'https://redis.example.com',
      token: 'tok',
      fetchFn: failingUnlockFetch,
      lockRetries: 1,
      retryDelayMs: 1,
    });

    await expect(failUnlockStore.mutate('GONE', 60, (r) => r)).rejects.toMatchObject({
      code: 'ROOM_NOT_FOUND',
    });
  });

  it('selects MemoryRoomStore by default, RedisRoomStore when env vars are set, and parses ROOM_TTL_SECONDS safely', () => {
    delete process.env.REDIS_REST_URL;
    delete process.env.REDIS_REST_TOKEN;
    delete process.env.ROOM_TTL_SECONDS;
    resetRoomStoreForTests();

    expect(getRoomTtlSeconds()).toBe(86400);
    process.env.ROOM_TTL_SECONDS = '3600';
    expect(getRoomTtlSeconds()).toBe(3600);
    for (const bad of ['', '0', '-5', '12.5', '30abc']) {
      process.env.ROOM_TTL_SECONDS = bad;
      expect(getRoomTtlSeconds()).toBe(86400);
    }

    const memStore = getRoomStore();
    expect(memStore).toBeInstanceOf(MemoryRoomStore);
    expect(getRoomStore()).toBe(memStore);
    if (!(memStore instanceof MemoryRoomStore)) {
      throw new Error('Expected MemoryRoomStore instance');
    }
    const disposeSpy = vi.spyOn(memStore, 'dispose');

    process.env.REDIS_REST_URL = 'https://redis.example.com';
    process.env.REDIS_REST_TOKEN = '';
    resetRoomStoreForTests();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(getRoomStore()).toBeInstanceOf(MemoryRoomStore);

    process.env.REDIS_REST_TOKEN = 'tok';
    resetRoomStoreForTests();
    expect(getRoomStore()).toBeInstanceOf(RedisRoomStore);

    const custom = new MemoryRoomStore({ sweepIntervalMs: 0 });
    resetRoomStoreForTests(custom);
    expect(getRoomStore()).toBe(custom);
  });

  it('surfaces HTTP and Redis REST error payloads cleanly', async () => {
    const httpErrStore = new RedisRoomStore({
      url: 'https://redis.example.com',
      token: 'tok',
      fetchFn: async () => new Response('unauthorized', { status: 401, statusText: 'Unauthorized' }),
    });
    await expect(httpErrStore.get('ABCD')).rejects.toThrow('401 Unauthorized');

    const redisErrStore = new RedisRoomStore({
      url: 'https://redis.example.com',
      token: 'tok',
      fetchFn: async () => new Response(JSON.stringify({ error: 'WRONGTYPE' }), { status: 200 }),
    });
    await expect(redisErrStore.get('ABCD')).rejects.toThrow('WRONGTYPE');
  });
});
