import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRADE_BLOCKED_NOTICE } from '@/lib/game/scratch-trade';
import { MemoryRoomStore, RoomStoreError, resetRoomStoreForTests, type RoomStore } from '@/lib/store';
import type { RoomState } from '@/lib/types';
import { POST as createRoomPost } from '@/app/api/rooms/route';
import { GET as getRoomGet } from '@/app/api/rooms/[code]/route';
import { POST as joinRoomPost } from '@/app/api/rooms/[code]/join/route';
import { POST as reclaimHostPost } from '@/app/api/rooms/[code]/reclaim-host/route';
import { POST as roomActionPost } from '@/app/api/rooms/[code]/action/route';

function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  headers?: Record<string, string>,
): Request {
  const initHeaders: Record<string, string> = { ...(headers ?? {}) };
  let rawBody: string | undefined;
  if (body !== undefined) {
    if (typeof body === 'string') {
      rawBody = body;
    } else {
      rawBody = JSON.stringify(body);
    }
    if (!initHeaders['content-type']) {
      initHeaders['content-type'] = 'application/json';
    }
  }
  return new Request(url, {
    method,
    headers: initHeaders,
    body: rawBody,
  });
}

function codeContext(code: string): { params: Promise<{ code: string }> } {
  return { params: Promise.resolve({ code }) };
}

describe('Rooms HTTP API', () => {
  let store: MemoryRoomStore;

  beforeEach(() => {
    store = new MemoryRoomStore({ sweepIntervalMs: 0 });
    resetRoomStoreForTests(store);
  });

  afterEach(() => {
    resetRoomStoreForTests();
    vi.restoreAllMocks();
  });

  it('creates room, normalizes lowercase code, returns 304 on matching version, and 404 for missing room (Review Focus #5)', async () => {
    const createRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        roomName: 'Winter Swap',
        mode: 'chain_spin',
      }),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get('cache-control')).toBe('no-store');
    const created = (await createRes.json()) as {
      roomCode: string;
      playerId: string;
      playerSecret: string;
      hostPin: string;
      state: { version: number; hostPin: string | null; me: { isHost: boolean } };
    };
    expect(created.roomCode).toMatch(/^[A-Z2-9]{4}$/);
    expect(created.hostPin).toMatch(/^\d{4}$/);
    expect(created.state.hostPin).toBe(created.hostPin);
    expect(created.state.me.isHost).toBe(true);

    const lowerCode = created.roomCode.toLowerCase();

    const previewRes = await getRoomGet(
      new Request(`http://localhost/api/rooms/${lowerCode}`),
      codeContext(lowerCode),
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get('cache-control')).toBe('no-store');
    const previewBody = (await previewRes.json()) as {
      joined: boolean;
      preview: { code: string; roomName: string; version: number; requiresHint: boolean };
    };
    expect(previewBody.joined).toBe(false);
    expect(previewBody.preview.code).toBe(created.roomCode);
    expect(previewBody.preview.roomName).toBe('Winter Swap');
    expect(previewBody.preview.requiresHint).toBe(false);
    expect(JSON.stringify(previewBody)).not.toContain(created.hostPin);
    expect(JSON.stringify(previewBody)).not.toContain(created.playerSecret);

    const unchangedGuestRes = await getRoomGet(
      new Request(`http://localhost/api/rooms/${lowerCode}?v=${created.state.version}`),
      codeContext(lowerCode),
    );
    expect(unchangedGuestRes.status).toBe(304);
    expect(unchangedGuestRes.headers.get('cache-control')).toBe('no-store');

    const unchangedHostRes = await getRoomGet(
      new Request(`http://localhost/api/rooms/${lowerCode}?v=${created.state.version}`, {
        headers: { 'x-player-secret': created.playerSecret },
      }),
      codeContext(lowerCode),
    );
    expect(unchangedHostRes.status).toBe(304);
    expect(unchangedHostRes.headers.get('cache-control')).toBe('no-store');

    const nonNumericVersionRes = await getRoomGet(
      new Request(`http://localhost/api/rooms/${lowerCode}?v=abc`),
      codeContext(lowerCode),
    );
    expect(nonNumericVersionRes.status).toBe(200);

    const missingRes = await getRoomGet(
      new Request('http://localhost/api/rooms/MISS'),
      codeContext('MISS'),
    );
    expect(missingRes.status).toBe(404);
    expect(missingRes.headers.get('cache-control')).toBe('no-store');
    expect((await missingRes.json()).code).toBe('ROOM_NOT_FOUND');

    const invalidCodeRes = await getRoomGet(
      new Request('http://localhost/api/rooms/bad0'),
      codeContext('bad0'),
    );
    expect(invalidCodeRes.status).toBe(404);
    expect((await invalidCodeRes.json()).code).toBe('ROOM_NOT_FOUND');
  });

  it('returns 403 INVALID_SESSION for kicked player and rotated host secret after reclaim (Review Focus #1)', async () => {
    const createRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'chain_spin',
      }),
    );
    const created = (await createRes.json()) as {
      roomCode: string;
      playerId: string;
      playerSecret: string;
      hostPin: string;
    };

    const joinRes = await joinRoomPost(
      makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/join`, 'POST', {
        name: 'Maya',
      }),
      codeContext(created.roomCode.toLowerCase()),
    );
    expect(joinRes.status).toBe(200);
    expect(joinRes.headers.get('cache-control')).toBe('no-store');
    const joined = (await joinRes.json()) as {
      playerId: string;
      playerSecret: string;
      state: { version: number; hostPin: string | null };
    };
    expect(joined.state.hostPin).toBeNull();

    const kickRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created.roomCode}/action`,
        'POST',
        { action: { type: 'kick_player', targetPlayerId: joined.playerId } },
        { 'x-player-secret': created.playerSecret },
      ),
      codeContext(created.roomCode),
    );
    expect(kickRes.status).toBe(200);
    const kickBody = (await kickRes.json()) as { state: { version: number } };

    // Kicked player polling with matching ?v= MUST still get 403 INVALID_SESSION, never 304
    const kickedPollRes = await getRoomGet(
      new Request(
        `http://localhost/api/rooms/${created.roomCode}?v=${kickBody.state.version}`,
        { headers: { 'x-player-secret': joined.playerSecret } },
      ),
      codeContext(created.roomCode),
    );
    expect(kickedPollRes.status).toBe(403);
    expect(kickedPollRes.headers.get('cache-control')).toBe('no-store');
    expect((await kickedPollRes.json()).code).toBe('INVALID_SESSION');

    const kickedActionRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created.roomCode}/action`,
        'POST',
        { action: { type: 'spin' } },
        { 'x-player-secret': joined.playerSecret },
      ),
      codeContext(created.roomCode),
    );
    expect(kickedActionRes.status).toBe(403);
    expect((await kickedActionRes.json()).code).toBe('INVALID_SESSION');

    // Malformed PIN must return 400 BEFORE mutating pinAttempts
    for (const badFormatPin of ['', '12', 'abcd', 1234, null]) {
      const malformedPinRes = await reclaimHostPost(
        makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/reclaim-host`, 'POST', {
          pin: badFormatPin,
        }),
        codeContext(created.roomCode),
      );
      expect(malformedPinRes.status).toBe(400);
      expect((await malformedPinRes.json()).code).toBe('INVALID_INPUT');
    }
    const afterMalformedRoom = await store.get(created.roomCode);
    expect(afterMalformedRoom?.pinAttempts).toEqual({
      consecutiveFailures: 0,
      lockedUntil: null,
    });

    // Wrong PIN persists failure count across requests and locks out on 5th wrong guess
    const wrongPin = created.hostPin === '0000' ? '9999' : '0000';
    for (let i = 0; i < 4; i++) {
      const wrongRes = await reclaimHostPost(
        makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/reclaim-host`, 'POST', {
          pin: wrongPin,
        }),
        codeContext(created.roomCode),
      );
      expect(wrongRes.status).toBe(401);
      expect((await wrongRes.json()).code).toBe('PIN_INVALID');
    }

    const lockRes = await reclaimHostPost(
      makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/reclaim-host`, 'POST', {
        pin: wrongPin,
      }),
      codeContext(created.roomCode),
    );
    expect(lockRes.status).toBe(429);
    const lockBody = (await lockRes.json()) as { code: string; retryAfterSeconds: number };
    expect(lockBody.code).toBe('PIN_LOCKED');
    expect(lockBody.retryAfterSeconds).toBeGreaterThan(0);
    expect(lockBody.retryAfterSeconds).toBeLessThanOrEqual(60);

    // Locked room blocks even the correct PIN until lockout expires
    const blockedGoodPinRes = await reclaimHostPost(
      makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/reclaim-host`, 'POST', {
        pin: created.hostPin,
      }),
      codeContext(created.roomCode),
    );
    expect(blockedGoodPinRes.status).toBe(429);
    expect((await blockedGoodPinRes.json()).code).toBe('PIN_LOCKED');

    // Create a second room to test successful reclaim + secret rotation
    const createRes2 = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'chain_spin',
      }),
    );
    const created2 = (await createRes2.json()) as {
      roomCode: string;
      playerId: string;
      playerSecret: string;
      hostPin: string;
    };

    const reclaimRes = await reclaimHostPost(
      makeJsonRequest(`http://localhost/api/rooms/${created2.roomCode}/reclaim-host`, 'POST', {
        pin: ` ${created2.hostPin} `,
      }),
      codeContext(created2.roomCode),
    );
    expect(reclaimRes.status).toBe(200);
    const reclaimed = (await reclaimRes.json()) as {
      playerId: string;
      playerSecret: string;
      hostPin: string;
      state: { version: number };
    };
    expect(reclaimed.playerId).toBe(created2.playerId);
    expect(reclaimed.hostPin).toBe(created2.hostPin);
    expect(reclaimed.playerSecret).not.toBe(created2.playerSecret);

    // Old host secret is invalidated for both GET (even with matching ?v=) and POST /action
    const oldHostPollRes = await getRoomGet(
      new Request(
        `http://localhost/api/rooms/${created2.roomCode}?v=${reclaimed.state.version}`,
        { headers: { 'x-player-secret': created2.playerSecret } },
      ),
      codeContext(created2.roomCode),
    );
    expect(oldHostPollRes.status).toBe(403);
    expect((await oldHostPollRes.json()).code).toBe('INVALID_SESSION');

    const oldHostActionRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created2.roomCode}/action`,
        'POST',
        { action: { type: 'update_settings', hostIsPlaying: false } },
        { 'x-player-secret': created2.playerSecret },
      ),
      codeContext(created2.roomCode),
    );
    expect(oldHostActionRes.status).toBe(403);
    expect((await oldHostActionRes.json()).code).toBe('INVALID_SESSION');

    const newHostActionRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created2.roomCode}/action`,
        'POST',
        { action: { type: 'update_settings', hostIsPlaying: false } },
        { 'x-player-secret': reclaimed.playerSecret },
      ),
      codeContext(created2.roomCode),
    );
    expect(newHostActionRes.status).toBe(200);
  });

  it('never leaks unrevealed ownerId or hostPin in raw HTTP JSON during Mystery Box Pick', async () => {
    const createRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'mystery_box',
        hostHint: { emoji: '🎁', word: 'SecretHost' },
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      roomCode: string;
      playerId: string;
      playerSecret: string;
      hostPin: string;
    };

    const mayaJoinRes = await joinRoomPost(
      makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/join`, 'POST', {
        name: 'Maya',
        hint: { emoji: '🍫', word: 'SecretMaya' },
      }),
      codeContext(created.roomCode),
    );
    expect(mayaJoinRes.status).toBe(200);
    const maya = (await mayaJoinRes.json()) as {
      playerId: string;
      playerSecret: string;
      state: { hostPin: string | null };
    };
    expect(maya.state.hostPin).toBeNull();
    expect(JSON.stringify(maya)).not.toContain(created.hostPin);
    expect(JSON.stringify(maya)).not.toContain('SecretHost');

    const benJoinRes = await joinRoomPost(
      makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/join`, 'POST', {
        name: 'Ben',
        hint: { emoji: '☕', word: 'SecretBen' },
      }),
      codeContext(created.roomCode),
    );
    expect(benJoinRes.status).toBe(200);
    const ben = (await benJoinRes.json()) as { playerId: string; playerSecret: string };

    const startRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created.roomCode}/action`,
        'POST',
        { action: { type: 'start_game' } },
        { 'x-player-secret': created.playerSecret },
      ),
      codeContext(created.roomCode),
    );
    expect(startRes.status).toBe(200);

    const guestRes = await getRoomGet(
      new Request(`http://localhost/api/rooms/${created.roomCode}`, {
        headers: { 'x-player-secret': maya.playerSecret },
      }),
      codeContext(created.roomCode),
    );
    expect(guestRes.status).toBe(200);
    const guestBody = (await guestRes.json()) as {
      joined: boolean;
      state: {
        hostPin: string | null;
        mysteryBox: {
          currentPlayerId: string;
          boxes: Array<{
            boxId: string;
            ownerId: string | null;
            ownerName: string | null;
            isMine: boolean;
          }>;
        };
      };
    };
    expect(guestBody.joined).toBe(true);
    expect(guestBody.state.hostPin).toBeNull();
    expect(JSON.stringify(guestBody)).not.toContain(created.hostPin);
    expect(JSON.stringify(guestBody)).not.toContain(created.playerSecret);
    expect(
      guestBody.state.mysteryBox.boxes.every(
        (b) => b.ownerId === null && b.ownerName === null,
      ),
    ).toBe(true);
    expect(guestBody.state.mysteryBox.boxes.filter((b) => b.isMine)).toHaveLength(1);

    // Current player picks a box that isn't theirs; only that opened box reveals its owner
    const currentId = guestBody.state.mysteryBox.currentPlayerId;
    const secretById = new Map([
      [created.playerId, created.playerSecret],
      [maya.playerId, maya.playerSecret],
      [ben.playerId, ben.playerSecret],
    ]);
    const currentSecret = secretById.get(currentId)!;
    const currentViewRes = await getRoomGet(
      new Request(`http://localhost/api/rooms/${created.roomCode}`, {
        headers: { 'x-player-secret': currentSecret },
      }),
      codeContext(created.roomCode),
    );
    const currentView = (await currentViewRes.json()) as {
      state: { mysteryBox: { boxes: Array<{ boxId: string; isMine: boolean }> } };
    };
    const pickTarget = currentView.state.mysteryBox.boxes.find((b) => !b.isMine)!;

    const pickRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created.roomCode}/action`,
        'POST',
        { action: { type: 'pick_box', boxId: pickTarget.boxId } },
        { 'x-player-secret': currentSecret },
      ),
      codeContext(created.roomCode),
    );
    expect(pickRes.status).toBe(200);
    const pickBody = (await pickRes.json()) as {
      state: {
        mysteryBox: {
          boxes: Array<{ boxId: string; ownerId: string | null; ownerName: string | null }>;
        };
      };
    };
    const opened = pickBody.state.mysteryBox.boxes.filter((b) => b.ownerId !== null);
    expect(opened).toHaveLength(1);
    expect(opened[0].boxId).toBe(pickTarget.boxId);
  });

  it('rejects malformed payloads with 400, retries room code collisions, and maps store LOCK_TIMEOUT to 503', async () => {
    // Invalid JSON / non-object JSON
    for (const badBody of ['{not-json', 'null', '[]', '"hello"']) {
      const res = await createRoomPost(
        makeJsonRequest('http://localhost/api/rooms', 'POST', badBody),
      );
      expect(res.status).toBe(400);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect((await res.json()).code).toBe('INVALID_INPUT');
    }

    // Invalid create payload fields
    const badCreateRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'bad_mode',
      }),
    );
    expect(badCreateRes.status).toBe(400);
    expect((await badCreateRes.json()).code).toBe('INVALID_INPUT');

    const badHostPlayingRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'chain_spin',
        hostIsPlaying: null,
      }),
    );
    expect(badHostPlayingRes.status).toBe(400);
    expect((await badHostPlayingRes.json()).code).toBe('INVALID_INPUT');

    // Missing x-player-secret or malformed action payload
    const createRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'chain_spin',
      }),
    );
    const created = (await createRes.json()) as { roomCode: string; playerSecret: string };

    const missingSecretRes = await roomActionPost(
      makeJsonRequest(`http://localhost/api/rooms/${created.roomCode}/action`, 'POST', {
        action: { type: 'spin' },
      }),
      codeContext(created.roomCode),
    );
    expect(missingSecretRes.status).toBe(403);
    expect((await missingSecretRes.json()).code).toBe('INVALID_SESSION');

    const badActionRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${created.roomCode}/action`,
        'POST',
        { action: 'spin' },
        { 'x-player-secret': created.playerSecret },
      ),
      codeContext(created.roomCode),
    );
    expect(badActionRes.status).toBe(400);
    expect((await badActionRes.json()).code).toBe('INVALID_INPUT');

    // Room code collision retries up to 10 times and returns 409 if exhausted
    const createSpy = vi.spyOn(store, 'create').mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    const retryCreateRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'chain_spin',
      }),
    );
    expect(retryCreateRes.status).toBe(201);
    expect(createSpy).toHaveBeenCalledTimes(3);
    createSpy.mockRestore();

    const exhaustedSpy = vi.spyOn(store, 'create').mockResolvedValue(false);
    const exhaustedCreateRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'chain_spin',
      }),
    );
    expect(exhaustedCreateRes.status).toBe(409);
    expect(exhaustedSpy).toHaveBeenCalledTimes(10);
    expect((await exhaustedCreateRes.json()).code).toBe('CONFLICT');
    exhaustedSpy.mockRestore();

    // Scratch & Trade blocked swap returns 200 { state, notice }
    const stHostRes = await createRoomPost(
      makeJsonRequest('http://localhost/api/rooms', 'POST', {
        hostName: 'Host',
        mode: 'scratch_trade',
        hostHint: { emoji: '🎁', word: 'Warm' },
      }),
    );
    const stHost = (await stHostRes.json()) as {
      roomCode: string;
      playerId: string;
      playerSecret: string;
    };
    const stPlayers: Array<{ playerId: string; playerSecret: string }> = [
      { playerId: stHost.playerId, playerSecret: stHost.playerSecret },
    ];
    for (const [name, emoji, word] of [
      ['P2', '🍫', 'Sweet'],
      ['P3', '☕', 'Cozy'],
      ['P4', '🧦', 'Soft'],
    ]) {
      const joinRes = await joinRoomPost(
        makeJsonRequest(`http://localhost/api/rooms/${stHost.roomCode}/join`, 'POST', {
          name,
          hint: { emoji, word },
        }),
        codeContext(stHost.roomCode),
      );
      expect(joinRes.status).toBe(200);
      stPlayers.push((await joinRes.json()) as { playerId: string; playerSecret: string });
    }
    const stStartRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${stHost.roomCode}/action`,
        'POST',
        { action: { type: 'start_game' } },
        { 'x-player-secret': stHost.playerSecret },
      ),
      codeContext(stHost.roomCode),
    );
    expect(stStartRes.status).toBe(200);

    for (const p of stPlayers) {
      const scratchRes = await roomActionPost(
        makeJsonRequest(
          `http://localhost/api/rooms/${stHost.roomCode}/action`,
          'POST',
          { action: { type: 'mark_scratched' } },
          { 'x-player-secret': p.playerSecret },
        ),
        codeContext(stHost.roomCode),
      );
      expect(scratchRes.status).toBe(200);
    }

    const stRoom = await store.get(stHost.roomCode);
    const playerA = stPlayers[0];
    const giftHeldByA = stRoom!.scratchTrade!.gifts[stRoom!.scratchTrade!.holdings[playerA.playerId]];
    const playerB = stPlayers.find((p) => p.playerId === giftHeldByA.ownerId)!;

    const proposeRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${stHost.roomCode}/action`,
        'POST',
        { action: { type: 'propose_trade', toPlayerId: playerB.playerId } },
        { 'x-player-secret': playerA.playerSecret },
      ),
      codeContext(stHost.roomCode),
    );
    expect(proposeRes.status).toBe(200);
    const proposeBody = (await proposeRes.json()) as {
      state: { scratchTrade: { outgoingOffer: { id: string } } };
    };

    const respondRes = await roomActionPost(
      makeJsonRequest(
        `http://localhost/api/rooms/${stHost.roomCode}/action`,
        'POST',
        {
          action: {
            type: 'respond_trade',
            offerId: proposeBody.state.scratchTrade.outgoingOffer.id,
            decision: 'accept',
          },
        },
        { 'x-player-secret': playerB.playerSecret },
      ),
      codeContext(stHost.roomCode),
    );
    expect(respondRes.status).toBe(200);
    const respondBody = (await respondRes.json()) as { notice?: string };
    expect(respondBody.notice).toBe(TRADE_BLOCKED_NOTICE);

    // Store LOCK_TIMEOUT maps to 503
    const busyStore: RoomStore = {
      get: async () => null,
      create: async () => true,
      mutate: async () => {
        throw new RoomStoreError('LOCK_TIMEOUT', 'Lock busy');
      },
      delete: async () => {},
    };
    resetRoomStoreForTests(busyStore);

    const lockTimeoutRes = await joinRoomPost(
      makeJsonRequest('http://localhost/api/rooms/ABCD/join', 'POST', { name: 'Maya' }),
      codeContext('ABCD'),
    );
    expect(lockTimeoutRes.status).toBe(503);
    expect(lockTimeoutRes.headers.get('cache-control')).toBe('no-store');
    expect((await lockTimeoutRes.json()).code).toBe('LOCK_TIMEOUT');

    // Ensure RoomState import stays typed if used in store mock
    const _: RoomState | null = await busyStore.get('ABCD');
    expect(_).toBeNull();
  });
});
