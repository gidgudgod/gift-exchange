'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import {
  buildStepHref,
  CIRCLE_SHUFFLE_ENTRY_HREF,
  MENU_MODES,
  resolveMenuStep,
  type GameModeChoice,
  type MenuIntent,
  type MenuStep,
} from '@/components/home/menu-flow';
import { GiftHintPicker } from '@/components/room/GiftHintPicker';
import { ROOM_MODE_MAP, validateClientGiftHint } from '@/components/room/mode-meta';
import { ToastBanner } from '@/components/ui/ToastBanner';
import { ApiError, createRoom } from '@/lib/client/api';
import { saveRoomSession } from '@/lib/client/session';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@/lib/content';
import type { GiftHint, RoomMode } from '@/lib/types';

const ROOM_CODE_CHARS = new Set(ROOM_CODE_ALPHABET);
const MAX_DISPLAY_NAME_LENGTH = 24;
const MAX_ROOM_NAME_LENGTH = 60;

interface WelcomeOption {
  id: MenuIntent;
  tag: string;
  title: string;
  description: string;
  restClass: string;
}

const WELCOME_OPTIONS: readonly WelcomeOption[] = [
  {
    id: 'host',
    tag: '01–04',
    title: 'Host / Start a Game',
    description:
      'Set up a QR-code room (01–03) or launch instant 1-phone Circle Shuffle (04).',
    restClass: 'bg-sand text-ink',
  },
  {
    id: 'join',
    tag: 'CODE',
    title: 'Join a Room',
    description:
      "Enter a 4-letter room code from your host's screen to join the party.",
    restClass: 'bg-sky-tint text-ink',
  },
];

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

function getHeaderBadgeLabel(kind: MenuStep['kind']): string {
  switch (kind) {
    case 'welcome':
      return '4 MODES';
    case 'join':
      return 'STEP 02 / 02';
    case 'mode':
      return 'STEP 02 / 03';
    case 'setup':
      return 'STEP 03 / 03';
  }
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 rounded-2xl border-[1.5px] border-ink bg-transparent px-4 py-2 text-sm font-semibold text-ink inline-flex items-center gap-2 hover:bg-sand transition-colors duration-100"
    >
      <ArrowLeft className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
      <span>Back</span>
    </button>
  );
}

function ContinueButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
    >
      <span>Continue</span>
      <ArrowRight className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
    </button>
  );
}

function WelcomeStep({
  welcomeChoice,
  onSelect,
  onContinue,
}: {
  welcomeChoice: MenuIntent | null;
  onSelect: (choice: MenuIntent) => void;
  onContinue: () => void;
}) {
  return (
    <>
      <section className="space-y-3">
        <h1 className="font-display font-extrabold text-[clamp(2.5rem,11vw,4.5rem)] leading-[1.0] tracking-[-0.03em] text-ink">
          Zero-prop party gift exchange.
        </h1>
        <p className="text-base leading-[1.38] tracking-[-0.015em] text-charcoal max-w-[60ch]">
          No numbered tags, no paper slips, no accounts. Host a room by QR code or launch Circle
          Shuffle on one phone.
        </p>
      </section>

      <section aria-label="Choose how to start" className="space-y-3">
        <div role="group" aria-label="Starting options" className="space-y-3">
          {WELCOME_OPTIONS.map((option) => {
            const isSelected = welcomeChoice === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(option.id)}
                className={`w-full min-h-12 rounded-2xl px-5 py-4 text-left space-y-1.5 transition-colors duration-100 ${
                  isSelected
                    ? 'bg-paper-white text-ink border-2 border-ink'
                    : `${option.restClass} border-2 border-transparent`
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium tabular-nums">{option.tag}</span>
                  {isSelected ? (
                    <span className="rounded-full bg-ink text-bone-cream px-2.5 py-0.5 text-xs font-semibold">
                      Selected
                    </span>
                  ) : null}
                </div>
                <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
                  {option.title}
                </p>
                <p className="text-sm leading-[1.38] text-charcoal">{option.description}</p>
              </button>
            );
          })}
        </div>

        <ContinueButton disabled={!welcomeChoice} onClick={onContinue} />
      </section>
    </>
  );
}

function ModeStep({
  selectedMode,
  onSelectMode,
  onBack,
  onContinue,
}: {
  selectedMode: GameModeChoice | null;
  onSelectMode: (mode: GameModeChoice) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  return (
    <section aria-labelledby="select-mode-heading" className="space-y-5">
      <div className="space-y-3">
        <BackButton onClick={onBack} />
        <div className="space-y-1">
          <h1
            id="select-mode-heading"
            className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink"
          >
            Select Mode
          </h1>
          <p className="text-base leading-[1.38] tracking-[-0.015em] text-charcoal">
            Pick a multiplayer room game (01–03) or instant 1-phone Circle Shuffle (04).
          </p>
        </div>
      </div>

      <div
        role="group"
        aria-label="Choose a game mode"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        {MENU_MODES.map((option) => {
          const isSelected = selectedMode === option.id;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectMode(option.id)}
              className={`w-full min-h-12 rounded-2xl px-5 py-4 text-left flex flex-col justify-between gap-3 transition-colors duration-100 ${
                isSelected
                  ? 'bg-paper-white text-ink border-2 border-ink'
                  : `${option.chapterClass} border-2 border-transparent`
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium tabular-nums">{option.index}</span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        isSelected ? 'bg-sand text-ink' : 'bg-paper-white text-ink'
                      }`}
                    >
                      {option.badge}
                    </span>
                    {isSelected ? (
                      <span className="rounded-full bg-ink text-bone-cream px-2.5 py-0.5 text-xs font-semibold">
                        Selected
                      </span>
                    ) : null}
                  </div>
                </div>
                <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
                  {option.title}
                </p>
                <p className="text-sm leading-[1.38]">{option.summary}</p>
              </div>
              <p className="text-xs font-semibold tracking-[0.02em] pt-0.5">
                {option.requirement}
              </p>
            </button>
          );
        })}
      </div>

      <ContinueButton disabled={!selectedMode} onClick={onContinue} />
    </section>
  );
}

function JoinStep({
  joinCode,
  joinError,
  joining,
  onCodeChange,
  onSubmit,
  onBack,
}: {
  joinCode: string;
  joinError: string | null;
  joining: boolean;
  onCodeChange: (nextCode: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onBack: () => void;
}) {
  return (
    <section className="space-y-4">
      <BackButton onClick={onBack} />

      <div
        aria-labelledby="join-room-heading"
        className="rounded-2xl bg-sky-tint text-ink p-5 space-y-4"
      >
        <div className="space-y-1">
          <h1
            id="join-room-heading"
            className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink"
          >
            Join Room
          </h1>
          <p className="text-sm leading-[1.38] text-charcoal">
            Type or paste the 4-character room code from your host&apos;s screen.
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-3" noValidate>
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
              onChange={(e) => onCodeChange(e.target.value)}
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
      </div>
    </section>
  );
}

interface SetupStepProps {
  mode: RoomMode;
  hostName: string;
  roomName: string;
  hostIsPlaying: boolean;
  hostHint: GiftHint;
  hintError: string | null;
  createError: string | null;
  creating: boolean;
  onHostNameChange: (value: string) => void;
  onRoomNameChange: (value: string) => void;
  onHostIsPlayingChange: (playing: boolean) => void;
  onHostHintChange: (hint: GiftHint) => void;
  onDismissCreateError: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onBack: () => void;
}

function SetupStep({
  mode,
  hostName,
  roomName,
  hostIsPlaying,
  hostHint,
  hintError,
  createError,
  creating,
  onHostNameChange,
  onRoomNameChange,
  onHostIsPlayingChange,
  onHostHintChange,
  onDismissCreateError,
  onSubmit,
  onBack,
}: SetupStepProps) {
  const modeMeta = ROOM_MODE_MAP[mode];
  const needsHint = hostIsPlaying && mode !== 'chain_spin';

  return (
    <section className="space-y-4">
      <BackButton onClick={onBack} />

      <div className={`rounded-2xl p-4 space-y-1 ${modeMeta.chapterClass}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-medium tabular-nums">{modeMeta.index}</span>
          <span className="rounded-full bg-paper-white text-ink px-2.5 py-0.5 text-xs font-semibold">
            Selected Mode
          </span>
        </div>
        <p className="font-sans font-semibold text-xl leading-[1.2] tracking-[-0.02em]">
          {modeMeta.title}
        </p>
        <p className="text-xs font-semibold tracking-[0.02em]">{modeMeta.requirement}</p>
      </div>

      <div aria-labelledby="room-setup-heading" className="rounded-2xl bg-sand p-5 space-y-4">
        <h1
          id="room-setup-heading"
          className="font-display font-bold text-[clamp(1.75rem,6vw,2.5rem)] leading-[1.08] tracking-[-0.025em] text-ink"
        >
          Room Setup
        </h1>

        <form onSubmit={onSubmit} className="rounded-2xl bg-paper-white p-5 space-y-4" noValidate>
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
              onChange={(e) => onHostNameChange(e.target.value)}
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
              onChange={(e) => onRoomNameChange(e.target.value)}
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
                onClick={() => onHostIsPlayingChange(true)}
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
                onClick={() => onHostIsPlayingChange(false)}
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
              <GiftHintPicker value={hostHint} onChange={onHostHintChange} error={hintError} />
            </div>
          ) : null}

          {createError ? (
            <ToastBanner message={createError} tone="error" onDismiss={onDismissCreateError} />
          ) : null}

          <button
            type="submit"
            disabled={creating}
            className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {creating ? 'Creating Room...' : 'Create Room'}
          </button>
        </form>
      </div>
    </section>
  );
}

/**
 * Multi-step main menu wizard synchronized with `/?step=...&mode=...` URL query parameters.
 */
export function HomeWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryKey = searchParams.toString();
  const step = resolveMenuStep(searchParams.get('step'), searchParams.get('mode'));
  const isModeStep = step.kind === 'mode';
  const isJoinStep = step.kind === 'join';

  const [welcomeChoice, setWelcomeChoice] = useState<MenuIntent | null>(null);
  const [prevQueryKey, setPrevQueryKey] = useState(queryKey);
  const [optimisticMode, setOptimisticMode] = useState<{
    fromQueryKey: string;
    mode: GameModeChoice;
  } | null>(null);

  if (prevQueryKey !== queryKey) {
    setPrevQueryKey(queryKey);
    if (optimisticMode !== null) {
      setOptimisticMode(null);
    }
  }

  const selectedMode: GameModeChoice | null = isModeStep
    ? optimisticMode && optimisticMode.fromQueryKey === queryKey
      ? optimisticMode.mode
      : step.preselectedMode
    : null;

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

  useEffect(() => {
    if (isJoinStep) {
      joiningRef.current = false;
      setJoining(false);
    }
  }, [isJoinStep, queryKey]);

  const containerWidthClass = step.kind === 'mode' ? 'max-w-2xl' : 'max-w-md';

  function handleWelcomeContinue() {
    if (!welcomeChoice) {
      return;
    }
    setOptimisticMode(null);
    if (welcomeChoice === 'host') {
      router.push(buildStepHref({ kind: 'mode', preselectedMode: null }));
      return;
    }
    setJoinError(null);
    joiningRef.current = false;
    setJoining(false);
    router.push(buildStepHref({ kind: 'join' }));
  }

  function handleModeContinue() {
    if (!selectedMode) {
      return;
    }
    setOptimisticMode(null);
    if (selectedMode === 'circle_shuffle') {
      router.push(CIRCLE_SHUFFLE_ENTRY_HREF);
      return;
    }
    setHintError(null);
    setCreateError(null);
    router.push(buildStepHref({ kind: 'setup', mode: selectedMode }));
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>, mode: RoomMode) {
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
    if (hostIsPlaying && mode !== 'chain_spin') {
      const hintResult = validateClientGiftHint(hostHint);
      if (!hintResult.valid) {
        setHintError(hintResult.error);
        return;
      }
      validatedHint = hintResult.hint;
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
      <header
        className={`mx-auto w-full ${containerWidthClass} px-4 py-4 flex items-center justify-between`}
      >
        {step.kind === 'welcome' ? (
          <span className="min-h-11 inline-flex items-center text-[17px] sm:text-[18px] font-bold tracking-[-0.015em] text-ink">
            Gift Exchange
          </span>
        ) : (
          <Link
            href="/"
            onClick={() => setOptimisticMode(null)}
            className="min-h-11 inline-flex items-center text-[17px] sm:text-[18px] font-bold tracking-[-0.015em] text-ink hover:underline underline-offset-4"
          >
            Gift Exchange
          </Link>
        )}
        <span className="rounded-3xl bg-sand px-3 py-1 font-mono text-xs font-medium tabular-nums text-ink">
          {getHeaderBadgeLabel(step.kind)}
        </span>
      </header>

      <main className={`mx-auto w-full ${containerWidthClass} px-4 pt-2 pb-12 space-y-6`}>
        {step.kind === 'welcome' ? (
          <WelcomeStep
            welcomeChoice={welcomeChoice}
            onSelect={setWelcomeChoice}
            onContinue={handleWelcomeContinue}
          />
        ) : null}

        {step.kind === 'mode' ? (
          <ModeStep
            selectedMode={selectedMode}
            onSelectMode={(mode) => {
              setOptimisticMode({ fromQueryKey: queryKey, mode });
              setHintError(null);
              setCreateError(null);
              router.replace(buildStepHref({ kind: 'mode', preselectedMode: mode }), {
                scroll: false,
              });
            }}
            onBack={() => {
              setOptimisticMode(null);
              router.push(buildStepHref({ kind: 'welcome' }));
            }}
            onContinue={handleModeContinue}
          />
        ) : null}

        {step.kind === 'join' ? (
          <JoinStep
            joinCode={joinCode}
            joinError={joinError}
            joining={joining}
            onCodeChange={(raw) => {
              setJoinCode(raw.toUpperCase());
              if (joinError) setJoinError(null);
              if (joiningRef.current) {
                joiningRef.current = false;
                setJoining(false);
              }
            }}
            onSubmit={handleJoinSubmit}
            onBack={() => router.push(buildStepHref({ kind: 'welcome' }))}
          />
        ) : null}

        {step.kind === 'setup' ? (
          <SetupStep
            mode={step.mode}
            hostName={hostName}
            roomName={roomName}
            hostIsPlaying={hostIsPlaying}
            hostHint={hostHint}
            hintError={hintError}
            createError={createError}
            creating={creating}
            onHostNameChange={(value) => {
              setHostName(value);
              if (createError) setCreateError(null);
            }}
            onRoomNameChange={(value) => {
              setRoomName(value);
              if (createError) setCreateError(null);
            }}
            onHostIsPlayingChange={(playing) => {
              setHostIsPlaying(playing);
              setHintError(null);
            }}
            onHostHintChange={(next) => {
              setHostHint(next);
              if (hintError) setHintError(null);
            }}
            onDismissCreateError={() => setCreateError(null)}
            onSubmit={(event) => handleCreateSubmit(event, step.mode)}
            onBack={() => {
              setOptimisticMode(null);
              router.push(buildStepHref({ kind: 'mode', preselectedMode: step.mode }));
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
