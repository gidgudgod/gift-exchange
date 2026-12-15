import type { RoomState } from '@/lib/types';

export type RoomStoreErrorCode = 'ROOM_NOT_FOUND' | 'LOCK_TIMEOUT';

export class RoomStoreError extends Error {
  readonly code: RoomStoreErrorCode;

  constructor(code: RoomStoreErrorCode, message: string) {
    super(message);
    this.name = 'RoomStoreError';
    this.code = code;
  }
}

export interface RoomStore {
  get(code: string): Promise<RoomState | null>;
  create(code: string, state: RoomState, ttlSeconds: number): Promise<boolean>;
  mutate(
    code: string,
    ttlSeconds: number,
    updater: (room: RoomState) => RoomState | Promise<RoomState>,
  ): Promise<RoomState>;
  delete(code: string): Promise<void>;
}
