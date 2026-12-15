'use client';

import { useEffect, useState } from 'react';
import { ROOM_MODE_MAP } from '@/components/room/mode-meta';
import { HandoffCard } from '@/components/ui/HandoffCard';
import type { RoomAction, SanitizedRoomState } from '@/lib/types';

export interface ChainSpinViewProps {
  state: SanitizedRoomState;
  onAction: (action: RoomAction) => Promise<boolean>;
  actionBusy: boolean;
}

const WHEEL_WEDGES = [
  { fill: '#ff3d00', textFill: '#0e0e0e' }, // Ember Orange -> Ink
  { fill: '#e7e4d0', textFill: '#0e0e0e' }, // Sand -> Ink
  { fill: '#5900cc', textFill: '#ffffff' }, // Pulse Violet -> Paper White
  { fill: '#cee4cd', textFill: '#0e0e0e' }, // Sage -> Ink
  { fill: '#2835f8', textFill: '#ffffff' }, // Cobalt Blue -> Paper White
  { fill: '#e4d0cd', textFill: '#0e0e0e' }, // Blush -> Ink
  { fill: '#ffff00', textFill: '#0e0e0e' }, // Caution Yellow -> Ink
  { fill: '#cddae4', textFill: '#0e0e0e' }, // Sky Tint -> Ink
] as const;

const WHEEL_CX = 160;
const WHEEL_CY = 170;
const WHEEL_RADIUS = 136;

function getWedgeStyle(index: number, total: number) {
  if (total > 1 && index === total - 1 && index % WHEEL_WEDGES.length === 0) {
    return WHEEL_WEDGES[1]!;
  }
  return WHEEL_WEDGES[index % WHEEL_WEDGES.length]!;
}

function truncateWedgeLabel(name: string, total: number): string {
  const maxLength = total <= 8 ? 12 : total <= 16 ? 9 : total <= 28 ? 6 : 4;
  if (name.length <= maxLength) {
    return name;
  }
  return `${name.slice(0, Math.max(1, maxLength - 1))}…`;
}

/**
 * Mode 01 (Chain Spin) live roulette wheel, turn announcements, host rescue, and finished gift loop.
 */
export function ChainSpinView({ state, onAction, actionBusy }: ChainSpinViewProps) {
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [settledSpinId, setSettledSpinId] = useState<number | null>(
    () => state.chainSpin?.lastSpin?.spinId ?? null,
  );
  const modeMeta = ROOM_MODE_MAP.chain_spin;
  const chainSpin = state.chainSpin;
  const lastSpin = chainSpin?.lastSpin ?? null;
  const lastSpinId = lastSpin?.spinId ?? null;

  useEffect(() => {
    if (lastSpinId === null) {
      if (settledSpinId !== null) {
        setSettledSpinId(null);
      }
      return;
    }

    if (lastSpinId === settledSpinId) {
      return;
    }

    const timerId = window.setTimeout(() => {
      setSettledSpinId(lastSpinId);
    }, 2400);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [lastSpinId, settledSpinId]);

  const nameById = new Map(state.players.map((player) => [player.id, player.name]));
  const getName = (id: string) => nameById.get(id) ?? 'Player';

  if (state.phase === 'finished') {
    return (
      <section className="space-y-6">
        <div className={`rounded-2xl p-5 space-y-2 ${modeMeta.chapterClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-medium tabular-nums">
              {modeMeta.index} · {modeMeta.title}
            </span>
            <span className="rounded-3xl bg-forest-slate text-bone-cream px-3 py-1 font-mono text-xs font-medium tabular-nums">
              LOOP CLOSED
            </span>
          </div>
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

        {chainSpin && chainSpin.chain.length > 0 ? (
          <div className="rounded-2xl bg-paper-white border-[1.5px] border-ink p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em] text-ink">
                Full Gift Loop
              </h2>
              <span className="rounded-3xl bg-sand text-ink px-3 py-1 font-mono text-xs font-medium tabular-nums">
                {String(chainSpin.chain.length).padStart(2, '0')} LINKS
              </span>
            </div>

            <ol className="space-y-2">
              {chainSpin.chain.map((link, index) => {
                const indexLabel = String(index + 1).padStart(2, '0');
                const giverName = getName(link.giverId);
                const receiverName = getName(link.receiverId);
                const involvesMe =
                  link.giverId === state.me.id || link.receiverId === state.me.id;

                return (
                  <li
                    key={`${link.giverId}-${link.receiverId}-${indexLabel}`}
                    className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-3 ${
                      involvesMe ? 'bg-sage text-ink' : 'bg-bone-cream text-ink'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="rounded-3xl bg-ink text-bone-cream px-2.5 py-1 font-mono text-xs font-bold tabular-nums shrink-0">
                        {indexLabel}
                      </span>
                      <p className="min-w-0 text-base font-medium leading-[1.38] tracking-[-0.015em] break-words">
                        <span className="font-semibold">{giverName}</span>{' '}
                        <span aria-hidden="true">→</span>
                        <span className="sr-only">gives to</span>{' '}
                        <span className="font-semibold">{receiverName}</span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </section>
    );
  }

  if (!chainSpin) {
    return (
      <section className="rounded-2xl bg-sand text-ink p-5">
        <p className="text-base leading-[1.38]">Waiting for Chain Spin state...</p>
      </section>
    );
  }

  const currentSpinnerName = getName(chainSpin.currentSpinnerId);
  const startPlayerName = getName(chainSpin.startPlayerId);
  const isMyTurn = state.me.id === chainSpin.currentSpinnerId;
  const hasUnvisited = chainSpin.unvisitedIds.length > 0;
  const isRevealingSpin = lastSpin !== null && lastSpin.spinId !== settledSpinId;

  const rawCandidateIds =
    isRevealingSpin && lastSpin
      ? [...chainSpin.unvisitedIds, lastSpin.selectedId]
      : chainSpin.unvisitedIds;
  const candidateSet = new Set(rawCandidateIds);
  const orderedFromPlayers = state.players
    .map((player) => player.id)
    .filter((id) => candidateSet.has(id));
  const orderedPlayerSet = new Set(orderedFromPlayers);
  const extraIds = [...candidateSet].filter((id) => !orderedPlayerSet.has(id));
  const wheelCandidateIds = [...orderedFromPlayers, ...extraIds];

  let spinRotationDeg = 0;
  if (isRevealingSpin && lastSpin && wheelCandidateIds.length > 0) {
    const selectedIndex = wheelCandidateIds.indexOf(lastSpin.selectedId);
    if (selectedIndex >= 0) {
      const sliceDeg = 360 / wheelCandidateIds.length;
      const midDeg = (selectedIndex + 0.5) * sliceDeg;
      spinRotationDeg = lastSpin.spinId * 1080 + ((360 - midDeg) % 360);
    }
  }

  const turnKey = `${chainSpin.currentSpinnerId}:${chainSpin.lastSpin?.spinId ?? 0}:${chainSpin.unvisitedIds.length}`;
  const isConfirmingRescue = confirmKey === turnKey;

  const liveAnnouncement = chainSpin.lastSpin
    ? hasUnvisited
      ? `${getName(chainSpin.lastSpin.selectedId)}, hand your gift to ${getName(chainSpin.lastSpin.spinnerId)}! Next up: ${getName(chainSpin.lastSpin.selectedId)} spins.`
      : `${getName(chainSpin.lastSpin.selectedId)}, hand your gift to ${getName(chainSpin.lastSpin.spinnerId)}! Next up: ${getName(chainSpin.lastSpin.selectedId)} closes the loop.`
    : `${currentSpinnerName} spins first!`;

  return (
    <section className="space-y-5">
      <div className={`rounded-2xl p-5 space-y-2 ${modeMeta.chapterClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-medium tabular-nums">
            {modeMeta.index} · {modeMeta.title}
          </span>
          <span className="rounded-3xl bg-paper-white text-ink px-3 py-1 font-mono text-xs font-bold tabular-nums">
            {chainSpin.unvisitedIds.length} LEFT
          </span>
        </div>
        <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
          {state.roomName}
        </h1>
        <p role="status" aria-live="polite" className="text-base font-semibold leading-[1.38]">
          {liveAnnouncement}
        </p>
      </div>

      {wheelCandidateIds.length > 0 ? (
        <div className="rounded-2xl bg-paper-white border-[1.5px] border-ink p-4 flex flex-col items-center gap-3">
          <svg
            viewBox="0 0 320 320"
            role="img"
            aria-label={`Chain Spin wheel with ${wheelCandidateIds.length} ${wheelCandidateIds.length === 1 ? 'player' : 'players'}`}
            className="w-full max-w-[300px] h-auto"
          >
            <polygon points="148,6 172,6 160,32" fill="#0e0e0e" />

            <g
              className={
                isRevealingSpin
                  ? 'transition-transform duration-[2400ms] ease-[cubic-bezier(0.12,0.85,0.18,1)] motion-reduce:transition-none'
                  : 'transition-none'
              }
              style={{
                transform: `rotate(${spinRotationDeg}deg)`,
                transformOrigin: `${WHEEL_CX}px ${WHEEL_CY}px`,
              }}
            >
              {wheelCandidateIds.length === 1 ? (
                (() => {
                  const playerId = wheelCandidateIds[0]!;
                  const wedge = getWedgeStyle(0, 1);
                  const playerName = getName(playerId);
                  return (
                    <g key={playerId}>
                      <circle
                        cx={WHEEL_CX}
                        cy={WHEEL_CY}
                        r={WHEEL_RADIUS}
                        fill={wedge.fill}
                        stroke="#0e0e0e"
                        strokeWidth={2}
                      />
                      <text
                        x={WHEEL_CX}
                        y={WHEEL_CY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={wedge.textFill}
                        fontSize={18}
                        fontWeight={700}
                      >
                        {truncateWedgeLabel(playerName, 1)}
                      </text>
                    </g>
                  );
                })()
              ) : (
                <>
                  {wheelCandidateIds.map((playerId, index) => {
                    const total = wheelCandidateIds.length;
                    const sliceDeg = 360 / total;
                    const startDeg = index * sliceDeg;
                    const endDeg = (index + 1) * sliceDeg;
                    const midDeg = (index + 0.5) * sliceDeg;

                    const startRad = ((startDeg - 90) * Math.PI) / 180;
                    const endRad = ((endDeg - 90) * Math.PI) / 180;
                    const x1 = Number((WHEEL_CX + WHEEL_RADIUS * Math.cos(startRad)).toFixed(3));
                    const y1 = Number((WHEEL_CY + WHEEL_RADIUS * Math.sin(startRad)).toFixed(3));
                    const x2 = Number((WHEEL_CX + WHEEL_RADIUS * Math.cos(endRad)).toFixed(3));
                    const y2 = Number((WHEEL_CY + WHEEL_RADIUS * Math.sin(endRad)).toFixed(3));
                    const largeArc = sliceDeg > 180 ? 1 : 0;
                    const wedge = getWedgeStyle(index, total);
                    const fontSize = total <= 8 ? 14 : total <= 16 ? 12 : total <= 28 ? 10 : 8;

                    return (
                      <g key={playerId}>
                        <path
                          d={`M ${WHEEL_CX} ${WHEEL_CY} L ${x1} ${y1} A ${WHEEL_RADIUS} ${WHEEL_RADIUS} 0 ${largeArc} 1 ${x2} ${y2} Z`}
                          fill={wedge.fill}
                          stroke="#0e0e0e"
                          strokeWidth={2}
                        />
                        <text
                          x={WHEEL_CX + WHEEL_RADIUS * 0.62}
                          y={WHEEL_CY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={wedge.textFill}
                          fontSize={fontSize}
                          fontWeight={700}
                          transform={`rotate(${midDeg - 90} ${WHEEL_CX} ${WHEEL_CY})`}
                        >
                          {truncateWedgeLabel(getName(playerId), total)}
                        </text>
                      </g>
                    );
                  })}
                  <circle
                    cx={WHEEL_CX}
                    cy={WHEEL_CY}
                    r={WHEEL_RADIUS}
                    fill="none"
                    stroke="#0e0e0e"
                    strokeWidth={2}
                  />
                  <circle cx={WHEEL_CX} cy={WHEEL_CY} r={14} fill="#0e0e0e" />
                  <circle cx={WHEEL_CX} cy={WHEEL_CY} r={5} fill="#f4e9e1" />
                </>
              )}
            </g>
          </svg>
        </div>
      ) : (
        <div className="rounded-2xl bg-paper-white border-[1.5px] border-ink p-5 text-center space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
            Final Connection
          </p>
          <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em] text-ink break-words">
            {startPlayerName} <span aria-hidden="true">→</span>
            <span className="sr-only">gives to</span> {currentSpinnerName}
          </p>
          <p className="text-base leading-[1.38] text-charcoal">
            Everyone has been spun! {currentSpinnerName} closes the loop to finish the round.
          </p>
        </div>
      )}

      {isMyTurn ? (
        <button
          type="button"
          disabled={actionBusy}
          onClick={() => void onAction({ type: hasUnvisited ? 'spin' : 'close_loop' })}
          className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {actionBusy ? 'Working...' : hasUnvisited ? 'Spin' : 'Close the Loop'}
        </button>
      ) : (
        <div className="rounded-2xl bg-sand text-ink p-4 text-base font-medium leading-[1.38]">
          Waiting for {currentSpinnerName} to {hasUnvisited ? 'spin the wheel' : 'close the loop'}.
        </div>
      )}

      {state.me.isHost ? (
        <div className="rounded-2xl bg-olive-slate text-bone-cream p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.08em]">Host Rescue</p>
          {!isConfirmingRescue ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmKey(turnKey)}
              className="w-full min-h-12 rounded-2xl bg-bone-cream text-ink hover:bg-paper-white px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {hasUnvisited
                ? `Spin for ${currentSpinnerName}`
                : `Close loop for ${currentSpinnerName}`}
            </button>
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => {
                  setConfirmKey(null);
                  void onAction({ type: 'host_spin_for_current' });
                }}
                className="w-full min-h-12 rounded-2xl bg-ember-orange text-ink px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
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

      {chainSpin.chain.length > 0 ? (
        <div className="rounded-2xl bg-sand text-ink p-4 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
            Chain So Far
          </p>
          <ol className="space-y-1.5">
            {chainSpin.chain.map((link, index) => {
              const indexLabel = String(index + 1).padStart(2, '0');
              return (
                <li
                  key={`${link.giverId}-${link.receiverId}-${indexLabel}`}
                  className="flex items-center gap-2.5 text-sm font-medium min-w-0"
                >
                  <span className="rounded-3xl bg-ink text-bone-cream px-2 py-0.5 font-mono text-xs font-bold tabular-nums shrink-0">
                    {indexLabel}
                  </span>
                  <span className="min-w-0 break-words">
                    {getName(link.giverId)} <span aria-hidden="true">→</span>
                    <span className="sr-only">gives to</span> {getName(link.receiverId)}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
