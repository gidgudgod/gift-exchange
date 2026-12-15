'use client';

import { useId } from 'react';
import { GIFT_EMOJIS, HINT_PRESETS } from '@/lib/content';
import type { GiftHint } from '@/lib/types';

export interface GiftHintPickerProps {
  value: GiftHint;
  onChange: (next: GiftHint) => void;
  error?: string | null;
}

/**
 * Emoji + 1-word hint selector with 24 curated tiles, custom emoji input, and 1-tap preset chips.
 */
export function GiftHintPicker({ value, onChange, error }: GiftHintPickerProps) {
  const customEmojiId = useId();
  const hintWordId = useId();
  const normalizedWord = value.word.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink">
          Choose a gift emoji
        </p>
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
          {GIFT_EMOJIS.map((emoji) => {
            const isSelected = value.emoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                aria-label={`Gift emoji ${emoji}`}
                aria-pressed={isSelected}
                onClick={() => onChange({ ...value, emoji })}
                className={`min-h-11 min-w-11 rounded-2xl border-[1.5px] border-ink text-xl flex items-center justify-center transition-colors duration-100 ${
                  isSelected
                    ? 'bg-ink text-bone-cream'
                    : 'bg-paper-white text-ink hover:bg-sand'
                }`}
              >
                <span aria-hidden="true">{emoji}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={customEmojiId}
          className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink"
        >
          Or type a custom emoji
        </label>
        <input
          id={customEmojiId}
          type="text"
          maxLength={16}
          value={value.emoji}
          onChange={(e) => onChange({ ...value, emoji: e.target.value.replace(/\s+/g, '') })}
          placeholder="🎁"
          className={`w-full min-h-12 rounded-2xl bg-paper-white px-4 py-3 text-base text-ink border-[1.5px] ${
            error ? 'border-crimson' : 'border-ink'
          }`}
        />
      </div>

      <div className="space-y-2">
        <div className="space-y-1.5">
          <label
            htmlFor={hintWordId}
            className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink"
          >
            1-word gift hint
          </label>
          <input
            id={hintWordId}
            type="text"
            maxLength={15}
            value={value.word}
            onChange={(e) => onChange({ ...value, word: e.target.value })}
            placeholder="e.g. Cozy"
            className={`w-full min-h-12 rounded-2xl bg-paper-white px-4 py-3 text-base text-ink border-[1.5px] ${
              error ? 'border-crimson' : 'border-ink'
            }`}
          />
          <p className="text-xs text-charcoal">Single word, up to 15 characters (no spaces).</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {HINT_PRESETS.map((preset) => {
            const isSelected = normalizedWord === preset.toLowerCase();
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onChange({ ...value, word: preset })}
                className={`min-h-11 rounded-full px-3.5 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] border-[1.5px] transition-colors duration-100 ${
                  isSelected
                    ? 'bg-ink text-bone-cream border-ink'
                    : 'bg-sand text-ink border-transparent hover:border-ink'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-2xl bg-blush border-[1.5px] border-crimson text-ink px-4 py-3 text-sm font-medium"
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
