'use client';

import { useEffect, useState } from 'react';
import { GiftHintPicker } from '@/components/room/GiftHintPicker';
import {
  ROOM_MODE_LIST,
  ROOM_MODE_MAP,
  validateClientGiftHint,
} from '@/components/room/mode-meta';
import { RoomQrCode } from '@/components/room/RoomQrCode';
import type { GiftHint, RoomAction, SanitizedPlayer, SanitizedRoomState } from '@/lib/types';

export interface LobbyViewProps {
  state: SanitizedRoomState;
  onAction: (action: RoomAction) => Promise<boolean>;
  actionBusy: boolean;
}

function renderPlayerStatusBadge(player: SanitizedPlayer, mode: SanitizedRoomState['mode']) {
  if (!player.isPlaying) {
    return (
      <span className="rounded-full bg-olive-slate text-bone-cream px-3 py-1 text-xs font-semibold">
        MC Only
      </span>
    );
  }
  if (mode === 'chain_spin') {
    return (
      <span className="rounded-full bg-voltage-green text-ink px-3 py-1 text-xs font-semibold">
        Ready
      </span>
    );
  }
  if (player.hasHint) {
    return (
      <span className="rounded-full bg-voltage-green text-ink px-3 py-1 text-xs font-semibold">
        Gift Set
      </span>
    );
  }
  return (
    <span className="rounded-full bg-sand text-ink px-3 py-1 text-xs font-semibold">
      Needs Hint
    </span>
  );
}

/**
 * Anti-spoiler lobby stage with asymmetric desktop QR anchor, chapter mode switcher, host PIN card, and minimum-player start guardrails.
 */
export function LobbyView({ state, onAction, actionBusy }: LobbyViewProps) {
  const [joinUrl, setJoinUrl] = useState(`/room/${state.code}`);
  const [hintDraft, setHintDraft] = useState<GiftHint>(
    () => state.me.hint ?? { emoji: '🎁', word: '' },
  );
  const [hintError, setHintError] = useState<string | null>(null);
  const [isEditingHint, setIsEditingHint] = useState(false);

  useEffect(() => {
    setJoinUrl(`${window.location.origin}/room/${state.code}`);
  }, [state.code]);

  const activeModeMeta = ROOM_MODE_MAP[state.mode];
  const needsMyHint = state.me.isPlaying && state.mode !== 'chain_spin';
  const showHintPicker = needsMyHint && (state.me.hint === null || isEditingHint);

  const hasEnoughPlayers = state.activePlayerCount >= state.minPlayers;
  const hasMissingHints = state.mode !== 'chain_spin' && state.missingHintNames.length > 0;
  const canStartNormally = hasEnoughPlayers && !hasMissingHints;
  const showAutoFillStart = hasEnoughPlayers && hasMissingHints;

  async function handleSaveHint(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHintError(null);

    const checked = validateClientGiftHint(hintDraft);
    if (!checked.valid) {
      setHintError(checked.error);
      return;
    }

    const ok = await onAction({ type: 'update_hint', hint: checked.hint });
    if (ok) {
      setHintDraft(checked.hint);
      setIsEditingHint(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl grid grid-cols-1 md:grid-cols-[320px_1fr] gap-6 items-start">
      <aside className="space-y-4">
        <RoomQrCode roomCode={state.code} joinUrl={joinUrl} />

        {state.hostPin !== null ? (
          <div className="rounded-2xl bg-olive-slate text-bone-cream p-5 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.08em]">
              HOST RECOVERY PIN (KEEP PRIVATE)
            </p>
            <p className="font-mono text-3xl font-bold tracking-[0.12em] tabular-nums">
              {state.hostPin}
            </p>
            <p className="text-xs leading-[1.38] text-bone-cream">
              Keep this private. Enter it on another phone if you lose your host session.
            </p>
          </div>
        ) : null}
      </aside>

      <div className="space-y-6">
        <section className="rounded-2xl bg-sand text-ink p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-3xl bg-ink text-bone-cream px-3 py-1 font-mono text-xs font-medium tabular-nums">
              {state.activePlayerCount} / {state.maxPlayers} ACTIVE
            </span>
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
              Lobby Open
            </span>
          </div>
          <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink break-words">
            {state.roomName}
          </h1>
          <p className="text-sm font-medium text-charcoal">
            {activeModeMeta.title} needs at least{' '}
            <span className="font-mono font-bold tabular-nums">{state.minPlayers}</span> active
            players to start.
          </p>
        </section>

        <section aria-labelledby="lobby-mode-heading" className="space-y-3">
          <h2
            id="lobby-mode-heading"
            className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal"
          >
            Game Mode
          </h2>

          {state.me.isHost ? (
            <div role="group" aria-label="Select game mode" className="space-y-3">
              {ROOM_MODE_LIST.map((option) => {
                const isSelected = state.mode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={actionBusy}
                    onClick={() => {
                      if (!isSelected) {
                        void onAction({ type: 'update_settings', mode: option.id });
                      }
                    }}
                    className={`w-full min-h-12 rounded-2xl px-5 py-4 text-left space-y-1.5 transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-paper-white text-ink border-2 border-ink'
                        : `${option.chapterClass} border-2 border-transparent hover:border-ink`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium tabular-nums">
                        {option.index}
                      </span>
                      {isSelected ? (
                        <span className="rounded-full bg-ink text-bone-cream px-2.5 py-0.5 text-xs font-semibold">
                          Selected
                        </span>
                      ) : null}
                    </div>
                    <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
                      {option.title}
                    </p>
                    <p className="text-sm leading-[1.38]">{option.summary}</p>
                    <p className="text-xs font-semibold tracking-[0.02em] pt-0.5">
                      {option.requirement}
                    </p>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={`rounded-2xl px-5 py-4 space-y-1.5 ${activeModeMeta.chapterClass}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium tabular-nums">
                  {activeModeMeta.index}
                </span>
                <span className="rounded-full bg-paper-white text-ink px-2.5 py-0.5 text-xs font-semibold">
                  Host Selection
                </span>
              </div>
              <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
                {activeModeMeta.title}
              </p>
              <p className="text-sm leading-[1.38]">{activeModeMeta.summary}</p>
            </div>
          )}
        </section>

        {state.me.isHost ? (
          <section className="rounded-2xl bg-sand text-ink p-4 space-y-2.5">
            <p className="text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink">
              Host role
            </p>
            <div role="group" aria-label="Host participation" className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={state.hostIsPlaying}
                disabled={actionBusy}
                onClick={() => {
                  if (!state.hostIsPlaying) {
                    void onAction({ type: 'update_settings', hostIsPlaying: true });
                  }
                }}
                className={`min-h-11 rounded-full px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] border-[1.5px] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed ${
                  state.hostIsPlaying
                    ? 'bg-ink text-bone-cream border-ink'
                    : 'bg-paper-white text-ink border-ink'
                }`}
              >
                Host is participating
              </button>
              <button
                type="button"
                aria-pressed={!state.hostIsPlaying}
                disabled={actionBusy}
                onClick={() => {
                  if (state.hostIsPlaying) {
                    void onAction({ type: 'update_settings', hostIsPlaying: false });
                  }
                }}
                className={`min-h-11 rounded-full px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] border-[1.5px] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed ${
                  !state.hostIsPlaying
                    ? 'bg-ink text-bone-cream border-ink'
                    : 'bg-paper-white text-ink border-ink'
                }`}
              >
                Host / MC only
              </button>
            </div>
          </section>
        ) : null}

        {needsMyHint ? (
          <section
            aria-labelledby="my-hint-heading"
            className="rounded-2xl bg-paper-white border-[1.5px] border-ink p-5 space-y-4"
          >
            {showHintPicker ? (
              <form onSubmit={handleSaveHint} className="space-y-4" noValidate>
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="my-hint-heading"
                    className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em] text-ink"
                  >
                    {state.me.hint === null ? 'Set your gift hint' : 'Update your gift hint'}
                  </h2>
                  {state.me.hint === null ? (
                    <span className="rounded-full bg-sand text-ink px-3 py-1 text-xs font-semibold">
                      Needs Hint
                    </span>
                  ) : null}
                </div>

                <GiftHintPicker
                  value={hintDraft}
                  onChange={(next) => {
                    setHintDraft(next);
                    if (hintError) setHintError(null);
                  }}
                  error={hintError}
                />

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3 text-base font-semibold transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    Save Gift Hint
                  </button>
                  {state.me.hint !== null ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => {
                        setIsEditingHint(false);
                        setHintError(null);
                      }}
                      className="w-full sm:w-auto min-h-12 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-5 py-3 text-base font-semibold text-ink transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2
                      id="my-hint-heading"
                      className="font-sans font-semibold text-lg leading-[1.2] tracking-[-0.02em] text-ink"
                    >
                      Your gift hint
                    </h2>
                    <span className="rounded-full bg-voltage-green text-ink px-3 py-1 text-xs font-semibold">
                      Gift Set
                    </span>
                  </div>
                  <p className="text-sm text-charcoal">
                    Saved privately for this round and hidden from the lobby list.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => {
                    setHintDraft(state.me.hint ?? { emoji: '🎁', word: '' });
                    setHintError(null);
                    setIsEditingHint(true);
                  }}
                  className="min-h-11 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-4 py-2 text-sm font-semibold text-ink transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Edit My Hint
                </button>
              </div>
            )}
          </section>
        ) : null}

        <section aria-labelledby="lobby-roster-heading" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="lobby-roster-heading"
              className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal"
            >
              Players
            </h2>
            <span className="rounded-3xl bg-sand text-ink px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums">
              {state.players.length}
            </span>
          </div>

          <ul className="space-y-2.5">
            {state.players.map((player) => (
              <li
                key={player.id}
                className="rounded-2xl bg-paper-white border-[1.5px] border-ink min-h-12 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-semibold text-base text-ink break-words">
                    {player.name}
                  </span>
                  {player.id === state.me.id ? (
                    <span className="rounded-full bg-sky-tint text-ink px-2.5 py-0.5 text-xs font-semibold">
                      You
                    </span>
                  ) : null}
                  {player.isHost ? (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        player.isPlaying
                          ? 'bg-ink text-bone-cream'
                          : 'bg-olive-slate text-bone-cream'
                      }`}
                    >
                      {player.isPlaying ? 'Host' : 'Host / MC'}
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {renderPlayerStatusBadge(player, state.mode)}

                  {state.me.isHost && !player.isHost ? (
                    <button
                      type="button"
                      aria-label={`Kick ${player.name}`}
                      disabled={actionBusy}
                      onClick={() =>
                        void onAction({ type: 'kick_player', targetPlayerId: player.id })
                      }
                      className="min-h-11 min-w-11 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] hover:bg-crimson px-3 py-2 text-xs font-semibold text-ink transition-[border-width,background-color] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      Kick
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>

        {state.me.isHost ? (
          <section className="space-y-3 pt-1">
            {!hasEnoughPlayers ? (
              <div className="rounded-2xl bg-blush text-ink p-4 text-sm font-medium">
                Need at least {state.minPlayers} active players to start {activeModeMeta.title}{' '}
                ({state.activePlayerCount} active right now).
              </div>
            ) : null}

            {showAutoFillStart ? (
              <div className="rounded-2xl bg-sand text-ink p-4 text-sm font-medium">
                Waiting on gift hints from: {state.missingHintNames.join(', ')}.
              </div>
            ) : null}

            <button
              type="button"
              disabled={!canStartNormally || actionBusy}
              onClick={() => void onAction({ type: 'start_game' })}
              className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              Start Game
            </button>

            {showAutoFillStart ? (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() =>
                  void onAction({ type: 'start_game', autoFillMissingHints: true })
                }
                className="w-full min-h-12 rounded-2xl bg-caution-yellow text-ink border-[1.5px] border-ink hover:border-[3px] px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-[border-width] duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Auto-fill missing hints (🎁 Mystery) &amp; Start
              </button>
            ) : null}
          </section>
        ) : (
          <section className="rounded-2xl bg-sand text-ink p-4 text-base font-medium">
            Waiting for the host to start {activeModeMeta.title}...
          </section>
        )}
      </div>
    </div>
  );
}
