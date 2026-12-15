'use client';

import Link from 'next/link';
import { ChainSpinView } from '@/components/modes/ChainSpinView';
import { MysteryBoxView } from '@/components/modes/MysteryBoxView';
import { JoinOrReclaimView } from '@/components/room/JoinOrReclaimView';
import { LobbyView } from '@/components/room/LobbyView';
import { ROOM_MODE_MAP } from '@/components/room/mode-meta';
import { HandoffCard } from '@/components/ui/HandoffCard';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { useRoomPoll } from '@/hooks/useRoomPoll';

export interface RoomClientProps {
  roomCode: string;
}

/**
 * Top-level client shell for /room/[code] coordinating polling, session gating, lobby, and round transitions.
 */
export function RoomClient({ roomCode }: RoomClientProps) {
  const normalizedCode = roomCode.trim().toUpperCase();
  const {
    status,
    state,
    preview,
    notice,
    errorMessage,
    sessionExpiredMessage,
    actionBusy,
    clearNotice,
    applyJoinedSession,
    runAction,
    refreshNow,
  } = useRoomPoll(normalizedCode);

  const activeMode = state?.mode ?? preview?.mode ?? null;
  const modeMeta = activeMode ? ROOM_MODE_MAP[activeMode] : null;

  const containerWidthClass =
    status === 'joined' && state?.phase === 'lobby'
      ? 'max-w-4xl'
      : status === 'joined' && state?.mode === 'mystery_box' && state.phase !== 'lobby'
        ? 'max-w-2xl'
        : 'max-w-md';

  return (
    <div className="min-h-dvh bg-bone-cream text-ink">
      <header
        className={`mx-auto w-full ${containerWidthClass} px-4 py-4 flex items-center justify-between gap-3`}
      >
        <Link
          href="/"
          className="min-h-11 inline-flex items-center text-[17px] sm:text-[18px] font-bold tracking-[-0.015em] text-ink hover:underline"
        >
          Gift Exchange
        </Link>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-3xl bg-paper-white border-[1.5px] border-ink px-3 py-1">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${modeMeta ? modeMeta.pipClass : 'bg-sand'}`}
            />
            <span className="font-mono text-sm font-bold tracking-[0.12em] tabular-nums text-ink">
              {normalizedCode}
            </span>
          </span>

          <Link
            href="/"
            className="min-h-11 inline-flex items-center justify-center rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-3.5 py-2 text-sm font-semibold text-ink transition-[border-width] duration-100"
          >
            Home
          </Link>
        </div>
      </header>

      <main className={`mx-auto w-full ${containerWidthClass} px-4 pt-2 pb-12 space-y-6`}>
        {notice ? <ToastBanner message={notice} tone="info" onDismiss={clearNotice} /> : null}
        {errorMessage && status !== 'error' ? (
          <ToastBanner message={errorMessage} tone="error" />
        ) : null}

        {status === 'loading' ? (
          <section className="rounded-2xl bg-paper-white border-[1.5px] border-ink p-6 space-y-2 text-center">
            <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em] text-ink">
              Loading room...
            </p>
            <p className="text-base text-charcoal">
              Connecting to{' '}
              <span className="font-mono font-bold tracking-[0.12em]">{normalizedCode}</span>.
            </p>
          </section>
        ) : null}

        {status === 'not_found' ? (
          <section className="rounded-2xl bg-blush text-ink p-6 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.08em]">Room 404</p>
              <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink">
                Room not found or expired
              </h1>
              <p className="text-base leading-[1.38] tracking-[-0.015em] text-ink">
                Rooms expire after 24 hours of inactivity. Check the 4-character room code or
                start a new party room from home.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex w-full min-h-12 items-center justify-center rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-5 py-3 text-base font-semibold text-ink transition-[border-width] duration-100"
            >
              Back to Home
            </Link>
          </section>
        ) : null}

        {status === 'error' ? (
          <section className="rounded-2xl bg-blush text-ink p-6 space-y-4">
            <div className="space-y-2">
              <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink">
                Could not load room
              </h1>
              <p className="text-base leading-[1.38] tracking-[-0.015em] text-ink">
                {errorMessage ?? 'Unable to connect to this room right now.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => void refreshNow()}
                className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3 text-base font-semibold transition-colors duration-100"
              >
                Try Again
              </button>
              <Link
                href="/"
                className="inline-flex w-full min-h-12 items-center justify-center rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] px-5 py-3 text-base font-semibold text-ink transition-[border-width] duration-100"
              >
                Back to Home
              </Link>
            </div>
          </section>
        ) : null}

        {status === 'join_required' && preview ? (
          <JoinOrReclaimView
            roomCode={normalizedCode}
            preview={preview}
            sessionExpiredMessage={sessionExpiredMessage}
            onJoined={applyJoinedSession}
          />
        ) : null}

        {status === 'joined' && state ? (
          state.phase === 'lobby' ? (
            <LobbyView state={state} onAction={runAction} actionBusy={actionBusy} />
          ) : state.mode === 'chain_spin' ? (
            <ChainSpinView state={state} onAction={runAction} actionBusy={actionBusy} />
          ) : state.mode === 'mystery_box' ? (
            <MysteryBoxView state={state} onAction={runAction} actionBusy={actionBusy} />
          ) : state.phase === 'finished' ? (
            <section className="space-y-6">
              <div className={`rounded-2xl p-5 space-y-1.5 ${modeMeta?.chapterClass ?? 'bg-sand text-ink'}`}>
                <p className="font-mono text-xs font-medium tabular-nums">
                  {modeMeta?.index ?? '00'} · {modeMeta?.title ?? 'Round Complete'}
                </p>
                <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
                  {state.roomName}
                </h1>
              </div>

              <HandoffCard
                handoff={state.handoff}
                isHost={state.me.isHost}
                isPlaying={state.me.isPlaying}
                onPlayAgain={() => void runAction({ type: 'play_again' })}
                playAgainLoading={actionBusy}
              />
            </section>
          ) : (
            <section className="space-y-4">
              <div className={`rounded-2xl p-5 space-y-2 ${modeMeta?.chapterClass ?? 'bg-sand text-ink'}`}>
                <p className="font-mono text-xs font-medium tabular-nums">
                  {modeMeta?.index ?? '00'} · {modeMeta?.title ?? 'Game Live'}
                </p>
                <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] break-words">
                  {state.roomName}
                </h1>
                <p className="text-base leading-[1.38]">
                  Round in progress with {state.activePlayerCount} active players.
                </p>
              </div>
            </section>
          )
        ) : null}
      </main>
    </div>
  );
}
