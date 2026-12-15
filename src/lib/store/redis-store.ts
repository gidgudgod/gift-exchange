import type { RoomState } from '@/lib/types';
import { RoomStoreError, type RoomStore } from './types';

export interface RedisRoomStoreOptions {
  url: string;
  token: string;
  fetchFn?: typeof fetch;
  lockRetries?: number;
  retryDelayMs?: number;
}

const LOCK_TTL_MS = 3000;
const DEFAULT_LOCK_RETRIES = 15;
const DEFAULT_RETRY_DELAY_MS = 50;

const RELEASE_LOCK_LUA =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Upstash-compatible Redis HTTP REST RoomStore using plain fetch and distributed Lua-released locks.
 */
export class RedisRoomStore implements RoomStore {
  private readonly url: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;
  private readonly lockRetries: number;
  private readonly retryDelayMs: number;

  constructor(opts: RedisRoomStoreOptions) {
    this.url = opts.url.trim().replace(/\/+$/, '');
    this.token = opts.token;
    this.fetchFn = opts.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.lockRetries = Math.max(1, opts.lockRetries ?? DEFAULT_LOCK_RETRIES);
    this.retryDelayMs = Math.max(0, opts.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS);
  }

  async get(code: string): Promise<RoomState | null> {
    const raw = await this.command<string | RoomState | null>(['GET', this.roomKey(code)]);
    if (raw === null || raw === undefined) {
      return null;
    }
    return typeof raw === 'string' ? (JSON.parse(raw) as RoomState) : raw;
  }

  async create(code: string, state: RoomState, ttlSeconds: number): Promise<boolean> {
    const result = await this.command<string | null>([
      'SET',
      this.roomKey(code),
      JSON.stringify(state),
      'EX',
      String(ttlSeconds),
      'NX',
    ]);
    return result === 'OK';
  }

  async mutate(
    code: string,
    ttlSeconds: number,
    updater: (room: RoomState) => RoomState | Promise<RoomState>,
  ): Promise<RoomState> {
    const lockKey = this.lockKey(code);
    const lockToken = crypto.randomUUID();
    const acquired = await this.acquireLock(lockKey, lockToken);
    if (!acquired) {
      throw new RoomStoreError('LOCK_TIMEOUT', `Timed out acquiring lock for room "${code}"`);
    }

    try {
      const current = await this.get(code);
      if (!current) {
        throw new RoomStoreError('ROOM_NOT_FOUND', `Room "${code}" not found`);
      }

      const next = await updater(current);
      await this.command<string>([
        'SET',
        this.roomKey(code),
        JSON.stringify(next),
        'EX',
        String(ttlSeconds),
      ]);
      return next;
    } finally {
      try {
        await this.command<number>(['EVAL', RELEASE_LOCK_LUA, '1', lockKey, lockToken]);
      } catch {
        // Lock has a short PX safety TTL; never mask errors from GET/updater/SET.
      }
    }
  }

  async delete(code: string): Promise<void> {
    await this.command<number>(['DEL', this.roomKey(code)]);
  }

  private roomKey(code: string): string {
    return `room:${code}`;
  }

  private lockKey(code: string): string {
    return `lock:${code}`;
  }

  private async acquireLock(lockKey: string, lockToken: string): Promise<boolean> {
    for (let attempt = 0; attempt < this.lockRetries; attempt += 1) {
      const result = await this.command<string | null>([
        'SET',
        lockKey,
        lockToken,
        'NX',
        'PX',
        String(LOCK_TTL_MS),
      ]);
      if (result === 'OK') {
        return true;
      }
      if (attempt < this.lockRetries - 1 && this.retryDelayMs > 0) {
        const jitter = Math.random() * this.retryDelayMs * 0.5;
        await sleep(this.retryDelayMs + jitter);
      }
    }
    return false;
  }

  private async command<T>(args: string[]): Promise<T> {
    const response = await this.fetchFn(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });

    if (!response.ok) {
      const bodyText = (await response.text?.().catch(() => '')) ?? '';
      throw new Error(
        `Redis REST request failed (${response.status} ${response.statusText})${bodyText ? `: ${bodyText}` : ''}`,
      );
    }

    const payload = (await response.json()) as { result?: T; error?: string };
    if (payload.error) {
      throw new Error(`Redis REST error: ${payload.error}`);
    }
    return payload.result as T;
  }
}
