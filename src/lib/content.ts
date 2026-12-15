import type { GiftHint, RoomMode } from './types';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const ROOM_CODE_LENGTH = 4;

export const MAX_PARTICIPANTS = 60;

export const DEFAULT_ROOM_TTL_SECONDS = 86400;

export const DEFAULT_FALLBACK_HINT: GiftHint = {
  emoji: '🎁',
  word: 'Mystery',
};

export const TRADE_BLOCKED_NOTICE =
  "That swap can't be completed — try trading with someone else!";

export const MIN_PLAYERS_BY_MODE: Record<RoomMode, number> = {
  chain_spin: 3,
  mystery_box: 3,
  scratch_trade: 4,
};

export const GIFT_EMOJIS: readonly string[] = [
  '🎁',
  '🍫',
  '☕',
  '🧦',
  '🕯️',
  '🧸',
  '📚',
  '🍵',
  '🍪',
  '🌿',
  '🎧',
  '🎲',
  '🎨',
  '🧣',
  '🍯',
  '✨',
  '🥤',
  '🍿',
  '🧩',
  '🛁',
  '🌶️',
  '🌸',
  '🔑',
  '🪩',
];

export const HINT_PRESETS: readonly string[] = [
  'Cozy',
  'Sweet',
  'Useful',
  'Funny',
  'Shiny',
  'Warm',
  'Tasty',
  'Playful',
  'Crafty',
  'Sparkly',
  'Chill',
  'Festive',
];

export const CIRCLE_SHUFFLE_PROMPTS: readonly string[] = [
  'Pass 1 to the left!',
  'Pass 1 to the right!',
  'Pass 2 to the left!',
  'Pass 2 to the right!',
  'Pass 3 to the left!',
  'Pass 3 to the right!',
  'Pass 1 left, then 1 more left!',
  'Pass 1 right, then 1 more right!',
  'Swap with someone wearing glasses!',
  'Swap with someone wearing the same color!',
  'Swap with someone across the circle!',
  'Swap with the person on your left!',
  'Swap with the person on your right!',
  'Coffee or tea drinkers: pass 1 left!',
  'First name A–M: pass 1 right!',
  'First name N–Z: pass 1 left!',
  'Swap with someone wearing cool socks!',
  'Born Jan–Jun: pass 1 to the right!',
  'Born Jul–Dec: pass 1 to the left!',
  'Swap with someone you rarely talk to!',
  'Holding a gift bag? Pass 1 right!',
  'Holding a wrapped box? Pass 1 left!',
  'Swap with a fellow pet lover!',
  'Night owls: pass your gift 2 left!',
  'Early birds: pass your gift 2 right!',
  'Swap with someone born in your season!',
  'Compliment your gift, then pass 1 left!',
  'Pick anyone in the circle to swap with!',
];
