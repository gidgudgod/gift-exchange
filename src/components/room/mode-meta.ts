import type { GiftHint, RoomMode } from '@/lib/types';

export interface RoomModeMeta {
  id: RoomMode;
  index: string;
  title: string;
  summary: string;
  requirement: string;
  chapterClass: string;
  pipClass: string;
}

export const ROOM_MODE_LIST: readonly RoomModeMeta[] = [
  {
    id: 'chain_spin',
    index: '01',
    title: 'Chain Spin',
    summary: 'Spin the live wheel turn-by-turn until everyone forms one unbroken gift loop.',
    requirement: '3+ players · No gift hints needed',
    chapterClass: 'bg-ember-orange text-ink',
    pipClass: 'bg-ember-orange',
  },
  {
    id: 'mystery_box',
    index: '02',
    title: 'Mystery Box Pick',
    summary: 'Unwrap gifts by emoji + 1-word hint, ending with the Golden Swap.',
    requirement: '3+ players · Gift hints required',
    chapterClass: 'bg-pulse-violet text-paper-white',
    pipClass: 'bg-pulse-violet',
  },
  {
    id: 'scratch_trade',
    index: '03',
    title: 'Scratch & Trade',
    summary: 'Scratch your mystery card and swap 1-on-1 at your own pace before the reveal.',
    requirement: '4+ players · Gift hints required',
    chapterClass: 'bg-cobalt-blue text-paper-white',
    pipClass: 'bg-cobalt-blue',
  },
];

export const ROOM_MODE_MAP: Record<RoomMode, RoomModeMeta> = {
  chain_spin: ROOM_MODE_LIST[0]!,
  mystery_box: ROOM_MODE_LIST[1]!,
  scratch_trade: ROOM_MODE_LIST[2]!,
};

const WORD_REGEX = /^\S{1,15}$/;
const MAX_EMOJI_LENGTH = 16;

export function validateClientGiftHint(
  hint: GiftHint,
): { valid: true; hint: GiftHint } | { valid: false; error: string } {
  const emoji = hint.emoji.trim();
  const word = hint.word.trim();

  if (emoji.length === 0 || emoji.length > MAX_EMOJI_LENGTH || /\s/.test(emoji)) {
    return { valid: false, error: 'Please choose a single gift emoji without spaces.' };
  }

  if (!WORD_REGEX.test(word)) {
    return {
      valid: false,
      error: 'Please enter or tap a 1-word gift hint (up to 15 characters).',
    };
  }

  return { valid: true, hint: { emoji, word } };
}
