'use client';

import { useId, useRef, useState } from 'react';
import { GiftHintPicker } from '@/components/room/GiftHintPicker';
import { ROOM_MODE_MAP, validateClientGiftHint } from '@/components/room/mode-meta';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { ApiError, joinRoomApi, reclaimHostApi } from '@/lib/client/api';
import type { StoredSession } from '@/lib/client/session';
import type { GiftHint, PublicRoomPreview, SanitizedRoomState } from '@/lib/types';

export interface JoinOrReclaimViewProps {
  roomCode: string;
  preview: PublicRoomPreview;
  sessionExpiredMessage: string | null;
  onJoined: (session: StoredSession, state: SanitizedRoomState) => void;
}

const MAX_DISPLAY_NAME_LENGTH = 24;

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function getReclaimErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'PIN_LOCKED') {
      const retryAfter = error.details?.retryAfterSeconds;
      if (typeof retryAfter === 'number' && Number.isFinite(retryAfter)) {
        return `Too many wrong PIN attempts. Try again in ${retryAfter}s.`;
      }
    }
    return error.message;
  }
  return 'Could not verify host PIN. Please try again.';
}

/**
 * Room gate rendered for unauthenticated visitors: lets players join in the lobby and lets hosts reclaim their seat at any phase via 4-digit PIN.
 */
export function JoinOrReclaimView({
  roomCode,
  preview,
  sessionExpiredMessage,
  onJoined,
}: JoinOrReclaimViewProps) {
  const nameInputId = useId();
  const pinInputId = useId();

  const [name, setName] = useState('');
  const [hint, setHint] = useState<GiftHint>({ emoji: '🎁', word: '' });
  const [hintError, setHintError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const joiningRef = useRef(false);

  const [reclaimOpen, setReclaimOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [reclaimError, setReclaimError] = useState<string | null>(null);
  const [reclaiming, setReclaiming] = useState(false);
  const reclaimingRef = useRef(false);

  const modeMeta = ROOM_MODE_MAP[preview.mode];

  async function handleJoinSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joiningRef.current || joining) {
      return;
    }
    setJoinError(null);
    setHintError(null);

    const normalizedName = collapseSpaces(name);
    if (normalizedName.length < 1 || normalizedName.length > MAX_DISPLAY_NAME_LENGTH) {
      setJoinError(`Your name must be between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`);
      return;
    }

    let validatedHint: GiftHint | null = null;
    if (preview.requiresHint) {
      const checked = validateClientGiftHint(hint);
      if (!checked.valid) {
        setHintError(checked.error);
        return;
      }
      validatedHint = checked.hint;
    }

    joiningRef.current = true;
    setJoining(true);
    try {
      const res = await joinRoomApi(roomCode, {
        name: normalizedName,
        hint: validatedHint,
      });
      onJoined(
        {
          playerId: res.playerId,
          playerSecret: res.playerSecret,
        },
        res.state,
      );
    } catch (error) {
      if (error instanceof ApiError) {
        setJoinError(error.message);
      } else {
        setJoinError('Could not join room. Please try again.');
      }
    } finally {
      joiningRef.current = false;
      setJoining(false);
    }
  }

  async function handleReclaimSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reclaimingRef.current || reclaiming) {
      return;
    }
    setReclaimError(null);

    const trimmedPin = pin.trim();
    if (!/^\d{4}$/.test(trimmedPin)) {
      setReclaimError('Enter the 4-digit host PIN.');
      return;
    }

    reclaimingRef.current = true;
    setReclaiming(true);
    try {
      const res = await reclaimHostApi(roomCode, trimmedPin);
      onJoined(
        {
          playerId: res.playerId,
          playerSecret: res.playerSecret,
        },
        res.state,
      );
    } catch (error) {
      setReclaimError(getReclaimErrorMessage(error));
    } finally {
      reclaimingRef.current = false;
      setReclaiming(false);
    }
  }

  return (
    <div className="space-y-6">
      {sessionExpiredMessage ? (
        <ToastBanner message={sessionExpiredMessage} tone="warning" />
      ) : null}

      <section className="rounded-2xl bg-sand text-ink p-5 space-y-3">
        <span
          className={`inline-flex items-center gap-1.5 rounded-3xl px-3 py-1 text-xs font-semibold ${modeMeta.chapterClass}`}
        >
          <span className="font-mono font-medium tabular-nums">{modeMeta.index}</span>
          <span>{modeMeta.title}</span>
        </span>
        <h1 className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink break-words">
          {preview.roomName}
        </h1>
        <p className="text-sm font-medium text-charcoal">
          <span className="font-mono tabular-nums">{preview.activePlayerCount}</span>{' '}
          {preview.activePlayerCount === 1 ? 'active player' : 'active players'} in room
        </p>
      </section>

      {preview.phase === 'lobby' ? (
        <section
          aria-labelledby="join-card-heading"
          className="rounded-2xl bg-paper-white text-ink p-5 space-y-4"
        >
          <h2
            id="join-card-heading"
            className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em] text-ink"
          >
            Join this exchange
          </h2>

          <form onSubmit={handleJoinSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor={nameInputId}
                className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink"
              >
                Your name
              </label>
              <input
                id={nameInputId}
                type="text"
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (joinError) setJoinError(null);
                }}
                placeholder="e.g. Jordan"
                className="w-full min-h-12 rounded-2xl bg-paper-white border-[1.5px] border-ink px-4 py-3 text-base text-ink"
              />
            </div>

            {preview.requiresHint ? (
              <GiftHintPicker
                value={hint}
                onChange={(next) => {
                  setHint(next);
                  if (hintError) setHintError(null);
                }}
                error={hintError}
              />
            ) : null}

            {joinError ? (
              <ToastBanner
                message={joinError}
                tone="error"
                onDismiss={() => setJoinError(null)}
              />
            ) : null}

            <button
              type="submit"
              disabled={joining}
              className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {joining ? 'Joining Room...' : 'Join Room'}
            </button>
          </form>
        </section>
      ) : (
        <section className="rounded-2xl bg-blush text-ink p-5 space-y-2">
          <h2 className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em] text-ink">
            Game already started
          </h2>
          <p className="text-base leading-[1.38] tracking-[-0.015em] text-ink">
            This round is already underway, so new players cannot join mid-game. If you are the
            host, reclaim your host seat below.
          </p>
        </section>
      )}

      <section className="space-y-3">
        <button
          type="button"
          aria-expanded={reclaimOpen}
          onClick={() => {
            setReclaimOpen((prev) => !prev);
            setReclaimError(null);
          }}
          className="w-full min-h-12 rounded-2xl bg-transparent border-[1.5px] border-ink hover:border-[3px] active:border-[3px] px-5 py-3 text-base font-semibold text-ink transition-[border-width] duration-100"
        >
          Reclaim Host
        </button>

        {reclaimOpen ? (
          <div className="rounded-2xl bg-plum-slate text-bone-cream p-5 space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.08em]">Host Recovery</p>
              <p className="text-base leading-[1.38] tracking-[-0.015em]">
                Enter the 4-digit Host PIN from the lobby to move host controls to this phone.
              </p>
            </div>

            <form onSubmit={handleReclaimSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor={pinInputId}
                  className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-bone-cream"
                >
                  4-digit Host PIN
                </label>
                <input
                  id={pinInputId}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  autoComplete="one-time-code"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    if (reclaimError) setReclaimError(null);
                  }}
                  placeholder="0000"
                  className="w-full min-h-12 rounded-2xl bg-paper-white border-[1.5px] border-ink px-4 py-3 font-mono text-base font-bold tracking-[0.12em] tabular-nums text-ink"
                />
              </div>

              {reclaimError ? (
                <ToastBanner
                  message={reclaimError}
                  tone="error"
                  onDismiss={() => setReclaimError(null)}
                />
              ) : null}

              <button
                type="submit"
                disabled={reclaiming}
                className="w-full min-h-12 rounded-2xl bg-bone-cream text-ink hover:bg-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {reclaiming ? 'Reclaiming Host...' : 'Reclaim Host Seat'}
              </button>
            </form>
          </div>
        ) : null}
      </section>
    </div>
  );
}
