'use client';

import type { HandoffSummary } from '@/lib/types';

export interface HandoffCardProps {
  handoff: HandoffSummary | null;
  isHost: boolean;
  isPlaying: boolean;
  onPlayAgain?: () => void;
  playAgainLoading?: boolean;
}

/**
 * Twin flat poster blocks showing who a player receives from and gives to at round completion.
 */
export function HandoffCard({
  handoff,
  isHost,
  isPlaying,
  onPlayAgain,
  playAgainLoading = false,
}: HandoffCardProps) {
  return (
    <div className="space-y-4">
      {!isPlaying ? (
        <div className="rounded-2xl bg-olive-slate text-bone-cream p-5 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.08em]">MC / Host Only</p>
          <p className="text-base leading-[1.38] tracking-[-0.015em]">
            You hosted this round as MC without exchanging a gift.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0 rounded-2xl bg-forest text-paper-white p-5 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.08em]">
                You receive from
              </p>
              <p className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
                {handoff?.receiveFrom?.name ?? 'Pending'}
              </p>
            </div>
            {handoff?.receiveFrom?.hint ? (
              <div className="inline-flex items-center gap-1.5 self-start rounded-full bg-paper-white text-ink px-3 py-1 text-[13px] font-semibold leading-[1.2] tracking-[0.02em]">
                <span aria-hidden="true">{handoff.receiveFrom.hint.emoji}</span>
                <span>{handoff.receiveFrom.hint.word}</span>
              </div>
            ) : null}
          </div>

          <div className="min-w-0 rounded-2xl bg-cocoa-slate text-bone-cream p-5 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.08em]">
                Give your gift to
              </p>
              <p className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
                {handoff?.giveTo?.name ?? 'Pending'}
              </p>
            </div>
          </div>
        </div>
      )}

      {isHost && onPlayAgain ? (
        <button
          type="button"
          onClick={onPlayAgain}
          disabled={playAgainLoading}
          className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {playAgainLoading ? 'Returning to Lobby...' : 'Play Again (Same Room)'}
        </button>
      ) : null}
    </div>
  );
}
