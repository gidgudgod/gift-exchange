import { describe, expect, it } from 'vitest';
import {
  computeNextPoll,
  sanitizePlayingIntervalMs,
  type PollScheduleDecision,
  type PollScheduleInput,
} from '@/hooks/poll-schedule';

function makeInput(overrides: Partial<PollScheduleInput> = {}): PollScheduleInput {
  return {
    status: 'joined',
    phase: 'playing',
    playingIntervalMs: 1750,
    consecutiveErrors: 0,
    idleMs: 0,
    finishedMs: 0,
    ...overrides,
  };
}

describe('sanitizePlayingIntervalMs', () => {
  it.each([
    { raw: undefined, want: 1750 },
    { raw: 0, want: 1750 },
    { raw: -500, want: 1750 },
    { raw: Number.NaN, want: 1750 },
    { raw: Number.POSITIVE_INFINITY, want: 1750 },
    { raw: 1750, want: 1750 },
    { raw: 500, want: 500 },
  ])('returns $want for playing interval input $raw', ({ raw, want }) => {
    expect(sanitizePlayingIntervalMs(raw)).toBe(want);
  });
});

describe('computeNextPoll', () => {
  it('stops polling when room is not_found regardless of errors or idle duration', () => {
    expect(
      computeNextPoll(
        makeInput({ status: 'not_found', phase: null, consecutiveErrors: 3, idleMs: 900_000 }),
      ),
    ).toEqual({ action: 'stop' });
  });

  it.each<{ name: string; overrides: Partial<PollScheduleInput>; want: PollScheduleDecision }>([
    {
      name: 'playing phase keeps 1750ms base interval',
      overrides: { status: 'joined', phase: 'playing', idleMs: 0 },
      want: { action: 'poll', delayMs: 1750 },
    },
    {
      name: 'lobby phase uses 5000ms base interval',
      overrides: { status: 'joined', phase: 'lobby', idleMs: 0 },
      want: { action: 'poll', delayMs: 5000 },
    },
    {
      name: 'join_required uses 10000ms base interval',
      overrides: { status: 'join_required', phase: null, idleMs: 0 },
      want: { action: 'poll', delayMs: 10000 },
    },
    {
      name: 'finished phase polls at 15000ms before 2-minute cutoff',
      overrides: { status: 'joined', phase: 'finished', finishedMs: 0 },
      want: { action: 'poll', delayMs: 15000 },
    },
    {
      name: 'finished phase still polls at 119999ms',
      overrides: { status: 'joined', phase: 'finished', finishedMs: 119_999 },
      want: { action: 'poll', delayMs: 15000 },
    },
    {
      name: 'finished phase pauses at exactly 120000ms',
      overrides: { status: 'joined', phase: 'finished', finishedMs: 120_000 },
      want: { action: 'pause', reason: 'finished' },
    },
    {
      name: 'finished phase ignores idleMs before 2-minute cutoff',
      overrides: { status: 'joined', phase: 'finished', finishedMs: 30_000, idleMs: 900_000 },
      want: { action: 'poll', delayMs: 15000 },
    },
    {
      name: 'playing stays at 1750ms just below 3-minute idle threshold',
      overrides: { status: 'joined', phase: 'playing', idleMs: 179_999 },
      want: { action: 'poll', delayMs: 1750 },
    },
    {
      name: 'playing steps to 5000ms at 3 minutes idle',
      overrides: { status: 'joined', phase: 'playing', idleMs: 180_000 },
      want: { action: 'poll', delayMs: 5000 },
    },
    {
      name: 'playing stays at 5000ms just below 5 minutes idle',
      overrides: { status: 'joined', phase: 'playing', idleMs: 299_999 },
      want: { action: 'poll', delayMs: 5000 },
    },
    {
      name: 'playing steps to 10000ms at 5 minutes idle',
      overrides: { status: 'joined', phase: 'playing', idleMs: 300_000 },
      want: { action: 'poll', delayMs: 10000 },
    },
    {
      name: 'playing stays at 10000ms just below 7 minutes idle',
      overrides: { status: 'joined', phase: 'playing', idleMs: 419_999 },
      want: { action: 'poll', delayMs: 10000 },
    },
    {
      name: 'playing steps to 30000ms at 7 minutes idle',
      overrides: { status: 'joined', phase: 'playing', idleMs: 420_000 },
      want: { action: 'poll', delayMs: 30000 },
    },
    {
      name: 'playing stays at 30000ms just below 10 minutes idle',
      overrides: { status: 'joined', phase: 'playing', idleMs: 599_999 },
      want: { action: 'poll', delayMs: 30000 },
    },
    {
      name: 'playing pauses due to idle at 10 minutes',
      overrides: { status: 'joined', phase: 'playing', idleMs: 600_000 },
      want: { action: 'pause', reason: 'idle' },
    },
    {
      name: 'lobby stays 5000ms at 3 minutes idle and escalates to 10000ms at 5 minutes',
      overrides: { status: 'joined', phase: 'lobby', idleMs: 300_000 },
      want: { action: 'poll', delayMs: 10000 },
    },
    {
      name: 'lobby pauses due to idle at 10 minutes',
      overrides: { status: 'joined', phase: 'lobby', idleMs: 600_000 },
      want: { action: 'pause', reason: 'idle' },
    },
    {
      name: 'join_required never speeds up during early idle and steps to 30000ms at 7 minutes',
      overrides: { status: 'join_required', phase: null, idleMs: 420_000 },
      want: { action: 'poll', delayMs: 30000 },
    },
    {
      name: 'join_required pauses due to idle at 10 minutes',
      overrides: { status: 'join_required', phase: null, idleMs: 600_000 },
      want: { action: 'pause', reason: 'idle' },
    },
    {
      name: 'custom slower playingIntervalMs never speeds up when entering 3-minute idle tier',
      overrides: { status: 'joined', phase: 'playing', playingIntervalMs: 8000, idleMs: 180_000 },
      want: { action: 'poll', delayMs: 8000 },
    },
    {
      name: 'error backoff failure 1 waits 2000ms even during playing',
      overrides: { status: 'joined', phase: 'playing', consecutiveErrors: 1 },
      want: { action: 'poll', delayMs: 2000 },
    },
    {
      name: 'error backoff failure 2 waits 4000ms',
      overrides: { status: 'joined', phase: 'playing', consecutiveErrors: 2 },
      want: { action: 'poll', delayMs: 4000 },
    },
    {
      name: 'error backoff failure 3 waits 8000ms',
      overrides: { status: 'joined', phase: 'playing', consecutiveErrors: 3 },
      want: { action: 'poll', delayMs: 8000 },
    },
    {
      name: 'error backoff failure 4 waits 16000ms',
      overrides: { status: 'joined', phase: 'playing', consecutiveErrors: 4 },
      want: { action: 'poll', delayMs: 16000 },
    },
    {
      name: 'error backoff failure 5 caps at 30000ms',
      overrides: { status: 'error', phase: null, consecutiveErrors: 5 },
      want: { action: 'poll', delayMs: 30000 },
    },
    {
      name: 'error backoff failure 7 still retries at 30000ms',
      overrides: { status: 'error', phase: null, consecutiveErrors: 7 },
      want: { action: 'poll', delayMs: 30000 },
    },
    {
      name: 'error backoff pauses on failure 8',
      overrides: { status: 'joined', phase: 'playing', consecutiveErrors: 8 },
      want: { action: 'pause', reason: 'error' },
    },
    {
      name: 'error backoff pauses above failure 8',
      overrides: { status: 'error', phase: null, consecutiveErrors: 12 },
      want: { action: 'pause', reason: 'error' },
    },
    {
      name: 'defensive fallback for status error with 0 consecutiveErrors uses 2000ms',
      overrides: { status: 'error', phase: null, consecutiveErrors: 0 },
      want: { action: 'poll', delayMs: 2000 },
    },
  ])('$name', ({ overrides, want }) => {
    expect(computeNextPoll(makeInput(overrides))).toEqual(want);
  });
});
