'use client';

import { useState } from 'react';
import { ScratchCard } from '@/components/modes/ScratchCard';
import { ROOM_MODE_MAP } from '@/components/room/mode-meta';
import { HandoffCard } from '@/components/ui/HandoffCard';
import type { RoomAction, SanitizedRoomState, SanitizedScratchPlayer } from '@/lib/types';

export interface ScratchTradeViewProps {
  state: SanitizedRoomState;
  onAction: (action: RoomAction) => Promise<boolean>;
  actionBusy: boolean;
}

interface ChapterHeaderProps {
  badge: string;
  roomName: string;
  subtitle?: string;
}

function ChapterHeader({ badge, roomName, subtitle }: ChapterHeaderProps) {
  const modeMeta = ROOM_MODE_MAP.scratch_trade;
  return (
    <div className={`rounded-2xl p-5 space-y-2 ${modeMeta.chapterClass}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-medium tabular-nums">
          {modeMeta.index} · {modeMeta.title}
        </span>
        <span className="rounded-3xl bg-paper-white text-ink px-3 py-1 font-mono text-xs font-bold tabular-nums">
          {badge}
        </span>
      </div>
      <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
        {roomName}
      </h1>
      {subtitle ? <p className="text-base leading-[1.38]">{subtitle}</p> : null}
    </div>
  );
}

interface HostRevealBarProps {
  scratchedCount: number;
  readyCount: number;
  totalPlayers: number;
  actionBusy: boolean;
  onReveal: () => void;
}

function HostRevealBar({
  scratchedCount,
  readyCount,
  totalPlayers,
  actionBusy,
  onReveal,
}: HostRevealBarProps) {
  const [confirmReveal, setConfirmReveal] = useState(false);
  const allReady = scratchedCount >= totalPlayers && readyCount >= totalPlayers;
  const showingConfirm = confirmReveal && !allReady;

  return (
    <div className="rounded-2xl bg-plum-slate text-bone-cream p-5 space-y-3">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.08em]">Host Controls</p>
        <p className="font-mono text-sm font-medium tabular-nums">
          {scratchedCount} / {totalPlayers} scratched · {readyCount} / {totalPlayers} ready
        </p>
      </div>

      {!showingConfirm ? (
        <button
          type="button"
          disabled={actionBusy}
          onClick={() => {
            if (allReady) {
              onReveal();
            } else {
              setConfirmReveal(true);
            }
          }}
          className="w-full min-h-12 rounded-2xl bg-bone-cream text-ink hover:bg-paper-white px-5 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
        >
          Lock &amp; Reveal
        </button>
      ) : (
        <div className="space-y-2.5">
          <p className="text-sm leading-[1.38] text-bone-cream">
            Not everyone has scratched or marked Ready yet. Reveal all gifts anyway?
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => {
                setConfirmReveal(false);
                onReveal();
              }}
              className="w-full min-h-12 rounded-2xl bg-caution-yellow text-ink px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Confirm Reveal
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmReveal(false)}
              className="w-full sm:w-auto min-h-12 rounded-2xl bg-transparent border-[1.5px] border-bone-cream text-bone-cream px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function getStatusPill(player: SanitizedScratchPlayer): { label: string; className: string } {
  if (!player.scratched) {
    return { label: 'Scratching', className: 'bg-sand text-ink' };
  }
  if (player.ready) {
    return { label: 'Ready', className: 'bg-voltage-green text-ink' };
  }
  return { label: 'Open to Trade', className: 'bg-sky-tint text-ink' };
}

/**
 * Mode 03 (Scratch & Trade) card reveal, 1-on-1 Trading Floor, Plum Slate host Lock & Reveal bar, and final reveal grid.
 */
export function ScratchTradeView({ state, onAction, actionBusy }: ScratchTradeViewProps) {
  const scratchTrade = state.scratchTrade;

  if (!scratchTrade) {
    if (state.phase === 'finished') {
      return (
        <section className="space-y-6">
          <ChapterHeader badge="REVEALED" roomName={state.roomName} />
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
      <section className="rounded-2xl bg-sand text-ink p-5">
        <p className="text-base leading-[1.38]">Waiting for Scratch &amp; Trade state...</p>
      </section>
    );
  }

  if (state.phase === 'finished' || scratchTrade.revealed) {
    return (
      <section className="space-y-6">
        <ChapterHeader badge="REVEALED" roomName={state.roomName} />

        <HandoffCard
          handoff={state.handoff}
          isHost={state.me.isHost}
          isPlaying={state.me.isPlaying}
          onPlayAgain={() => void onAction({ type: 'play_again' })}
          playAgainLoading={actionBusy}
        />

        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
            All Final Gifts
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {scratchTrade.players.map((player) => {
              const isMe = player.id === state.me.id;
              return (
                <div
                  key={player.id}
                  className={`min-w-0 rounded-2xl bg-paper-white text-ink p-4 space-y-2 ${
                    isMe ? 'border-2 border-ink' : 'border-[1.5px] border-ink'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-sans font-semibold text-base text-ink break-words">
                      {player.name}
                    </span>
                    {isMe ? (
                      <span className="rounded-full bg-sky-tint text-ink px-2.5 py-0.5 text-xs font-semibold">
                        You
                      </span>
                    ) : null}
                  </div>
                  {player.heldGift ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span aria-hidden="true" className="text-[28px] leading-none">
                          {player.heldGift.emoji}
                        </span>
                        <span className="font-sans font-semibold text-base text-ink">
                          {player.heldGift.hint}
                        </span>
                      </div>
                      <p className="text-xs leading-[1.35] text-charcoal break-words">
                        Brought by {player.heldGift.ownerName ?? 'Unknown'}
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  if (state.me.isPlaying && !scratchTrade.myScratched) {
    return (
      <section className="space-y-5">
        <ChapterHeader
          badge="SCRATCH CARD"
          roomName={state.roomName}
          subtitle="Rub the matte card below to uncover your gift hint. Your giver stays secret until the host reveals."
        />

        <ScratchCard
          emoji={scratchTrade.myGift?.emoji ?? '🎁'}
          hint={scratchTrade.myGift?.hint ?? 'Mystery'}
          busy={actionBusy}
          onScratched={() => void onAction({ type: 'mark_scratched' })}
        />

        {state.me.isHost ? (
          <HostRevealBar
            scratchedCount={scratchTrade.scratchedCount}
            readyCount={scratchTrade.readyCount}
            totalPlayers={scratchTrade.totalPlayers}
            actionBusy={actionBusy}
            onReveal={() => void onAction({ type: 'host_reveal' })}
          />
        ) : null}
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <ChapterHeader
        badge="TRADING FLOOR"
        roomName={state.roomName}
        subtitle={
          state.me.isPlaying
            ? 'Offer 1-on-1 swaps below or mark Ready once you want to keep your gift.'
            : 'Watch everyone scratch and trade at their own pace before revealing.'
        }
      />

      {!state.me.isPlaying ? (
        <div className="rounded-2xl bg-olive-slate text-bone-cream p-5 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.08em]">MC / Host Only</p>
          <p className="text-base leading-[1.38] tracking-[-0.015em]">
            You are hosting this round as MC without holding a gift. Tap Lock &amp; Reveal below
            when the room is ready.
          </p>
        </div>
      ) : null}

      {state.me.isPlaying && scratchTrade.incomingOffers.length > 0 ? (
        <div className="space-y-3" aria-label="Incoming swap offers">
          {scratchTrade.incomingOffers.map((offer) => (
            <div
              key={offer.id}
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-caution-yellow text-ink p-5 space-y-3"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.08em]">
                Incoming Swap Offer
              </p>
              <p className="font-sans font-semibold text-base leading-[1.38] text-ink">
                {offer.fromPlayerName} wants to swap their {offer.fromGift.emoji}{' '}
                {offer.fromGift.hint} for your {offer.toGift.emoji} {offer.toGift.hint}
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    void onAction({
                      type: 'respond_trade',
                      offerId: offer.id,
                      decision: 'accept',
                    })
                  }
                  className="min-h-11 flex-1 rounded-2xl bg-forest text-paper-white hover:opacity-90 px-4 py-2.5 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Accept
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    void onAction({
                      type: 'respond_trade',
                      offerId: offer.id,
                      decision: 'decline',
                    })
                  }
                  className="min-h-11 flex-1 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] text-ink px-4 py-2.5 text-base font-semibold tracking-[-0.015em] transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {state.me.isPlaying && scratchTrade.myGift ? (
        <div className="rounded-2xl bg-cobalt-blue text-paper-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.08em]">
              Your Held Gift
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                scratchTrade.myReady ? 'bg-voltage-green text-ink' : 'bg-sky-tint text-ink'
              }`}
            >
              {scratchTrade.myReady ? 'Ready' : 'Open to Trade'}
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <span aria-hidden="true" className="text-[40px] leading-none">
              {scratchTrade.myGift.emoji}
            </span>
            <div className="min-w-0">
              <p className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
                {scratchTrade.myGift.hint}
              </p>
              <p className="text-sm text-bone-cream">
                Giver stays secret until the host locks &amp; reveals.
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-pressed={scratchTrade.myReady}
            disabled={actionBusy}
            onClick={() => void onAction({ type: 'set_ready', ready: !scratchTrade.myReady })}
            className={`w-full min-h-12 rounded-2xl px-5 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed ${
              scratchTrade.myReady
                ? 'bg-forest text-paper-white border-2 border-ink hover:opacity-90'
                : 'bg-paper-white text-ink border-[1.5px] border-ink hover:border-[3px]'
            }`}
          >
            {scratchTrade.myReady ? "I'm Happy / Ready ✓" : "I'm Happy / Ready"}
          </button>
        </div>
      ) : null}

      {state.me.isPlaying && scratchTrade.outgoingOffer ? (
        <div className="rounded-2xl bg-sky-tint text-ink p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.08em]">
              Outgoing Swap Offer
            </p>
            <p className="text-base font-medium leading-[1.38] break-words">
              Offered {scratchTrade.outgoingOffer.fromGift.emoji}{' '}
              {scratchTrade.outgoingOffer.fromGift.hint} to{' '}
              {scratchTrade.outgoingOffer.toPlayerName} for{' '}
              {scratchTrade.outgoingOffer.toGift.emoji} {scratchTrade.outgoingOffer.toGift.hint}
            </p>
          </div>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() =>
              void onAction({ type: 'cancel_trade', offerId: scratchTrade.outgoingOffer!.id })
            }
            className="min-h-11 shrink-0 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-4 py-2 text-sm font-semibold text-ink transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Cancel Offer
          </button>
        </div>
      ) : null}

      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
          Trading Floor
        </h2>
        <ul className="space-y-2.5">
          {scratchTrade.players.map((player) => {
            const isMe = player.id === state.me.id;
            const statusPill = getStatusPill(player);
            const canOfferSwap =
              state.me.isPlaying && scratchTrade.myScratched && !isMe && player.scratched;
            const alreadyOffered = scratchTrade.outgoingOffer?.toPlayerId === player.id;

            return (
              <li
                key={player.id}
                className="rounded-2xl bg-paper-white border-[1.5px] border-ink p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-sans font-semibold text-base text-ink break-words">
                      {player.name}
                    </span>
                    {isMe ? (
                      <span className="rounded-full bg-sky-tint text-ink px-2.5 py-0.5 text-xs font-semibold">
                        You
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${statusPill.className}`}
                    >
                      {statusPill.label}
                    </span>
                  </div>

                  {player.heldGift ? (
                    <p className="text-sm font-medium text-charcoal">
                      <span aria-hidden="true" className="mr-1.5">
                        {player.heldGift.emoji}
                      </span>
                      <span>{player.heldGift.hint}</span>
                    </p>
                  ) : (
                    <p className="text-sm text-charcoal">Card hidden until scratched</p>
                  )}
                </div>

                {canOfferSwap ? (
                  <button
                    type="button"
                    disabled={actionBusy || alreadyOffered}
                    onClick={() =>
                      void onAction({ type: 'propose_trade', toPlayerId: player.id })
                    }
                    className="min-h-11 shrink-0 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-4 py-2 text-sm font-semibold text-ink transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {alreadyOffered ? 'Offer Sent' : 'Offer Swap'}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {state.me.isHost ? (
        <HostRevealBar
          scratchedCount={scratchTrade.scratchedCount}
          readyCount={scratchTrade.readyCount}
          totalPlayers={scratchTrade.totalPlayers}
          actionBusy={actionBusy}
          onReveal={() => void onAction({ type: 'host_reveal' })}
        />
      ) : null}
    </section>
  );
}
