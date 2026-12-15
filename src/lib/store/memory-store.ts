import type { RoomState } from '@/lib/types';
import { RoomStoreError, type RoomStore } from './types';

export interface MemoryRoomStoreOptions {
  now?: () => number;
  sweepIntervalMs?: number;
}

interface StoredRoomEntry {
  state: RoomState;
  expiresAt: number;
}

const DEFAULT_SWEEP_INTERVAL_MS = 60_000;

/**
 * In-memory TTL-backed RoomStore for local development and single-instance hosts.
 * Serializes concurrent mutations per room code via an in-process promise queue.
 */
export class MemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, StoredRoomEntry>();
  private readonly queues = new Map<string, Promise<void>>();
  private readonly now: () => number;
  private sweepTimer: ReturnType<typeof setInterval> | undefined;

  constructor(opts?: MemoryRoomStoreOptions) {
    this.now = opts?.now ?? (() => Date.now());
    const sweepIntervalMs = opts?.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    if (Number.isFinite(sweepIntervalMs) && sweepIntervalMs > 0) {
      this.sweepTimer = setInterval(() => {
        this.sweep();
      }, sweepIntervalMs);
      this.sweepTimer.unref?.();
    }
  }

  async get(code: string): Promise<RoomState | null> {
    const entry = this.getActiveEntry(code);
    return entry ? structuredClone(entry.state) : null;
  }

  async create(code: string, state: RoomState, ttlSeconds: number): Promise<boolean> {
    return this.enqueue(code, async () => {
      if (this.getActiveEntry(code)) {
        return false;
      }
      this.rooms.set(code, {
        state: structuredClone(state),
        expiresAt: this.now() + ttlSeconds * 1000,
      });
      return true;
    });
  }

  async mutate(
    code: string,
    ttlSeconds: number,
    updater: (room: RoomState) => RoomState | Promise<RoomState>,
  ): Promise<RoomState> {
    return this.enqueue(code, async () => {
      const entry = this.getActiveEntry(code);
      if (!entry) {
        throw new RoomStoreError('ROOM_NOT_FOUND', `Room "${code}" not found`);
      }

      const next = await updater(structuredClone(entry.state));
      const clonedNext = structuredClone(next);
      this.rooms.set(code, {
        state: clonedNext,
        expiresAt: this.now() + ttlSeconds * 1000,
      });
      return structuredClone(clonedNext);
    });
  }

  async delete(code: string): Promise<void> {
    return this.enqueue(code, async () => {
      this.rooms.delete(code);
    });
  }

  dispose(): void {
    if (this.sweepTimer !== undefined) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = undefined;
    }
  }

  private getActiveEntry(code: string): StoredRoomEntry | null {
    const entry = this.rooms.get(code);
    if (!entry) {
      return null;
    }
    if (this.now() >= entry.expiresAt) {
      this.rooms.delete(code);
      return null;
    }
    return entry;
  }

  private sweep(): void {
    const current = this.now();
    for (const [code, entry] of this.rooms.entries()) {
      if (current >= entry.expiresAt) {
        this.rooms.delete(code);
      }
    }
  }

  private enqueue<T>(code: string, task: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(code) ?? Promise.resolve();
    const result = prev.then(task);
    // Swallow rejections on the queue tail so a failing updater rejects only its caller.
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.queues.set(code, tail);
    void tail.finally(() => {
      if (this.queues.get(code) === tail) {
        this.queues.delete(code);
      }
    });
    return result;
  }
}
