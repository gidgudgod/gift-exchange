import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRoomPoll } from '@/hooks/useRoomPoll';
import {
  ApiError,
  createRoom,
  fetchRoom,
  joinRoomApi,
  reclaimHostApi,
  sendRoomAction,
} from '@/lib/client/api';
import {
  clearRoomSession,
  loadRoomSession,
  saveRoomSession,
  type StoredSession,
} from '@/lib/client/session';
import type { PublicRoomPreview, SanitizedRoomState } from '@/lib/types';

function makeState(overrides: Partial<SanitizedRoomState> = {}): SanitizedRoomState {
  return {
    code: 'ABCD',
    roomName: 'Holiday Swap',
    mode: 'chain_spin',
    phase: 'lobby',
    version: 1,
    hostPin: '4821',
    hostIsPlaying: true,
    me: {
      id: 'p1',
      name: 'Alex',
      isHost: true,
      isPlaying: true,
      hint: { emoji: '🎁', word: 'Cozy' },
    },
    players: [
      { id: 'p1', name: 'Alex', isHost: true, isPlaying: true, hasHint: true },
      { id: 'p2', name: 'Maya', isHost: false, isPlaying: true, hasHint: true },
    ],
    activePlayerCount: 2,
    minPlayers: 2,
    maxPlayers: 20,
    missingHintNames: [],
    chainSpin: null,
    mysteryBox: null,
    scratchTrade: null,
    handoff: null,
    updatedAt: 1700000000000,
    ...overrides,
  };
}

function makePreview(overrides: Partial<PublicRoomPreview> = {}): PublicRoomPreview {
  return {
    code: 'ABCD',
    roomName: 'Holiday Swap',
    mode: 'chain_spin',
    phase: 'lobby',
    version: 2,
    playerCount: 2,
    activePlayerCount: 2,
    requiresHint: false,
    ...overrides,
  };
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function notModifiedRes(): Response {
  return new Response(null, { status: 304 });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushAsync(rounds = 8): Promise<void> {
  await act(async () => {
    for (let i = 0; i < rounds; i++) {
      await Promise.resolve();
    }
  });
}

function setDocumentHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    value: hidden,
  });
}

describe('client session storage and API client', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('normalizes room codes in localStorage and safely handles malformed or throwing storage', () => {
    const session: StoredSession = { playerId: 'p1', playerSecret: 'sec1' };
    saveRoomSession(' abcd ', session);

    expect(localStorage.getItem('gift-exchange:session:ABCD')).toBe(JSON.stringify(session));
    expect(loadRoomSession('abcd')).toEqual(session);

    localStorage.setItem('gift-exchange:session:BAD1', '{not-json');
    expect(loadRoomSession('BAD1')).toBeNull();

    localStorage.setItem('gift-exchange:session:BAD2', JSON.stringify({ playerId: 123 }));
    expect(loadRoomSession('BAD2')).toBeNull();

    clearRoomSession('abcd');
    expect(loadRoomSession('ABCD')).toBeNull();

    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const removeItemSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    expect(() => saveRoomSession('ABCD', session)).not.toThrow();
    expect(loadRoomSession('ABCD')).toBeNull();
    expect(() => clearRoomSession('ABCD')).not.toThrow();

    getItemSpy.mockRestore();
    setItemSpy.mockRestore();
    removeItemSpy.mockRestore();
  });

  it('wraps room endpoints, handles 304, preserves PIN_LOCKED retryAfterSeconds, and maps network errors', async () => {
    const state = makeState();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonRes(
          {
            roomCode: 'ABCD',
            playerId: 'p1',
            playerSecret: 'sec1',
            hostPin: '4821',
            state,
          },
          201,
        ),
      )
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(
        jsonRes({ playerId: 'p2', playerSecret: 'sec2', state }, 200),
      )
      .mockResolvedValueOnce(
        jsonRes(
          {
            code: 'PIN_LOCKED',
            error: 'Too many wrong PIN attempts. Try again in 42s.',
            retryAfterSeconds: 42,
          },
          429,
        ),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    vi.stubGlobal('fetch', fetchMock);

    const created = await createRoom({
      hostName: 'Alex',
      roomName: 'Holiday Swap',
      mode: 'chain_spin',
    });
    expect(created.roomCode).toBe('ABCD');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/rooms');

    const pollZero = await fetchRoom(' abcd ', { secret: 'sec1', version: 0 });
    expect(pollZero).toEqual({ unchanged: true });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/rooms/ABCD?v=0');
    expect(fetchMock.mock.calls[1]?.[1]?.cache).toBe('no-store');
    const pollHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(pollHeaders.get('x-player-secret')).toBe('sec1');

    const joined = await joinRoomApi('abcd', { name: 'Maya', hint: { emoji: '🧣', word: 'Warm' } });
    expect(joined.playerId).toBe('p2');
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/rooms/ABCD/join');

    let lockedErr: unknown;
    try {
      await reclaimHostApi('abcd', '0000');
    } catch (err) {
      lockedErr = err;
    }
    expect(lockedErr).toBeInstanceOf(ApiError);
    expect(lockedErr).toMatchObject({
      status: 429,
      code: 'PIN_LOCKED',
      details: { retryAfterSeconds: 42 },
    });

    await expect(sendRoomAction('abcd', 'sec1', { type: 'spin' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});

describe('useRoomPoll and session persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    setDocumentHidden(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setDocumentHidden(false);
    localStorage.clear();
  });

  it('pauses polling while document.hidden is true and refreshes immediately with ?v=N on visibilitychange (Review Focus #5)', async () => {
    const initialState = makeState({ version: 1 });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: initialState }))
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(jsonRes({ joined: true, state: makeState({ version: 2 }) }));
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });

    const { result, unmount } = renderHook(() => useRoomPoll('abcd', 1750));
    await flushAsync();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('joined');
    expect(result.current.state?.version).toBe(1);

    setDocumentHidden(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    setDocumentHidden(false);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      for (let i = 0; i < 6; i++) {
        await Promise.resolve();
      }
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/api/rooms/ABCD?v=1');
    expect(result.current.status).toBe('joined');
    expect(result.current.state?.version).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.current.state?.version).toBe(2);

    unmount();
  });

  it('clears localStorage and falls back to join_required on 403 INVALID_SESSION (Review Focus #1)', async () => {
    const preview = makePreview({ version: 3, requiresHint: true });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonRes({ code: 'INVALID_SESSION', error: 'Player session is no longer valid.' }, 403),
      )
      .mockResolvedValueOnce(jsonRes({ joined: false, preview }));
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'stale-secret' });

    const { result, unmount } = renderHook(() => useRoomPoll('abcd', 1750));
    await flushAsync(10);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/rooms/ABCD');
    const secondHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(secondHeaders.has('x-player-secret')).toBe(false);

    expect(loadRoomSession('ABCD')).toBeNull();
    expect(result.current.session).toBeNull();
    expect(result.current.state).toBeNull();
    expect(result.current.status).toBe('join_required');
    expect(result.current.preview).toEqual(preview);
    expect(result.current.sessionExpiredMessage).toMatch(/removed|reclaimed|session/i);

    unmount();
  });

  it('applies runAction state and notice immediately, ignores stale in-flight poll, and handles 403 FORBIDDEN vs 403 INVALID_SESSION', async () => {
    const stateV1 = makeState({ version: 1, mode: 'scratch_trade', phase: 'playing' });
    const stateV2 = makeState({ version: 2, mode: 'scratch_trade', phase: 'playing' });
    const stalePoll = deferred<Response>();
    const actionRes = deferred<Response>();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateV1 }))
      .mockImplementationOnce(() => stalePoll.promise)
      .mockImplementationOnce(() => actionRes.promise)
      .mockResolvedValueOnce(jsonRes({ code: 'FORBIDDEN', error: 'Only host can reveal.' }, 403))
      .mockResolvedValueOnce(
        jsonRes({ code: 'INVALID_SESSION', error: 'Player session is no longer valid.' }, 403),
      )
      .mockResolvedValueOnce(jsonRes({ joined: false, preview: makePreview({ version: 4 }) }));
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync();
    expect(result.current.state?.version).toBe(1);

    // Start poll #2 (slow), then runAction before poll #2 resolves
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    let actionPromise!: Promise<boolean>;
    act(() => {
      actionPromise = result.current.runAction({
        type: 'respond_trade',
        offerId: 'o1',
        decision: 'accept',
      });
    });
    expect(result.current.actionBusy).toBe(true);

    await act(async () => {
      actionRes.resolve(
        jsonRes({
          state: stateV2,
          notice: "That swap can't be completed — try trading with someone else!",
        }),
      );
      await actionPromise;
    });

    expect(result.current.actionBusy).toBe(false);
    expect(result.current.state?.version).toBe(2);
    expect(result.current.notice).toBe(
      "That swap can't be completed — try trading with someone else!",
    );

    // Resolving the older in-flight poll with v1 must NOT overwrite v2
    await act(async () => {
      stalePoll.resolve(jsonRes({ joined: true, state: stateV1 }));
      for (let i = 0; i < 6; i++) {
        await Promise.resolve();
      }
    });
    expect(result.current.state?.version).toBe(2);

    act(() => {
      result.current.clearNotice();
    });
    expect(result.current.notice).toBeNull();

    // 403 FORBIDDEN keeps session & joined state and surfaces errorMessage
    let ok = true;
    await act(async () => {
      ok = await result.current.runAction({ type: 'host_reveal' });
    });
    expect(ok).toBe(false);
    expect(result.current.status).toBe('joined');
    expect(result.current.session).toEqual({ playerId: 'p1', playerSecret: 'sec1' });
    expect(result.current.errorMessage).toBe('Only host can reveal.');

    // 403 INVALID_SESSION on runAction clears localStorage and loads public preview
    await act(async () => {
      ok = await result.current.runAction({ type: 'host_reveal' });
    });
    expect(ok).toBe(false);
    expect(loadRoomSession('ABCD')).toBeNull();
    expect(result.current.status).toBe('join_required');
    expect(result.current.sessionExpiredMessage).toMatch(/removed|reclaimed|session/i);

    unmount();
  });

  it('preserves state on transient network/5xx errors, recovers on next success, and handles 404 ROOM_NOT_FOUND', async () => {
    const stateV1 = makeState({ version: 1 });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateV1 }))
      .mockRejectedValueOnce(new TypeError('Offline'))
      .mockResolvedValueOnce(jsonRes({ code: 'LOCK_TIMEOUT', error: 'Room is busy.' }, 503))
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(
        jsonRes({ code: 'ROOM_NOT_FOUND', error: 'Room not found or expired.' }, 404),
      );
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync();
    expect(result.current.status).toBe('joined');

    // Network error preserves state and sets non-blocking errorMessage
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.status).toBe('joined');
    expect(result.current.state?.version).toBe(1);
    expect(result.current.errorMessage).toBeTruthy();

    // 503 preserves state and keeps errorMessage
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.status).toBe('joined');
    expect(result.current.errorMessage).toBeTruthy();

    // 304 clears errorMessage
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.status).toBe('joined');
    expect(result.current.errorMessage).toBeNull();

    // 404 clears state & session and sets status not_found
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.status).toBe('not_found');
    expect(result.current.state).toBeNull();
    expect(result.current.session).toBeNull();

    unmount();
  });

  it('sets status error on initial network failure and supports applyJoinedSession without stale poll clobbering', async () => {
    const preview = makePreview({ version: 1 });
    const joinedState = makeState({ version: 2, me: { id: 'p2', name: 'Maya', isHost: false, isPlaying: true, hint: null } });
    const slowUnjoinedPoll = deferred<Response>();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Initial network error'))
      .mockResolvedValueOnce(jsonRes({ joined: false, preview }))
      .mockImplementationOnce(() => slowUnjoinedPoll.promise);
    vi.stubGlobal('fetch', fetchMock);

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync();

    expect(result.current.status).toBe('error');
    expect(result.current.errorMessage).toBeTruthy();

    // Retry poll recovers into join_required
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.status).toBe('join_required');
    expect(result.current.preview).toEqual(preview);
    expect(result.current.errorMessage).toBeNull();

    // Start an unjoined poll, then applyJoinedSession before it resolves
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    act(() => {
      result.current.applyJoinedSession({ playerId: 'p2', playerSecret: 'sec2' }, joinedState);
    });
    expect(result.current.status).toBe('joined');
    expect(result.current.state).toEqual(joinedState);
    expect(loadRoomSession('ABCD')).toEqual({ playerId: 'p2', playerSecret: 'sec2' });

    // Resolving the older unjoined poll must NOT downgrade back to join_required
    await act(async () => {
      slowUnjoinedPoll.resolve(jsonRes({ joined: false, preview }));
      for (let i = 0; i < 6; i++) {
        await Promise.resolve();
      }
    });
    expect(result.current.status).toBe('joined');
    expect(result.current.state).toEqual(joinedState);

    unmount();
  });

  it('transitions to not_found when 403 preview fallback returns 404 and ignores resolutions after unmount', async () => {
    const pendingUnmountFetch = deferred<Response>();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonRes({ code: 'INVALID_SESSION', error: 'Player session is no longer valid.' }, 403),
      )
      .mockResolvedValueOnce(
        jsonRes({ code: 'ROOM_NOT_FOUND', error: 'Room not found or expired.' }, 404),
      )
      .mockImplementationOnce(() => pendingUnmountFetch.promise);
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'stale-secret' });

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync(10);

    expect(loadRoomSession('ABCD')).toBeNull();
    expect(result.current.status).toBe('not_found');
    expect(result.current.sessionExpiredMessage).toBeNull();

    // Trigger manual refreshNow, unmount while in-flight, then resolve safely
    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refreshNow();
    });
    unmount();

    await act(async () => {
      pendingUnmountFetch.resolve(jsonRes({ joined: false, preview: makePreview() }));
      await refreshPromise;
    });
    expect(result.current.status).toBe('not_found');
  });

  it('transitions to loading instead of leaving status joined with null state while 403 preview fetch is pending', async () => {
    const stateV1 = makeState({ version: 1 });
    const pendingPreview = deferred<Response>();
    const preview = makePreview({ version: 2 });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateV1 }))
      .mockResolvedValueOnce(
        jsonRes({ code: 'INVALID_SESSION', error: 'Player session is no longer valid.' }, 403),
      )
      .mockImplementationOnce(() => pendingPreview.promise);
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync();
    expect(result.current.status).toBe('joined');
    expect(result.current.state?.version).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });

    // While preview fetch is still pending, status must NOT remain 'joined' with state === null
    expect(result.current.status).toBe('loading');
    expect(result.current.state).toBeNull();
    expect(result.current.session).toBeNull();
    expect(result.current.sessionExpiredMessage).toMatch(/removed|reclaimed|session/i);

    await act(async () => {
      pendingPreview.resolve(jsonRes({ joined: false, preview }));
      for (let i = 0; i < 6; i++) {
        await Promise.resolve();
      }
    });

    expect(result.current.status).toBe('join_required');
    expect(result.current.preview).toEqual(preview);

    unmount();
  });

  it('preserves runAction errorMessage across background 304 polls and clears it on manual refreshNow or state-changing 200', async () => {
    const stateV1 = makeState({ version: 1 });
    const stateV2 = makeState({ version: 2 });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateV1 }))
      .mockResolvedValueOnce(jsonRes({ code: 'FORBIDDEN', error: 'Only host can reveal.' }, 403))
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(jsonRes({ code: 'INVALID_MOVE', error: 'Wait your turn.' }, 400))
      .mockResolvedValueOnce(jsonRes({ code: 'INVALID_MOVE', error: 'Wait your turn.' }, 400))
      .mockResolvedValueOnce(notModifiedRes())
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateV2 }));
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync();

    // 1. Action failure sets errorMessage
    await act(async () => {
      const ok = await result.current.runAction({ type: 'host_reveal' });
      expect(ok).toBe(false);
    });
    expect(result.current.errorMessage).toBe('Only host can reveal.');

    // 2. Background interval 304 poll must NOT clear action errorMessage
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.errorMessage).toBe('Only host can reveal.');

    // 3. Background visibilitychange 304 poll must NOT clear action errorMessage
    setDocumentHidden(false);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      for (let i = 0; i < 6; i++) {
        await Promise.resolve();
      }
    });
    expect(result.current.errorMessage).toBe('Only host can reveal.');

    // 4. Manual refreshNow() clears action errorMessage
    await act(async () => {
      await result.current.refreshNow();
    });
    expect(result.current.errorMessage).toBeNull();

    // 4b. clearError() immediately dismisses an action errorMessage
    await act(async () => {
      const ok = await result.current.runAction({ type: 'host_reveal' });
      expect(ok).toBe(false);
    });
    expect(result.current.errorMessage).toBe('Wait your turn.');
    act(() => {
      result.current.clearError();
    });
    expect(result.current.errorMessage).toBeNull();

    // 5. Another action error survives a 304 poll and is cleared by a state-changing 200 poll
    await act(async () => {
      const ok = await result.current.runAction({ type: 'spin' });
      expect(ok).toBe(false);
    });
    expect(result.current.errorMessage).toBe('Wait your turn.');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.errorMessage).toBe('Wait your turn.');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(result.current.state?.version).toBe(2);
    expect(result.current.errorMessage).toBeNull();

    unmount();
  });

  it('guards runAction finally by roomEpoch so an old room action cannot clear active room actionBusy state', async () => {
    const stateA = makeState({ code: 'AAAA', version: 1 });
    const stateB1 = makeState({ code: 'BBBB', version: 1 });
    const stateB2 = makeState({ code: 'BBBB', version: 2 });
    const roomAAction = deferred<Response>();
    const roomBAction = deferred<Response>();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateA }))
      .mockImplementationOnce(() => roomAAction.promise)
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateB1 }))
      .mockImplementationOnce(() => roomBAction.promise);
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('AAAA', { playerId: 'p1', playerSecret: 'secA' });
    saveRoomSession('BBBB', { playerId: 'p1', playerSecret: 'secB' });

    const { result, rerender, unmount } = renderHook(
      ({ code }: { code: string }) => useRoomPoll(code, 1750),
      { initialProps: { code: 'AAAA' } },
    );
    await flushAsync();
    expect(result.current.state?.code).toBe('AAAA');

    // Start slow action on room AAAA
    let promiseA!: Promise<boolean>;
    act(() => {
      promiseA = result.current.runAction({ type: 'spin' });
    });
    expect(result.current.actionBusy).toBe(true);

    // Switch to room BBBB while AAAA action is still in flight
    rerender({ code: 'BBBB' });
    await flushAsync();
    expect(result.current.status).toBe('joined');
    expect(result.current.state?.code).toBe('BBBB');
    expect(result.current.actionBusy).toBe(false);

    // Start action on room BBBB
    let promiseB!: Promise<boolean>;
    act(() => {
      promiseB = result.current.runAction({ type: 'spin' });
    });
    expect(result.current.actionBusy).toBe(true);

    // Late resolution of room AAAA action must NOT clear room BBBB's actionBusy or inFlightActionsRef
    await act(async () => {
      roomAAction.resolve(jsonRes({ state: makeState({ code: 'AAAA', version: 2 }) }));
      const resA = await promiseA;
      expect(resA).toBe(false);
    });

    expect(result.current.actionBusy).toBe(true);
    expect(result.current.state?.code).toBe('BBBB');
    expect(result.current.state?.version).toBe(1);

    // Concurrent action on BBBB must still be blocked and interval polls must stay suppressed
    await act(async () => {
      const duplicate = await result.current.runAction({ type: 'spin' });
      expect(duplicate).toBe(false);
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Resolving room BBBB action completes cleanly and resets actionBusy
    await act(async () => {
      roomBAction.resolve(jsonRes({ state: stateB2 }));
      const resB = await promiseB;
      expect(resB).toBe(true);
    });
    expect(result.current.actionBusy).toBe(false);
    expect(result.current.state?.version).toBe(2);

    unmount();
  });

  it('skips overlapping interval ticks while a slow 2500ms GET is in flight and applies its response cleanly', async () => {
    const stateV1 = makeState({ version: 1 });
    const stateV2 = makeState({ version: 2 });
    const slowIntervalPoll = deferred<Response>();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonRes({ joined: true, state: stateV1 }))
      .mockImplementationOnce(() => slowIntervalPoll.promise)
      .mockResolvedValueOnce(notModifiedRes());
    vi.stubGlobal('fetch', fetchMock);

    saveRoomSession('ABCD', { playerId: 'p1', playerSecret: 'sec1' });

    const { result, unmount } = renderHook(() => useRoomPoll('ABCD', 1750));
    await flushAsync();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.state?.version).toBe(1);

    // At 1750ms, interval starts the slow 2500ms GET
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // At 3500ms (1750ms into the slow GET, before 2500ms), interval tick must NOT fire an overlapping poll
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1750);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // At 4250ms (2500ms after poll started), slow GET resolves and updates state cleanly
    await act(async () => {
      await vi.advanceTimersByTimeAsync(750);
      slowIntervalPoll.resolve(jsonRes({ joined: true, state: stateV2 }));
      for (let i = 0; i < 6; i++) {
        await Promise.resolve();
      }
    });
    expect(result.current.state?.version).toBe(2);

    // Next interval tick at 5250ms resumes normal polling
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    unmount();
  });
});
