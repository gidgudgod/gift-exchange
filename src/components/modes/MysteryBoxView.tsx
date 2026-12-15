'use client';

import { useState } from 'react';
import { ROOM_MODE_MAP } from '@/components/room/mode-meta';
import { HandoffCard } from '@/components/ui/HandoffCard';
import type {
  RoomAction,
  SanitizedMysteryBoxEvent,
  SanitizedRoomState,
} from '@/lib/types';

export interface MysteryBoxViewProps {
  state: SanitizedRoomState;
  onAction: (action: RoomAction) => Promise<boolean>;
  actionBusy: boolean;
}

function formatRevealBanner(event: SanitizedMysteryBoxEvent): string {
  switch (event.type) {
    case 'unwrapped':
      return `${event.actorName} unwrapped ${event.emoji} ${event.hint} — brought by ${event.ownerName}!`;
    case 'kept':
      return `${event.actorName} kept ${event.emoji} ${event.hint} — brought by ${event.ownerName}!`;
    case 'swapped':
      return `${event.actorName} swapped with ${event.targetPlayerName ?? 'another player'} for ${event.emoji} ${event.hint} — brought by ${event.ownerName}!`;
  }
}

/**
 * Mode 02 (Mystery Box Pick) tile grid, live unwrap banner, Golden Swap panel, host rescue, and finished handoff.
 */
export function MysteryBoxView({ state, onAction, actionBusy }: MysteryBoxViewProps) {
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const modeMeta = ROOM_MODE_MAP.mystery_box;
  const mysteryBox = state.mysteryBox;

  const nameById = new Map(state.players.map((player) => [player.id, player.name]));
  const getName = (id: string | null) => (id ? (nameById.get(id) ?? 'Player') : 'Player');

  if (!mysteryBox) {
    if (state.phase === 'finished') {
      return (
        <section className="max-w-2xl mx-auto space-y-6">
          <div className={`rounded-2xl p-5 space-y-1.5 ${modeMeta.chapterClass}`}>
            <p className="font-mono text-xs font-medium tabular-nums">
              {modeMeta.index} · {modeMeta.title}
            </p>
            <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
              {state.roomName}
            </h1>
          </div>

          <HandoffCard
            handoff={state.handoff}
            isHost={state.me.isHost}
            isPlaying={state.me.isPlaying}
            onPlayAgain={() => void onAction({ type: 'play_again' })}
            playAgainLoading={actionBusy}
          />
        </section>
      );
    }

    return (
      <section className="max-w-2xl mx-auto rounded-2xl bg-sand text-ink p-5">
        <p className="text-base leading-[1.38]">Waiting for Mystery Box state...</p>
      </section>
    );
  }

  const currentPlayerName = getName(mysteryBox.currentPlayerId);
  const isMyTurn = mysteryBox.currentPlayerId === state.me.id;
  const isFinalTurn =
    mysteryBox.turnOrder.length > 0 &&
    mysteryBox.currentTurnIndex === mysteryBox.turnOrder.length - 1;
  const canPickNow =
    state.phase === 'playing' &&
    mysteryBox.stage === 'picking' &&
    isMyTurn &&
    !actionBusy;

  const rescueKey = `${mysteryBox.stage}:${mysteryBox.currentTurnIndex}:${mysteryBox.currentPlayerId ?? ''}`;
  const isConfirmingRescue = confirmKey === rescueKey;

  const boxByClaimerId = new Map(
    mysteryBox.boxes
      .filter((box) => box.claimedById !== null)
      .map((box) => [box.claimedById as string, box]),
  );

  const counterBadge =
    state.phase === 'finished' || mysteryBox.stage === 'finished'
      ? 'COMPLETE'
      : mysteryBox.stage === 'golden_swap'
        ? 'GOLDEN SWAP'
        : `TURN ${Math.min(mysteryBox.currentTurnIndex + 1, mysteryBox.turnOrder.length)} / ${mysteryBox.turnOrder.length}`;

  const boxesGrid = (
    <div
      role="region"
      aria-label="Mystery boxes"
      className="grid grid-cols-2 sm:grid-cols-3 gap-3"
    >
      {mysteryBox.boxes.map((box) => {
        if (box.claimedById !== null) {
          return (
            <div
              key={box.boxId}
              className="min-w-0 rounded-2xl bg-paper-white text-ink border-[1.5px] border-ink p-4 min-h-[104px] flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <span aria-hidden="true" className="text-[32px] leading-none">
                  {box.emoji}
                </span>
                {box.openedOrder !== null ? (
                  <span className="rounded-3xl bg-sand text-ink px-2 py-0.5 font-mono text-xs font-medium tabular-nums shrink-0">
                    #{box.openedOrder}
                  </span>
                ) : null}
              </div>
              <div className="space-y-1 min-w-0">
                <p className="font-sans font-semibold text-base leading-[1.2] tracking-[-0.02em] text-ink break-words">
                  {box.hint}
                </p>
                <p className="text-xs leading-[1.35] text-charcoal break-words">
                  Brought by {box.ownerName ?? 'Unknown'} · Won by {box.claimedByName ?? 'Unknown'}
                </p>
              </div>
            </div>
          );
        }

        if (box.isMine && !isFinalTurn) {
          return (
            <button
              key={box.boxId}
              type="button"
              disabled
              className="min-w-0 rounded-2xl bg-celadon text-ink border-[1.5px] border-dashed border-ink opacity-75 p-4 min-h-[104px] flex flex-col items-center justify-center gap-1.5 text-center cursor-not-allowed"
            >
              <span aria-hidden="true" className="text-[32px] leading-none">
                {box.emoji}
              </span>
              <span className="font-sans font-semibold text-base leading-[1.2] tracking-[-0.02em] break-words max-w-full">
                {box.hint}
              </span>
              <span className="rounded-full bg-ink text-bone-cream px-2.5 py-0.5 text-xs font-semibold">
                Your gift
              </span>
            </button>
          );
        }

        return (
          <button
            key={box.boxId}
            type="button"
            disabled={!canPickNow}
            onClick={() => void onAction({ type: 'pick_box', boxId: box.boxId })}
            className={`min-w-0 rounded-2xl bg-pulse-violet text-paper-white border-2 border-transparent enabled:hover:border-ink p-4 min-h-[104px] flex flex-col items-center justify-center gap-1.5 text-center transition-colors duration-100 disabled:cursor-not-allowed ${
              actionBusy ? 'disabled:opacity-45' : 'disabled:opacity-80'
            }`}
          >
            <span aria-hidden="true" className="text-[32px] leading-none">
              {box.emoji}
            </span>
            <span className="font-sans font-semibold text-base leading-[1.2] tracking-[-0.02em] break-words max-w-full">
              {box.hint}
            </span>
            {box.isMine && isFinalTurn ? (
              <span className="rounded-full bg-caution-yellow text-ink px-2.5 py-0.5 text-xs font-semibold">
                Your gift · Final box
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (state.phase === 'finished') {
    return (
      <section className="max-w-2xl mx-auto space-y-6">
        <div className={`rounded-2xl p-5 space-y-2 ${modeMeta.chapterClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-medium tabular-nums">
              {modeMeta.index} · {modeMeta.title}
            </span>
            <span className="rounded-3xl bg-paper-white text-ink px-3 py-1 font-mono text-xs font-bold tabular-nums">
              {counterBadge}
            </span>
          </div>
          <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
            {state.roomName}
          </h1>
        </div>

        {mysteryBox.lastEvent ? (
          <div role="status" aria-live="polite" className="rounded-2xl bg-sage text-ink p-4">
            <p className="text-base font-medium leading-[1.38] tracking-[-0.015em]">
              {formatRevealBanner(mysteryBox.lastEvent)}
            </p>
          </div>
        ) : null}

        <HandoffCard
          handoff={state.handoff}
          isHost={state.me.isHost}
          isPlaying={state.me.isPlaying}
          onPlayAgain={() => void onAction({ type: 'play_again' })}
          playAgainLoading={actionBusy}
        />

        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
            All Mystery Boxes
          </h2>
          {boxesGrid}
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-2xl mx-auto space-y-5">
      <div className={`rounded-2xl p-5 space-y-2 ${modeMeta.chapterClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-medium tabular-nums">
            {modeMeta.index} · {modeMeta.title}
          </span>
          <span className="rounded-3xl bg-paper-white text-ink px-3 py-1 font-mono text-xs font-bold tabular-nums">
            {counterBadge}
          </span>
        </div>
        <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
          {state.roomName}
        </h1>
        <p className="text-base font-medium leading-[1.38]">
          {mysteryBox.stage === 'golden_swap'
            ? isMyTurn
              ? 'Golden Swap: make your final choice below.'
              : `Golden Swap: waiting for ${currentPlayerName} to decide.`
            : isMyTurn
              ? 'Your turn! Tap any available mystery box to unwrap it.'
              : `Waiting for ${currentPlayerName} to pick a mystery box.`}
        </p>
      </div>

      {mysteryBox.lastEvent ? (
        <div role="status" aria-live="polite" className="rounded-2xl bg-sage text-ink p-4">
          <p className="text-base font-medium leading-[1.38] tracking-[-0.015em]">
            {formatRevealBanner(mysteryBox.lastEvent)}
          </p>
        </div>
      ) : null}

      {mysteryBox.stage === 'golden_swap' ? (
        <div className="rounded-2xl bg-caution-yellow text-ink p-5 space-y-4">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.08em]">Golden Swap</p>
            {isMyTurn ? (
              mysteryBox.mustSwap ? (
                <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
                  You found your own gift — pick anyone&apos;s gift to swap with!
                </p>
              ) : mysteryBox.validSwapTargetIds.length > 0 ? (
                <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
                  Keep the gift you unwrapped, or swap with another player!
                </p>
              ) : (
                <p className="text-base font-medium leading-[1.38]">
                  No valid swap is available without leaving someone with their own gift.
                </p>
              )
            ) : (
              <p className="text-base font-medium leading-[1.38]">
                {mysteryBox.mustSwap
                  ? `${currentPlayerName} found their own gift and must choose someone to swap with.`
                  : `Waiting for ${currentPlayerName} to decide whether to keep or swap.`}
              </p>
            )}
          </div>

          {isMyTurn ? (
            <div className="space-y-2.5">
              {!mysteryBox.mustSwap && mysteryBox.validSwapTargetIds.length > 0 ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void onAction({ type: 'golden_swap', decision: 'keep' })}
                  className="w-full min-h-12 rounded-2xl bg-forest text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100 hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Keep It
                </button>
              ) : null}

              {!mysteryBox.mustSwap && mysteryBox.validSwapTargetIds.length === 0 ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void onAction({ type: 'golden_swap', decision: 'keep' })}
                  className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Keep &amp; Finish
                </button>
              ) : null}

              {mysteryBox.validSwapTargetIds.map((targetId) => {
                const targetBox = boxByClaimerId.get(targetId);
                const targetName = targetBox?.claimedByName ?? getName(targetId);
                return (
                  <button
                    key={targetId}
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void onAction({
                        type: 'golden_swap',
                        decision: 'swap',
                        targetPlayerId: targetId,
                      })
                    }
                    className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Swap with {targetName}
                    {targetBox ? ` (${targetBox.emoji} ${targetBox.hint})` : ''}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {boxesGrid}

      {state.me.isHost ? (
        <div className="rounded-2xl bg-olive-slate text-bone-cream p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.08em]">Host Rescue</p>
          {!isConfirmingRescue ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmKey(rescueKey)}
              className="w-full min-h-12 rounded-2xl bg-bone-cream text-ink hover:bg-paper-white px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {mysteryBox.stage === 'picking'
                ? `Pick random box for ${currentPlayerName}`
                : `Finish / Auto-swap for ${currentPlayerName}`}
            </button>
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setConfirmKey(null);
                  void onAction({ type: 'host_act_for_current' });
                }}
                className="w-full min-h-12 rounded-2xl bg-caution-yellow text-ink px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Confirm
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmKey(null)}
                className="w-full sm:w-auto min-h-12 rounded-2xl bg-transparent border-[1.5px] border-bone-cream text-bone-cream px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
