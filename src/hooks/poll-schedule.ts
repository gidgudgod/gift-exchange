import type { RoomPhase } from '@/lib/types';

export type PollPauseReason = 'finished' | 'idle' | 'error';

export type PollScheduleStatus = 'loading' | 'joined' | 'join_required' | 'not_found' | 'error';

export interface PollScheduleInput {
  status: PollScheduleStatus;
  phase: RoomPhase | null;
  playingIntervalMs: number;
  consecutiveErrors: number;
  idleMs: number;
  finishedMs: number;
}

export type PollScheduleDecision =
  | { action: 'poll'; delayMs: number }
  | { action: 'pause'; reason: PollPauseReason }
  | { action: 'stop' };

export const PLAYING_POLL_INTERVAL_MS = 1_750;
export const LOBBY_POLL_INTERVAL_MS = 5_000;
export const JOIN_REQUIRED_POLL_INTERVAL_MS = 10_000;
export const FINISHED_POLL_INTERVAL_MS = 15_000;
export const FINISHED_PAUSE_AFTER_MS = 120_000;
export const IDLE_PAUSE_AFTER_MS = 600_000;
export const ERROR_BACKOFF_DELAYS_MS = [2_000, 4_000, 8_000, 16_000, 30_000] as const;
export const MAX_CONSECUTIVE_ERRORS = 8;

const IDLE_BACKOFF_TIERS: readonly { afterMs: number; minDelayMs: number }[] = [
  { afterMs: 420_000, minDelayMs: 30_000 },
  { afterMs: 300_000, minDelayMs: 10_000 },
  { afterMs: 180_000, minDelayMs: 5_000 },
];

export function sanitizePlayingIntervalMs(rawMs?: number): number {
  if (typeof rawMs === 'number' && Number.isFinite(rawMs) && rawMs > 0) {
    return rawMs;
  }
  return PLAYING_POLL_INTERVAL_MS;
}

function applyIdleEscalation(baseDelayMs: number, idleMs: number): PollScheduleDecision {
  if (idleMs >= IDLE_PAUSE_AFTER_MS) {
    return { action: 'pause', reason: 'idle' };
  }
  for (const tier of IDLE_BACKOFF_TIERS) {
    if (idleMs >= tier.afterMs) {
      return { action: 'poll', delayMs: Math.max(baseDelayMs, tier.minDelayMs) };
    }
  }
  return { action: 'poll', delayMs: baseDelayMs };
}

/**
 * Pure adaptive polling decision: computes next timeout delay or pause/stop state
 * from room status, phase, idle duration, finished duration, and consecutive poll errors.
 */
export function computeNextPoll(input: PollScheduleInput): PollScheduleDecision {
  if (input.status === 'not_found') {
    return { action: 'stop' };
  }

  if (input.consecutiveErrors > 0) {
    if (input.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
      return { action: 'pause', reason: 'error' };
    }
    const idx = Math.min(input.consecutiveErrors - 1, ERROR_BACKOFF_DELAYS_MS.length - 1);
    return { action: 'poll', delayMs: ERROR_BACKOFF_DELAYS_MS[idx] };
  }

  if (input.status === 'error') {
    return { action: 'poll', delayMs: ERROR_BACKOFF_DELAYS_MS[0] };
  }

  if (input.status === 'join_required') {
    return applyIdleEscalation(JOIN_REQUIRED_POLL_INTERVAL_MS, input.idleMs);
  }

  if (input.status === 'joined') {
    if (input.phase === 'finished') {
      if (input.finishedMs >= FINISHED_PAUSE_AFTER_MS) {
        return { action: 'pause', reason: 'finished' };
      }
      return { action: 'poll', delayMs: FINISHED_POLL_INTERVAL_MS };
    }

    if (input.phase === 'lobby') {
      return applyIdleEscalation(LOBBY_POLL_INTERVAL_MS, input.idleMs);
    }

    return applyIdleEscalation(sanitizePlayingIntervalMs(input.playingIntervalMs), input.idleMs);
  }

  return { action: 'poll', delayMs: sanitizePlayingIntervalMs(input.playingIntervalMs) };
}
