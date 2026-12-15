import { CIRCLE_SHUFFLE_PROMPTS } from '@/lib/content';

export type DurationPresetId = 'quick' | 'standard' | 'long';
export type PacePresetId = 'calm' | 'normal' | 'chaotic' | 'manual';

export interface DurationPreset {
  id: DurationPresetId;
  label: string;
  rangeLabel: string;
  minMs: number;
  maxMs: number;
}

export interface PacePreset {
  id: PacePresetId;
  label: string;
  detailLabel: string;
  intervalMs: number | null;
}

export const DURATION_PRESETS: Record<DurationPresetId, DurationPreset> = {
  quick: {
    id: 'quick',
    label: 'Quick',
    rangeLabel: '1–2 min',
    minMs: 60_000,
    maxMs: 120_000,
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    rangeLabel: '2–4 min',
    minMs: 120_000,
    maxMs: 240_000,
  },
  long: {
    id: 'long',
    label: 'Long',
    rangeLabel: '4–6 min',
    minMs: 240_000,
    maxMs: 360_000,
  },
};

export const PACE_PRESETS: Record<PacePresetId, PacePreset> = {
  calm: {
    id: 'calm',
    label: 'Calm',
    detailLabel: 'Every 8s',
    intervalMs: 8000,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    detailLabel: 'Every 5s',
    intervalMs: 5000,
  },
  chaotic: {
    id: 'chaotic',
    label: 'Chaotic',
    detailLabel: 'Every 3.5s',
    intervalMs: 3500,
  },
  manual: {
    id: 'manual',
    label: 'Manual',
    detailLabel: 'Tap only',
    intervalMs: null,
  },
};

function clampClosedUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.5;
  }
  return Math.min(1, Math.max(0, value));
}

function clampHalfOpenUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(0.999999999999, Math.max(0, value));
}

/**
 * Picks a secret round length (in ms) uniformly within the chosen duration preset range.
 */
export function pickSecretDurationMs(
  preset: DurationPresetId,
  random: () => number = Math.random,
): number {
  const { minMs, maxMs } = DURATION_PRESETS[preset];
  const factor = clampClosedUnit(random());
  return Math.round(minMs + factor * (maxMs - minMs));
}

/**
 * Returns a Fisher-Yates shuffled prompt deck, ensuring index 0 never repeats lastPrompt immediately.
 */
export function createShuffledDeck(
  prompts: readonly string[] = CIRCLE_SHUFFLE_PROMPTS,
  lastPrompt?: string,
  random: () => number = Math.random,
): string[] {
  const deck = [...prompts];
  if (deck.length <= 1) {
    return deck;
  }

  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(clampHalfOpenUnit(random()) * (i + 1));
    const current = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = current;
  }

  if (lastPrompt !== undefined && deck[0] === lastPrompt) {
    const swapIndex = 1 + Math.floor(clampHalfOpenUnit(random()) * (deck.length - 1));
    const first = deck[0]!;
    deck[0] = deck[swapIndex]!;
    deck[swapIndex] = first;
  }

  return deck;
}
