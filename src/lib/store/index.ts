import { DEFAULT_ROOM_TTL_SECONDS } from '@/lib/content';
import { MemoryRoomStore } from './memory-store';
import { RedisRoomStore } from './redis-store';
import type { RoomStore } from './types';

export { MemoryRoomStore, type MemoryRoomStoreOptions } from './memory-store';
export { RedisRoomStore, type RedisRoomStoreOptions } from './redis-store';
export { RoomStoreError, type RoomStore, type RoomStoreErrorCode } from './types';

const globalForRoomStore = globalThis as typeof globalThis & {
  __giftExchangeRoomStore?: RoomStore;
};

/**
 * Parses ROOM_TTL_SECONDS as a positive integer, falling back to DEFAULT_ROOM_TTL_SECONDS (86400).
 */
export function getRoomTtlSeconds(): number {
  const raw = process.env.ROOM_TTL_SECONDS?.trim();
  if (!raw || !/^\d+$/.test(raw)) {
    return DEFAULT_ROOM_TTL_SECONDS;
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return DEFAULT_ROOM_TTL_SECONDS;
  }
  return parsed;
}

/**
 * Returns the process-wide RoomStore (cached on globalThis so Next.js HMR preserves in-memory rooms).
 */
export function getRoomStore(): RoomStore {
  if (globalForRoomStore.__giftExchangeRoomStore) {
    return globalForRoomStore.__giftExchangeRoomStore;
  }

  const redisUrl = process.env.REDIS_REST_URL?.trim();
  const redisToken = process.env.REDIS_REST_TOKEN?.trim();

  const store: RoomStore =
    redisUrl && redisToken
      ? new RedisRoomStore({ url: redisUrl, token: redisToken })
      : new MemoryRoomStore();

  globalForRoomStore.__giftExchangeRoomStore = store;
  return store;
}

/**
 * Replaces or clears the cached RoomStore in tests, disposing any replaced MemoryRoomStore.
 */
export function resetRoomStoreForTests(store?: RoomStore): void {
  const existing = globalForRoomStore.__giftExchangeRoomStore;
  if (existing instanceof MemoryRoomStore && existing !== store) {
    existing.dispose();
  }
  globalForRoomStore.__giftExchangeRoomStore = store;
}
