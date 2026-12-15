'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { GiftHintPicker } from '@/components/room/GiftHintPicker';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { ApiError, createRoom } from '@/lib/client/api';
import { saveRoomSession } from '@/lib/client/session';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@/lib/content';
import type { GiftHint, RoomMode } from '@/lib/types';

interface ModeOption {
  id: RoomMode;
  index: string;
  title: string;
  summary: string;
  requirement: string;
  accentClass: string;
}

const MODE_OPTIONS: readonly ModeOption[] = [
  {
    id: 'chain_spin',
    index: '01',
    title: 'Chain Spin',
    summary: 'Spin the live wheel turn-by-turn until everyone forms one unbroken gift loop.',
    requirement: '3+ players · No gift hints needed',
    accentClass: 'bg-ember-orange text-ink',
  },
  {
    id: 'mystery_box',
    index: '02',
    title: 'Mystery Box Pick',
    summary: 'Unwrap gifts by emoji + 1-word hint, ending with the Golden Swap.',
    requirement: '3+ players · Gift hints required',
    accentClass: 'bg-pulse-violet text-paper-white',
  },
  {
    id: 'scratch_trade',
    index: '03',
    title: 'Scratch & Trade',
    summary: 'Scratch your mystery card and swap 1-on-1 at your own pace before the reveal.',
    requirement: '4+ players · Gift hints required',
    accentClass: 'bg-cobalt-blue text-paper-white',
  },
];

const ROOM_CODE_CHARS = new Set(ROOM_CODE_ALPHABET);
const WORD_REGEX = /^\S{1,15}$/;
const MAX_DISPLAY_NAME_LENGTH = 24;
const MAX_ROOM_NAME_LENGTH = 60;
const MAX_EMOJI_LENGTH = 16;

function isValidJoinCode(code: string): boolean {
  if (code.length !== ROOM_CODE_LENGTH) {
    return false;
  }
  for (const ch of code) {
    if (!ROOM_CODE_CHARS.has(ch)) {
      return false;
    }
  }
  return true;
}

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export default function HomePage() {
  const router = useRouter();

  const [mode, setMode] = useState<RoomMode>('chain_spin');
  const [hostName, setHostName] = useState('');
  const [roomName, setRoomName] = useState('');
  const [hostIsPlaying, setHostIsPlaying] = useState(true);
  const [hostHint, setHostHint] = useState<GiftHint>({ emoji: '🎁', word: '' });
  const [hintError, setHintError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);

  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const joiningRef = useRef(false);

  const needsHint = hostIsPlaying && mode !== 'chain_spin';

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creatingRef.current || creating) {
      return;
    }
    setCreateError(null);
    setHintError(null);

    const normalizedHostName = collapseSpaces(hostName);
    if (normalizedHostName.length < 1 || normalizedHostName.length > MAX_DISPLAY_NAME_LENGTH) {
      setCreateError(`Your name must be between 1 and ${MAX_DISPLAY_NAME_LENGTH} characters.`);
      return;
    }

    const normalizedRoomName = collapseSpaces(roomName);
    if (normalizedRoomName.length > MAX_ROOM_NAME_LENGTH) {
      setCreateError(`Room name must be ${MAX_ROOM_NAME_LENGTH} characters or fewer.`);
      return;
    }

    let validatedHint: GiftHint | null = null;
    if (needsHint) {
      const emoji = hostHint.emoji.trim();
      const word = hostHint.word.trim();
      if (emoji.length === 0 || emoji.length > MAX_EMOJI_LENGTH || /\s/.test(emoji)) {
        setHintError('Please choose a single gift emoji without spaces.');
        return;
      }
      if (!WORD_REGEX.test(word)) {
        setHintError('Please enter or tap a 1-word gift hint (up to 15 characters).');
        return;
      }
      validatedHint = { emoji, word };
    }

    creatingRef.current = true;
    setCreating(true);
    try {
      const created = await createRoom({
        hostName: normalizedHostName,
        roomName: normalizedRoomName.length > 0 ? normalizedRoomName : undefined,
        mode,
        hostIsPlaying,
        hostHint: validatedHint,
      });
      saveRoomSession(created.roomCode, {
        playerId: created.playerId,
        playerSecret: created.playerSecret,
      });
      router.push(`/room/${created.roomCode}`);
    } catch (error) {
      if (error instanceof ApiError) {
        setCreateError(error.message);
      } else {
        setCreateError('Could not create room. Please try again.');
      }
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  function handleJoinSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joiningRef.current || joining) {
      return;
    }
    const normalized = joinCode.trim().toUpperCase();
    if (!isValidJoinCode(normalized)) {
      setJoinError('Enter a valid 4-character room code (A–Z, 2–9; excludes 0, O, 1, I, L).');
      return;
    }
    joiningRef.current = true;
    setJoining(true);
    setJoinError(null);
    router.push(`/room/${normalized}`);
  }

  return (
    <div className="min-h-dvh bg-bone-cream text-ink">
      <header className="mx-auto w-full max-w-md px-4 py-4 flex items-center justify-between">
        <span className="text-[17px] sm:text-[18px] font-bold tracking-[-0.015em] text-ink">
          Gift Exchange
        </span>
        <span className="rounded-3xl bg-sand px-3 py-1 font-mono text-xs font-medium tabular-nums text-ink">
          4 MODES
        </span>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pt-2 pb-12 space-y-6">
        <section className="space-y-3">
          <h1 className="font-display font-extrabold text-[clamp(2.5rem,11vw,4.5rem)] leading-[1.0] tracking-[-0.03em] text-ink">
            Zero-prop party gift exchange.
          </h1>
          <p className="text-base leading-[1.38] tracking-[-0.015em] text-charcoal max-w-[60ch]">
            No numbered tags, no paper slips, no accounts. Host a room by QR code or launch
            Circle Shuffle on one phone.
          </p>
        </section>

        <section aria-labelledby="create-room-heading" className="rounded-2xl bg-sand p-5 space-y-4">
          <div className="flex items-center gap-3">
            <span className="rounded-3xl bg-ink text-bone-cream px-2.5 py-1 font-mono text-xs font-medium tabular-nums">
              01
            </span>
            <h2
              id="create-room-heading"
              className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink"
            >
              Create Room
            </h2>
          </div>

          <div role="group" aria-label="Choose a room mode" className="space-y-3">
            {MODE_OPTIONS.map((option) => {
              const isSelected = mode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setMode(option.id);
                    setHintError(null);
                  }}
                  className={`w-full min-h-12 rounded-2xl px-5 py-4 text-left space-y-1.5 transition-colors duration-100 ${
                    isSelected
                      ? 'bg-paper-white text-ink border-2 border-ink'
                      : `${option.accentClass} border-2 border-transparent`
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

          <form
            onSubmit={handleCreateSubmit}
            className="rounded-2xl bg-paper-white p-5 space-y-4"
            noValidate
          >
            <div className="space-y-1.5">
              <label
                htmlFor="host-name"
                className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink"
              >
                Your name
              </label>
              <input
                id="host-name"
                type="text"
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                value={hostName}
                onChange={(e) => {
                  setHostName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder="e.g. Alex"
                className="w-full min-h-12 rounded-2xl bg-paper-white border-[1.5px] border-ink px-4 py-3 text-base text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="room-name"
                className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink"
              >
                Room name (optional)
              </label>
              <input
                id="room-name"
                type="text"
                maxLength={MAX_ROOM_NAME_LENGTH}
                value={roomName}
                onChange={(e) => {
                  setRoomName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder="e.g. Friday Night Swap"
                className="w-full min-h-12 rounded-2xl bg-paper-white border-[1.5px] border-ink px-4 py-3 text-base text-ink"
              />
            </div>

            <div className="space-y-2">
              <p className="text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink">
                Your role
              </p>
              <div role="group" aria-label="Host participation" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={hostIsPlaying}
                  onClick={() => {
                    setHostIsPlaying(true);
                    setHintError(null);
                  }}
                  className={`min-h-11 rounded-full px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] border-[1.5px] transition-colors duration-100 ${
                    hostIsPlaying
                      ? 'bg-ink text-bone-cream border-ink'
                      : 'bg-sand text-ink border-transparent hover:border-ink'
                  }`}
                >
                  I&apos;m joining the exchange
                </button>
                <button
                  type="button"
                  aria-pressed={!hostIsPlaying}
                  onClick={() => {
                    setHostIsPlaying(false);
                    setHintError(null);
                  }}
                  className={`min-h-11 rounded-full px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] border-[1.5px] transition-colors duration-100 ${
                    !hostIsPlaying
                      ? 'bg-ink text-bone-cream border-ink'
                      : 'bg-sand text-ink border-transparent hover:border-ink'
                  }`}
                >
                  MC / Host only
                </button>
              </div>
            </div>

            {needsHint ? (
              <div className="pt-1">
                <GiftHintPicker
                  value={hostHint}
                  onChange={(next) => {
                    setHostHint(next);
                    if (hintError) setHintError(null);
                  }}
                  error={hintError}
                />
              </div>
            ) : null}

            {createError ? (
              <ToastBanner
                message={createError}
                tone="error"
                onDismiss={() => setCreateError(null)}
              />
            ) : null}

            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {creating ? 'Creating Room...' : 'Create Room'}
            </button>
          </form>
        </section>

        <section
          aria-labelledby="join-room-heading"
          className="rounded-2xl bg-sky-tint text-ink p-5 space-y-4"
        >
          <div className="flex items-center gap-3">
            <span className="rounded-3xl bg-ink text-bone-cream px-2.5 py-1 font-mono text-xs font-medium tabular-nums">
              02
            </span>
            <h2
              id="join-room-heading"
              className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink"
            >
              Join Room
            </h2>
          </div>

          <form onSubmit={handleJoinSubmit} className="space-y-3" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="join-room-code"
                className="block text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink"
              >
                Room code
              </label>
              <input
                id="join-room-code"
                type="text"
                maxLength={16}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  if (joinError) setJoinError(null);
                  if (joiningRef.current) {
                    joiningRef.current = false;
                    setJoining(false);
                  }
                }}
                placeholder="WXYZ"
                className={`w-full min-h-12 rounded-2xl bg-paper-white px-4 py-3 font-mono text-2xl font-bold uppercase tracking-[0.12em] text-ink border-[1.5px] ${
                  joinError ? 'border-crimson' : 'border-ink'
                }`}
              />
            </div>

            {joinError ? (
              <div
                role="alert"
                className="rounded-2xl bg-blush border-[1.5px] border-crimson text-ink px-4 py-3 text-sm font-medium"
              >
                {joinError}
              </div>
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

        <section aria-labelledby="circle-shuffle-heading" className="space-y-2">
          <div className="flex items-center gap-2 px-1">
            <span className="rounded-3xl bg-sand text-ink px-2.5 py-1 font-mono text-xs font-medium tabular-nums">
              03
            </span>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
              No Room Needed
            </p>
          </div>
          <Link
            href="/circle-shuffle"
            className="block rounded-2xl bg-crimson text-ink p-5 border-2 border-transparent hover:border-ink transition-colors duration-100 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-3xl bg-ink text-bone-cream px-2.5 py-1 font-mono text-xs font-medium tabular-nums">
                04
              </span>
              <span className="rounded-full bg-paper-white text-ink px-3 py-1 text-xs font-semibold">
                Instant 1-Phone Mode
              </span>
            </div>
            <h2
              id="circle-shuffle-heading"
              className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink"
            >
              Circle Shuffle
            </h2>
            <p className="text-base leading-[1.38] tracking-[-0.015em] text-ink">
              Play right now on one phone. Pass gifts to live prompts until the mystery buzzer
              hits.
            </p>
            <span className="inline-flex items-center gap-2 text-base font-semibold text-ink pt-1">
              <span>Launch Circle Shuffle</span>
              <ArrowRight className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
            </span>
          </Link>
        </section>
      </main>
    </div>
  );
}
