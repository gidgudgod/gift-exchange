export interface StoredSession {
  playerId: string;
  playerSecret: string;
}

const SESSION_KEY_PREFIX = 'gift-exchange:session:';

function getSessionStorageKey(code: string): string | null {
  if (typeof code !== 'string') {
    return null;
  }
  const normalized = code.trim().toUpperCase();
  return normalized.length > 0 ? `${SESSION_KEY_PREFIX}${normalized}` : null;
}

function getLocalStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function saveRoomSession(code: string, session: StoredSession): void {
  const key = getSessionStorageKey(code);
  const storage = getLocalStorage();
  if (!key || !storage) {
    return;
  }
  if (
    !session ||
    typeof session.playerId !== 'string' ||
    session.playerId.length === 0 ||
    typeof session.playerSecret !== 'string' ||
    session.playerSecret.length === 0
  ) {
    return;
  }

  try {
    storage.setItem(
      key,
      JSON.stringify({
        playerId: session.playerId,
        playerSecret: session.playerSecret,
      }),
    );
  } catch {
    // Ignore storage quota and privacy-mode errors.
  }
}

export function loadRoomSession(code: string): StoredSession | null {
  const key = getSessionStorageKey(code);
  const storage = getLocalStorage();
  if (!key || !storage) {
    return null;
  }

  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      typeof (parsed as Record<string, unknown>).playerId === 'string' &&
      typeof (parsed as Record<string, unknown>).playerSecret === 'string'
    ) {
      const { playerId, playerSecret } = parsed as StoredSession;
      if (playerId.length > 0 && playerSecret.length > 0) {
        return { playerId, playerSecret };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRoomSession(code: string): void {
  const key = getSessionStorageKey(code);
  const storage = getLocalStorage();
  if (!key || !storage) {
    return;
  }

  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage access errors.
  }
}
