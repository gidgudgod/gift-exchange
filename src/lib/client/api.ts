import type {
  GiftHint,
  PublicRoomPreview,
  RoomAction,
  RoomErrorCode,
  RoomMode,
  SanitizedRoomState,
} from '@/lib/types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: RoomErrorCode | 'NETWORK_ERROR';
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: RoomErrorCode | 'NETWORK_ERROR',
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export type FetchRoomResult =
  | { unchanged: true }
  | { joined: true; state: SanitizedRoomState }
  | { joined: false; preview: PublicRoomPreview };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeCodeSegment(code: string): string {
  return encodeURIComponent(code.trim().toUpperCase());
}

async function executeFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    const message =
      error instanceof Error && error.message.length > 0
        ? error.message
        : 'Network error. Please check your connection.';
    throw new ApiError(0, 'NETWORK_ERROR', message);
  }
}

async function parseJsonPayload(response: Response): Promise<unknown> {
  let text = '';
  try {
    text = await response.text();
  } catch {
    return null;
  }
  if (text.length === 0) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function throwResponseError(response: Response): Promise<never> {
  const payload = await parseJsonPayload(response);
  if (isPlainObject(payload)) {
    const code =
      typeof payload.code === 'string' && payload.code.length > 0
        ? (payload.code as RoomErrorCode)
        : 'NETWORK_ERROR';
    const message =
      typeof payload.error === 'string' && payload.error.length > 0
        ? payload.error
        : `Request failed with status ${response.status}.`;
    let details: Record<string, unknown> | undefined = isPlainObject(payload.details)
      ? { ...payload.details }
      : undefined;
    if (typeof payload.retryAfterSeconds === 'number') {
      details = { ...(details ?? {}), retryAfterSeconds: payload.retryAfterSeconds };
    }
    throw new ApiError(response.status, code, message, details);
  }

  throw new ApiError(
    response.status,
    'NETWORK_ERROR',
    `Request failed with status ${response.status}.`,
  );
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await executeFetch(url, init);
  if (!response.ok) {
    await throwResponseError(response);
  }
  const payload = await parseJsonPayload(response);
  if (payload === null) {
    throw new ApiError(response.status, 'NETWORK_ERROR', 'Invalid server response.');
  }
  return payload as T;
}

async function postJson<T>(url: string, body: unknown, secret?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (secret !== undefined) {
    headers['x-player-secret'] = secret;
  }
  return requestJson<T>(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

export async function createRoom(input: {
  hostName: string;
  roomName?: string;
  mode: RoomMode;
  hostIsPlaying?: boolean;
  hostHint?: GiftHint | null;
}): Promise<{
  roomCode: string;
  playerId: string;
  playerSecret: string;
  hostPin: string;
  state: SanitizedRoomState;
}> {
  return postJson('/api/rooms', input);
}

export async function fetchRoom(
  code: string,
  opts?: { secret?: string; version?: number; signal?: AbortSignal },
): Promise<FetchRoomResult> {
  const normalized = normalizeCodeSegment(code);
  const query =
    typeof opts?.version === 'number' && Number.isFinite(opts.version)
      ? `?v=${opts.version}`
      : '';
  const headers: Record<string, string> = {};
  if (typeof opts?.secret === 'string' && opts.secret.length > 0) {
    headers['x-player-secret'] = opts.secret;
  }

  const response = await executeFetch(`/api/rooms/${normalized}${query}`, {
    method: 'GET',
    headers,
    cache: 'no-store',
    ...(opts?.signal ? { signal: opts.signal } : {}),
  });

  if (response.status === 304) {
    return { unchanged: true };
  }

  if (!response.ok) {
    await throwResponseError(response);
  }

  const payload = await parseJsonPayload(response);
  if (payload === null) {
    throw new ApiError(response.status, 'NETWORK_ERROR', 'Invalid server response.');
  }
  return payload as FetchRoomResult;
}

export async function joinRoomApi(
  code: string,
  input: { name: string; hint?: GiftHint | null },
): Promise<{
  playerId: string;
  playerSecret: string;
  state: SanitizedRoomState;
}> {
  const normalized = normalizeCodeSegment(code);
  return postJson(`/api/rooms/${normalized}/join`, input);
}

export async function reclaimHostApi(
  code: string,
  pin: string,
): Promise<{
  playerId: string;
  playerSecret: string;
  hostPin: string;
  state: SanitizedRoomState;
}> {
  const normalized = normalizeCodeSegment(code);
  return postJson(`/api/rooms/${normalized}/reclaim-host`, { pin });
}

export async function sendRoomAction(
  code: string,
  secret: string,
  action: RoomAction,
): Promise<{
  state: SanitizedRoomState;
  notice?: string;
}> {
  const normalized = normalizeCodeSegment(code);
  return postJson(`/api/rooms/${normalized}/action`, { action }, secret);
}
