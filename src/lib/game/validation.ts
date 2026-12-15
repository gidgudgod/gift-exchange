import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@/lib/content';
import type { GiftHint } from '@/lib/types';
import { RoomActionError } from './errors';

const MAX_DISPLAY_NAME_LENGTH = 24;
const MAX_EMOJI_LENGTH = 16;
const WORD_REGEX = /^\S{1,15}$/;
const ROOM_CODE_CHARS = new Set(ROOM_CODE_ALPHABET);

function collapseWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function truncateToCodeUnitsSafe(text: string, maxUnits: number): string {
  if (text.length <= maxUnits) {
    return text.trimEnd();
  }
  let result = '';
  for (const cp of text) {
    if (result.length + cp.length > maxUnits) {
      break;
    }
    result += cp;
  }
  return result.trimEnd();
}

export function normalizeRoomCode(input: string): string {
  return typeof input === 'string' ? input.trim().toUpperCase() : '';
}

export function isValidRoomCode(code: string): boolean {
  if (typeof code !== 'string' || code.length !== ROOM_CODE_LENGTH) {
    return false;
  }
  for (const ch of code) {
    if (!ROOM_CODE_CHARS.has(ch)) {
      return false;
    }
  }
  return true;
}

export function normalizeDisplayName(input: string): string {
  if (typeof input !== 'string') {
    throw new RoomActionError('INVALID_INPUT', 'Display name is required.', 400);
  }
  const normalized = collapseWhitespace(input);
  if (normalized.length < 1 || normalized.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new RoomActionError(
      'INVALID_INPUT',
      `Display name must be between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`,
      400,
    );
  }
  return normalized;
}

export function disambiguateDisplayName(name: string, existingNames: string[]): string {
  const normalized = normalizeDisplayName(name);
  const existing = new Set(existingNames.map((entry) => collapseWhitespace(entry).toLowerCase()));

  if (!existing.has(normalized.toLowerCase())) {
    return normalized;
  }

  for (let suffixNum = 2; ; suffixNum++) {
    const suffix = ` (${suffixNum})`;
    const maxBaseUnits = MAX_DISPLAY_NAME_LENGTH - suffix.length;
    const base = truncateToCodeUnitsSafe(normalized, maxBaseUnits);
    const candidate = `${base}${suffix}`;
    if (!existing.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

export function validateGiftHint(hint: unknown): GiftHint {
  if (!hint || typeof hint !== 'object') {
    throw new RoomActionError(
      'INVALID_INPUT',
      'Gift hint must include an emoji and a 1-word hint.',
      400,
    );
  }

  const rawEmoji = (hint as { emoji?: unknown }).emoji;
  const rawWord = (hint as { word?: unknown }).word;
  if (typeof rawEmoji !== 'string' || typeof rawWord !== 'string') {
    throw new RoomActionError(
      'INVALID_INPUT',
      'Gift hint must include an emoji and a 1-word hint.',
      400,
    );
  }

  const emoji = rawEmoji.trim();
  if (emoji.length === 0 || emoji.length > MAX_EMOJI_LENGTH || /\s/.test(emoji)) {
    throw new RoomActionError(
      'INVALID_INPUT',
      'Please choose a single gift emoji without spaces.',
      400,
    );
  }

  const word = rawWord.trim();
  if (!WORD_REGEX.test(word)) {
    throw new RoomActionError(
      'INVALID_INPUT',
      'Gift hint must be a single word up to 15 characters.',
      400,
    );
  }

  return { emoji, word };
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function generateHostPin(): string {
  return String(randomInt(0, 10_000)).padStart(4, '0');
}

export function generateSecret(): string {
  return randomBytes(24).toString('base64url');
}

/** Constant-time string comparison safe against unequal UTF-8 byte lengths. */
export function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
