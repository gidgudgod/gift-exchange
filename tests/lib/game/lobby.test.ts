import { describe, expect, it } from 'vitest';
import { MAX_PARTICIPANTS, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@/lib/content';
import type { RoomState } from '@/lib/types';
import { RoomActionError } from '@/lib/game/errors';
import {
  generateHostPin,
  generateRoomCode,
  generateSecret,
  isValidRoomCode,
  normalizeDisplayName,
  normalizeRoomCode,
  disambiguateDisplayName,
  safeEqual,
  validateGiftHint,
} from '@/lib/game/validation';
import {
  createRoomState,
  getActivePlayers,
  getMissingHintPlayers,
  joinRoom,
  kickPlayer,
  playAgain,
  prepareStartGame,
  reclaimHost,
  updateHint,
  updateSettings,
} from '@/lib/game/lobby';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

describe('validation and lobby lifecycle', () => {
  it('disambiguates duplicate names within 24 chars and validates ZWJ emojis & single-word hints', () => {
    expect(normalizeRoomCode(' abcd ')).toBe('ABCD');
    expect(isValidRoomCode('ABCD')).toBe(true);
    expect(isValidRoomCode('abcd')).toBe(false);
    expect(isValidRoomCode('AB0D')).toBe(false);
    expect(isValidRoomCode('ABID')).toBe(false);
    expect(isValidRoomCode('ABC')).toBe(false);

    expect(normalizeDisplayName('  Alice   Smith  ')).toBe('Alice Smith');
    expect(() => normalizeDisplayName('   ')).toThrow(RoomActionError);
    expect(() => normalizeDisplayName('A'.repeat(25))).toThrow(RoomActionError);

    expect(disambiguateDisplayName('  alex  ', ['Alex'])).toBe('alex (2)');
    expect(disambiguateDisplayName('Alex', ['alex', 'Alex (2)'])).toBe('Alex (3)');
    const longDup = disambiguateDisplayName('A'.repeat(24), ['A'.repeat(24)]);
    expect(longDup).toBe(`${'A'.repeat(20)} (2)`);
    expect(longDup.length).toBeLessThanOrEqual(24);

    // Avoid splitting surrogate pairs when truncating near emoji boundaries
    const emojiName = `${'A'.repeat(19)}🎁🎉`;
    const emojiDup = disambiguateDisplayName(emojiName, [emojiName]);
    expect(emojiDup.length).toBeLessThanOrEqual(24);
    expect(emojiDup).toBe(`${'A'.repeat(19)} (2)`);
    expect(emojiDup).not.toMatch(/[\uD800-\uDBFF]$/);

    expect(validateGiftHint({ emoji: '🧑‍🎄', word: '  Cozy ' })).toEqual({
      emoji: '🧑‍🎄',
      word: 'Cozy',
    });
    expect(validateGiftHint({ emoji: '🎁', word: 'A'.repeat(15) })).toEqual({
      emoji: '🎁',
      word: 'A'.repeat(15),
    });
    expect(() => validateGiftHint({ emoji: '🎁', word: 'very cozy' })).toThrow(RoomActionError);
    expect(() => validateGiftHint({ emoji: '🎁', word: 'A'.repeat(16) })).toThrow(RoomActionError);
    expect(() => validateGiftHint({ emoji: '', word: 'Cozy' })).toThrow(RoomActionError);
    expect(() => validateGiftHint({ emoji: '🎁 🍫', word: 'Cozy' })).toThrow(RoomActionError);
    expect(() => validateGiftHint({ emoji: 'A'.repeat(17), word: 'Cozy' })).toThrow(RoomActionError);
    expect(() => validateGiftHint(null)).toThrow(RoomActionError);
  });

  it('generates valid codes, PINs, secrets, and performs constant-time safeEqual without length throws', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(isValidRoomCode(code)).toBe(true);
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch);
      }
      expect(generateHostPin()).toMatch(/^\d{4}$/);
      expect(generateSecret().length).toBeGreaterThanOrEqual(24);
    }

    expect(safeEqual('secret-token-123', 'secret-token-123')).toBe(true);
    expect(safeEqual('secret-token-123', 'secret-token-124')).toBe(false);
    expect(safeEqual('short', 'much-longer-string')).toBe(false);
    expect(safeEqual('much-longer-string', 'short')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
    expect(safeEqual('', 'a')).toBe(false);
  });

  it('enforces 60-participant cap, MC-only exclusion, mode minimums, and 🎁 Mystery auto-fill', () => {
    let { room } = createRoomState({
      code: 'abcd',
      hostName: 'Host',
      mode: 'chain_spin',
      hostIsPlaying: false,
    });
    expect(room.code).toBe('ABCD');
    expect(room.roomName).toBe('Gift Exchange');
    expect(room.hostIsPlaying).toBe(false);
    expect(getActivePlayers(room)).toHaveLength(0);

    for (let i = 1; i <= MAX_PARTICIPANTS; i++) {
      room = joinRoom(room, { name: `G${i}` }).room;
    }
    expect(room.players).toHaveLength(61);
    expect(getActivePlayers(room)).toHaveLength(60);
    expect(() => joinRoom(room, { name: 'G61' })).toThrow(RoomActionError);
    expect(() => joinRoom(room, { name: 'G61' })).toThrowError(
      expect.objectContaining({ code: 'ROOM_FULL', status: 409 }),
    );
    expect(() => updateSettings(room, room.hostId, { hostIsPlaying: true })).toThrowError(
      expect.objectContaining({ code: 'ROOM_FULL', status: 409 }),
    );

    // MC-only host does not count toward minimum players
    let mcRoom = createRoomState({
      code: 'MC01',
      roomName: '   Holiday   Swap  ',
      hostName: 'MC',
      mode: 'chain_spin',
      hostIsPlaying: false,
    }).room;
    expect(mcRoom.roomName).toBe('Holiday Swap');
    mcRoom = joinRoom(joinRoom(mcRoom, { name: 'P1' }).room, { name: 'P2' }).room;
    expect(getActivePlayers(mcRoom)).toHaveLength(2);
    expect(() => prepareStartGame(mcRoom, mcRoom.hostId)).toThrowError(
      expect.objectContaining({ code: 'MIN_PLAYERS_NOT_MET' }),
    );
    expect(() => prepareStartGame(mcRoom, mcRoom.hostId)).toThrowError(/3/);

    let r3 = createRoomState({
      code: 'MIN3',
      hostName: 'H',
      mode: 'chain_spin',
    }).room;
    expect(r3.hostIsPlaying).toBe(true);
    r3 = joinRoom(joinRoom(r3, { name: 'B' }).room, { name: 'C' }).room;
    r3 = updateSettings(r3, r3.hostId, { mode: 'scratch_trade' });
    expect(() => prepareStartGame(r3, r3.hostId)).toThrowError(/4/);
    r3 = updateSettings(r3, r3.hostId, { mode: 'mystery_box' });
    expect(getMissingHintPlayers(r3).map((p) => p.name)).toEqual(['H', 'B', 'C']);
    expect(() => prepareStartGame(r3, r3.hostId)).toThrowError(
      expect.objectContaining({ code: 'MISSING_HINTS', details: { missingNames: ['H', 'B', 'C'] } }),
    );
    const filled = prepareStartGame(r3, r3.hostId, { autoFillMissingHints: true });
    expect(filled.players.every((p) => p.hint?.emoji === '🎁' && p.hint?.word === 'Mystery')).toBe(
      true,
    );

    // autoFillMissingHints preserves existing hints and leaves MC-only host hint null
    let partialMc = createRoomState({
      code: 'MCH2',
      hostName: 'MC',
      mode: 'chain_spin',
      hostIsPlaying: false,
    }).room;
    partialMc = joinRoom(partialMc, { name: 'A', hint: { emoji: '🍫', word: 'Sweet' } }).room;
    partialMc = joinRoom(partialMc, { name: 'B' }).room;
    partialMc = joinRoom(partialMc, { name: 'C' }).room;
    partialMc = updateSettings(partialMc, partialMc.hostId, { mode: 'mystery_box' });
    const partialFilled = prepareStartGame(partialMc, partialMc.hostId, {
      autoFillMissingHints: true,
    });
    expect(partialFilled.players.find((p) => p.id === partialMc.hostId)?.hint).toBeNull();
    expect(partialFilled.players.find((p) => p.name === 'A')?.hint).toEqual({
      emoji: '🍫',
      word: 'Sweet',
    });
    expect(partialFilled.players.find((p) => p.name === 'B')?.hint).toEqual({
      emoji: '🎁',
      word: 'Mystery',
    });
    expect(partialFilled.players.find((p) => p.name === 'C')?.hint).toEqual({
      emoji: '🎁',
      word: 'Mystery',
    });
    expect(() =>
      createRoomState({ code: '   ', hostName: 'H', mode: 'chain_spin' }),
    ).toThrow(RoomActionError);
  });

  it('locks PIN attempts for 60s after 5 wrong guesses, resets on expiry, and rotates host secret on valid reclaim', () => {
    const created = createRoomState({
      code: 'PIN1',
      hostName: 'H',
      mode: 'chain_spin',
      now: 10_000,
    });
    let room = created.room;
    const hostPlayer = created.hostPlayer;
    const bad = room.hostPin === '0000' ? '9999' : '0000';
    for (let i = 0; i < 4; i++) {
      const r = reclaimHost(room, bad, 10_000 + i * 1000);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.locked).toBe(false);
      room = r.room;
    }

    const fifth = reclaimHost(room, bad, 15_000);
    expect(fifth).toMatchObject({ ok: false, locked: true, retryAfterSeconds: 60 });
    expect(reclaimHost(fifth.room, room.hostPin, 40_000)).toMatchObject({
      ok: false,
      locked: true,
      retryAfterSeconds: 35,
    });

    // After lockout expires, a wrong PIN starts failures back at 1 (not immediately locked)
    const afterExpiryWrong = reclaimHost(fifth.room, bad, 75_000);
    expect(afterExpiryWrong).toMatchObject({ ok: false, locked: false });
    expect(afterExpiryWrong.room.pinAttempts).toEqual({
      consecutiveFailures: 1,
      lockedUntil: null,
    });

    const ok = reclaimHost(afterExpiryWrong.room, room.hostPin, 76_000);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.hostPlayer.id).toBe(room.hostId);
      expect(ok.hostPlayer.secret).not.toBe(hostPlayer.secret);
      expect(ok.room.pinAttempts).toEqual({ consecutiveFailures: 0, lockedUntil: null });
      expect(ok.room.players.find((p) => p.id === room.hostId)?.secret).toBe(ok.hostPlayer.secret);
    }
  });

  it('requires hint on join in mystery_box/scratch_trade, rejects self-kick, enforces permissions/phases, and keeps immutability', () => {
    let { room } = createRoomState({
      code: 'LOB1',
      hostName: 'H',
      mode: 'mystery_box',
      hostHint: { emoji: '🎁', word: 'Warm' },
      now: 1_000,
    });
    expect(() => joinRoom(room, { name: 'Maya' })).toThrow(RoomActionError);
    const g = joinRoom(room, { name: 'Maya', hint: { emoji: '🍫', word: 'Sweet' }, now: 2_000 });
    room = g.room;

    // Preserve immutability across all transitions
    const frozenRoom = deepFreeze(structuredClone(room));
    const updatedHintRoom = updateHint(frozenRoom, g.player.id, { emoji: '🧦', word: 'Cozy' }, 3_000);
    expect(updatedHintRoom.players.find((p) => p.id === g.player.id)?.hint).toEqual({
      emoji: '🧦',
      word: 'Cozy',
    });

    // Non-host cannot update settings, kick, start, or playAgain
    expect(() => updateSettings(updatedHintRoom, g.player.id, { mode: 'chain_spin' })).toThrowError(
      expect.objectContaining({ code: 'FORBIDDEN', status: 403 }),
    );
    expect(() => kickPlayer(updatedHintRoom, g.player.id, room.hostId)).toThrowError(
      expect.objectContaining({ code: 'FORBIDDEN', status: 403 }),
    );
    expect(() => prepareStartGame(updatedHintRoom, g.player.id)).toThrowError(
      expect.objectContaining({ code: 'FORBIDDEN', status: 403 }),
    );

    // Self-kick and unknown target kick rejected
    expect(() => kickPlayer(updatedHintRoom, room.hostId, room.hostId)).toThrow(RoomActionError);
    expect(() => kickPlayer(updatedHintRoom, room.hostId, 'missing-id')).toThrow(RoomActionError);

    // Valid kick leaves 1 player
    const afterKick = kickPlayer(updatedHintRoom, room.hostId, g.player.id, 4_000);
    expect(afterKick.players).toHaveLength(1);

    // Phase checks: join, settings, hint, kick blocked once playing; playAgain requires finished
    const playingRoom: RoomState = deepFreeze({ ...afterKick, phase: 'playing' });
    expect(() => joinRoom(playingRoom, { name: 'Late', hint: { emoji: '🎁', word: 'Late' } })).toThrowError(
      expect.objectContaining({ code: 'GAME_ALREADY_STARTED', status: 409 }),
    );
    expect(() => updateSettings(playingRoom, room.hostId, { mode: 'chain_spin' })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PHASE', status: 409 }),
    );
    expect(() => updateHint(playingRoom, room.hostId, { emoji: '🎁', word: 'New' })).toThrowError(
      expect.objectContaining({ code: 'INVALID_PHASE', status: 409 }),
    );
    expect(() => kickPlayer(playingRoom, room.hostId, 'any')).toThrowError(
      expect.objectContaining({ code: 'INVALID_PHASE', status: 409 }),
    );
    expect(() => playAgain(playingRoom, room.hostId)).toThrowError(
      expect.objectContaining({ code: 'INVALID_PHASE', status: 409 }),
    );

    const finishedRoom: RoomState = deepFreeze({
      ...afterKick,
      phase: 'finished',
      chainSpin: {
        startPlayerId: room.hostId,
        currentSpinnerId: room.hostId,
        unvisitedIds: [],
        chain: [],
        lastSpin: null,
        loopClosed: true,
      },
    });
    const reset = playAgain(finishedRoom, room.hostId, 5_000);
    expect(reset.phase).toBe('lobby');
    expect(reset.chainSpin).toBeNull();
    expect(reset.mysteryBox).toBeNull();
    expect(reset.scratchTrade).toBeNull();
    expect(reset.players).toHaveLength(1);
    expect(reset.updatedAt).toBe(5_000);
  });
});
