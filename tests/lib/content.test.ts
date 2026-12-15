import { describe, expect, it } from 'vitest';
import {
  CIRCLE_SHUFFLE_PROMPTS,
  DEFAULT_FALLBACK_HINT,
  DEFAULT_ROOM_TTL_SECONDS,
  GIFT_EMOJIS,
  HINT_PRESETS,
  MAX_PARTICIPANTS,
  MIN_PLAYERS_BY_MODE,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '@/lib/content';

describe('content constants', () => {
  it('pins unambiguous alphabet, limits, TTL, and fallback hint from spec', () => {
    expect(ROOM_CODE_LENGTH).toBe(4);
    expect(ROOM_CODE_ALPHABET).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789');
    for (const bad of ['0', 'O', '1', 'I', 'L']) {
      expect(ROOM_CODE_ALPHABET).not.toContain(bad);
    }
    expect(MIN_PLAYERS_BY_MODE).toEqual({
      chain_spin: 3,
      mystery_box: 3,
      scratch_trade: 4,
    });
    expect(MAX_PARTICIPANTS).toBe(60);
    expect(DEFAULT_ROOM_TTL_SECONDS).toBe(86400);
    expect(DEFAULT_FALLBACK_HINT).toEqual({ emoji: '🎁', word: 'Mystery' });
  });

  it('provides 24 unique emojis, single-word presets including spec chips, and 25-30 unique prompts', () => {
    expect(GIFT_EMOJIS).toHaveLength(24);
    expect(new Set(GIFT_EMOJIS).size).toBe(24);
    expect(HINT_PRESETS).toEqual(
      expect.arrayContaining(['Cozy', 'Sweet', 'Useful', 'Funny', 'Shiny']),
    );
    for (const word of HINT_PRESETS) {
      expect(word).toMatch(/^\S{1,15}$/);
    }
    expect(CIRCLE_SHUFFLE_PROMPTS.length).toBeGreaterThanOrEqual(25);
    expect(CIRCLE_SHUFFLE_PROMPTS.length).toBeLessThanOrEqual(30);
    expect(new Set(CIRCLE_SHUFFLE_PROMPTS).size).toBe(CIRCLE_SHUFFLE_PROMPTS.length);
  });
});
