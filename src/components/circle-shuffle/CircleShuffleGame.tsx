'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DURATION_PRESETS,
  PACE_PRESETS,
  createShuffledDeck,
  pickSecretDurationMs,
  type DurationPresetId,
  type PacePresetId,
} from '@/lib/circle-shuffle/engine';
import {
  playFinaleBuzzer,
  playPromptTick,
  primeAudio,
  triggerVibration,
} from '@/lib/circle-shuffle/sound';
import { CIRCLE_SHUFFLE_PROMPTS } from '@/lib/content';

export interface CircleShuffleGameProps {
  secretDurationResolver?: (preset: DurationPresetId) => number;
  backHref?: string;
}

type GamePhase = 'setup' | 'live' | 'finale';

const DURATION_ORDER: readonly DurationPresetId[] = ['quick', 'standard', 'long'];
const PACE_ORDER: readonly PacePresetId[] = ['calm', 'normal', 'chaotic', 'manual'];

const FALLBACK_PROMPT = CIRCLE_SHUFFLE_PROMPTS[0] ?? 'Pass 1 to the left!';

/**
 * Standalone 1-phone Circle Shuffle mode with secret randomized round timing and Web Audio buzzer.
 */
export function CircleShuffleGame({ secretDurationResolver, backHref }: CircleShuffleGameProps) {
  const [phase, setPhase] = useState<GamePhase>('setup');
  const [durationPreset, setDurationPreset] = useState<DurationPresetId>('standard');
  const [pacePreset, setPacePreset] = useState<PacePresetId>('normal');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [currentPrompt, setCurrentPrompt] = useState<string>(FALLBACK_PROMPT);

  const roundTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const promptTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roundRemainingMsRef = useRef<number>(0);
  const roundStartedAtRef = useRef<number>(0);
  const promptRemainingMsRef = useRef<number | null>(null);
  const promptStartedAtRef = useRef<number>(0);
  const deckRef = useRef<{ deck: string[]; index: number }>({
    deck: [...CIRCLE_SHUFFLE_PROMPTS],
    index: 0,
  });
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const pacePresetRef = useRef<PacePresetId>(pacePreset);

  function clearAllTimers() {
    if (roundTimeoutRef.current !== null) {
      clearTimeout(roundTimeoutRef.current);
      roundTimeoutRef.current = null;
    }
    if (promptTimeoutRef.current !== null) {
      clearTimeout(promptTimeoutRef.current);
      promptTimeoutRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, []);

  function triggerFinale() {
    clearAllTimers();
    roundRemainingMsRef.current = 0;
    promptRemainingMsRef.current = null;
    setIsPaused(false);
    setPhase('finale');
    playFinaleBuzzer(soundEnabledRef.current);
    triggerVibration([200, 90, 260], soundEnabledRef.current);
  }

  function advancePrompt(withFeedback: boolean) {
    const { deck, index } = deckRef.current;
    const previous = deck[index];

    if (index + 1 < deck.length) {
      deckRef.current = { deck, index: index + 1 };
    } else {
      const reshuffled = createShuffledDeck(CIRCLE_SHUFFLE_PROMPTS, previous);
      deckRef.current = { deck: reshuffled, index: 0 };
    }

    const nextPrompt = deckRef.current.deck[deckRef.current.index] ?? FALLBACK_PROMPT;
    setCurrentPrompt(nextPrompt);

    if (withFeedback) {
      playPromptTick(soundEnabledRef.current);
      triggerVibration(25, soundEnabledRef.current);
    }
  }

  function schedulePromptTimer(delayMs: number) {
    if (promptTimeoutRef.current !== null) {
      clearTimeout(promptTimeoutRef.current);
      promptTimeoutRef.current = null;
    }

    const safeDelay = Math.max(0, delayMs);
    promptStartedAtRef.current = Date.now();
    promptRemainingMsRef.current = safeDelay;

    promptTimeoutRef.current = setTimeout(() => {
      promptTimeoutRef.current = null;
      advancePrompt(true);
      const nextInterval = PACE_PRESETS[pacePresetRef.current].intervalMs;
      if (nextInterval !== null) {
        schedulePromptTimer(nextInterval);
      }
    }, safeDelay);
  }

  function startNewRound() {
    clearAllTimers();
    primeAudio(soundEnabledRef.current);

    const lastShown = phase === 'setup' ? undefined : deckRef.current.deck[deckRef.current.index];
    const nextDeck = createShuffledDeck(CIRCLE_SHUFFLE_PROMPTS, lastShown);
    deckRef.current = { deck: nextDeck, index: 0 };
    setCurrentPrompt(nextDeck[0] ?? FALLBACK_PROMPT);

    const rawDuration = secretDurationResolver
      ? secretDurationResolver(durationPreset)
      : pickSecretDurationMs(durationPreset);
    const secretMs = Math.max(0, rawDuration);
    const intervalMs = PACE_PRESETS[pacePreset].intervalMs;

    roundRemainingMsRef.current = secretMs;
    promptRemainingMsRef.current = intervalMs;
    setIsPaused(false);
    setPhase('live');

    roundStartedAtRef.current = Date.now();
    roundTimeoutRef.current = setTimeout(triggerFinale, secretMs);
    if (intervalMs !== null) {
      schedulePromptTimer(intervalMs);
    }
  }

  function handlePause() {
    if (phase !== 'live' || isPaused) {
      return;
    }
    const now = Date.now();
    const roundElapsed = Math.max(0, now - roundStartedAtRef.current);
    roundRemainingMsRef.current = Math.max(0, roundRemainingMsRef.current - roundElapsed);

    if (promptRemainingMsRef.current !== null) {
      const promptElapsed = Math.max(0, now - promptStartedAtRef.current);
      promptRemainingMsRef.current = Math.max(0, promptRemainingMsRef.current - promptElapsed);
    }

    clearAllTimers();
    setIsPaused(true);
  }

  function handleResume() {
    if (phase !== 'live' || !isPaused) {
      return;
    }
    primeAudio(soundEnabledRef.current);
    clearAllTimers();
    setIsPaused(false);

    const remainingRound = Math.max(0, roundRemainingMsRef.current);
    roundStartedAtRef.current = Date.now();
    roundTimeoutRef.current = setTimeout(triggerFinale, remainingRound);

    if (promptRemainingMsRef.current !== null) {
      schedulePromptTimer(promptRemainingMsRef.current);
    }
  }

  function handleNextPrompt() {
    if (phase !== 'live') {
      return;
    }
    primeAudio(soundEnabledRef.current);
    advancePrompt(true);

    const intervalMs = PACE_PRESETS[pacePresetRef.current].intervalMs;
    if (intervalMs !== null) {
      if (isPaused) {
        promptRemainingMsRef.current = intervalMs;
      } else {
        schedulePromptTimer(intervalMs);
      }
    }
  }

  function handleStopNow() {
    if (phase !== 'live') {
      return;
    }
    primeAudio(soundEnabledRef.current);
    triggerFinale();
  }

  function handleChangeSettings() {
    clearAllTimers();
    setIsPaused(false);
    setPhase('setup');
  }

  if (phase === 'finale') {
    return (
      <div className="min-h-dvh bg-caution-yellow text-ink flex flex-col">
        <header className="mx-auto w-full max-w-md px-4 py-4 flex items-center justify-between">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.08em] tabular-nums text-ink">
            04 / CIRCLE SHUFFLE
          </span>
          <Link
            href="/"
            className="min-h-11 inline-flex items-center justify-center rounded-2xl border-2 border-ink px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink hover:bg-paper-white transition-colors duration-100"
          >
            Home
          </Link>
        </header>

        <main className="mx-auto w-full max-w-md flex-1 px-4 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] flex flex-col justify-between gap-6">
          <section className="space-y-5">
            <span className="inline-flex items-center rounded-full bg-ink text-bone-cream px-3 py-1 font-mono text-xs font-bold uppercase tracking-[0.08em]">
              Buzzer Finale
            </span>
            <h1 className="font-display font-extrabold text-[clamp(2.5rem,11vw,4.5rem)] leading-[1.0] tracking-[-0.03em] text-ink">
              STOP! Keep the gift in your hands!
            </h1>
            <div className="rounded-2xl bg-paper-white text-ink border-2 border-ink p-5">
              <p className="text-base font-semibold leading-[1.38] tracking-[-0.015em] text-ink">
                Ended up holding your own gift? Swap with the person on your left!
              </p>
            </div>
          </section>

          <section className="space-y-3">
            <button
              type="button"
              onClick={startNewRound}
              className="w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100"
            >
              <RotateCcw className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              <span>Play Another Round</span>
            </button>
            <button
              type="button"
              onClick={handleChangeSettings}
              className="w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-transparent text-ink border-2 border-ink hover:bg-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100"
            >
              <SlidersHorizontal className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              <span>Change Settings</span>
            </button>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-bone-cream text-ink flex flex-col">
      <header className="mx-auto w-full max-w-md px-4 py-4 flex items-center justify-between">
        <span className="text-[17px] sm:text-[18px] font-bold tracking-[-0.015em] text-ink">
          Gift Exchange
        </span>
        <div className="flex items-center gap-2">
          {phase === 'setup' && backHref ? (
            <Link
              href={backHref}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-2xl border-2 border-ink px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink hover:bg-sand transition-colors duration-100"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
              <span>Back</span>
            </Link>
          ) : null}
          <Link
            href="/"
            className="min-h-11 inline-flex items-center justify-center rounded-2xl border-2 border-ink px-4 py-2 text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-ink hover:bg-sand transition-colors duration-100"
          >
            Home
          </Link>
        </div>
      </header>

      {phase === 'setup' ? (
        <main className="mx-auto w-full max-w-md px-4 pt-2 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-6">
          <section className="rounded-2xl bg-crimson text-ink p-5 space-y-2.5">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.08em] tabular-nums text-ink">
              04 / CIRCLE SHUFFLE
            </p>
            <h1 className="font-display font-extrabold text-[clamp(2.5rem,11vw,4.5rem)] leading-[1.0] tracking-[-0.03em] text-ink">
              Pass until the buzzer hits.
            </h1>
            <p className="text-base leading-[1.38] tracking-[-0.015em] text-ink max-w-[60ch]">
              Put one phone in the middle of the circle. Nobody sees the secret clock.
            </p>
          </section>

          <section aria-labelledby="round-length-heading" className="space-y-2.5">
            <h2
              id="round-length-heading"
              className="text-[13px] font-semibold uppercase tracking-[0.08em] text-charcoal px-1"
            >
              Secret round length
            </h2>
            <div role="group" aria-label="Secret round length" className="grid grid-cols-3 gap-2">
              {DURATION_ORDER.map((id) => {
                const preset = DURATION_PRESETS[id];
                const isSelected = durationPreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDurationPreset(id)}
                    className={`min-h-12 rounded-2xl px-3 py-3 text-left border-2 transition-colors duration-100 space-y-0.5 ${
                      isSelected
                        ? 'bg-paper-white text-ink border-ink'
                        : 'bg-sand text-ink border-transparent hover:border-ink'
                    }`}
                  >
                    <span className="block text-base font-semibold leading-[1.2] tracking-[-0.015em]">
                      {preset.label}
                    </span>
                    <span className="block text-[13px] font-medium leading-[1.2] text-charcoal">
                      {preset.rangeLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="prompt-pace-heading" className="space-y-2.5">
            <h2
              id="prompt-pace-heading"
              className="text-[13px] font-semibold uppercase tracking-[0.08em] text-charcoal px-1"
            >
              Prompt pace
            </h2>
            <div role="group" aria-label="Prompt pace" className="grid grid-cols-2 gap-2.5">
              {PACE_ORDER.map((id) => {
                const preset = PACE_PRESETS[id];
                const isSelected = pacePreset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      pacePresetRef.current = id;
                      setPacePreset(id);
                    }}
                    className={`min-h-12 rounded-2xl px-4 py-3 text-left border-2 transition-colors duration-100 space-y-0.5 ${
                      isSelected
                        ? 'bg-paper-white text-ink border-ink'
                        : 'bg-sand text-ink border-transparent hover:border-ink'
                    }`}
                  >
                    <span className="block text-base font-semibold leading-[1.2] tracking-[-0.015em]">
                      {preset.label}
                    </span>
                    <span className="block text-[13px] font-medium leading-[1.2] text-charcoal">
                      {preset.detailLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-label="Audio and haptics">
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={() => {
                const next = !soundEnabled;
                soundEnabledRef.current = next;
                setSoundEnabled(next);
                if (next) {
                  primeAudio(true);
                }
              }}
              className={`w-full min-h-12 rounded-2xl px-4 py-3.5 border-2 flex items-center justify-between gap-3 text-left transition-colors duration-100 ${
                soundEnabled
                  ? 'bg-paper-white text-ink border-ink'
                  : 'bg-sand text-ink border-transparent hover:border-ink'
              }`}
            >
              <span className="flex items-center gap-3">
                {soundEnabled ? (
                  <Volume2 className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                ) : (
                  <VolumeX className="h-5 w-5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                )}
                <span>
                  <span className="block text-base font-semibold leading-[1.2] tracking-[-0.015em]">
                    Sound &amp; Vibration
                  </span>
                  <span className="block text-[13px] leading-[1.2] text-charcoal">
                    Prompt ticks and loud finale buzzer
                  </span>
                </span>
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.06em] ${
                  soundEnabled
                    ? 'bg-voltage-green text-ink'
                    : 'bg-celadon text-ink'
                }`}
              >
                {soundEnabled ? 'On' : 'Off'}
              </span>
            </button>
          </section>

          <button
            type="button"
            onClick={startNewRound}
            className="w-full min-h-12 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-5 py-3.5 text-base font-semibold tracking-[-0.015em] transition-colors duration-100"
          >
            Start Round
          </button>
        </main>
      ) : (
        <main className="mx-auto w-full max-w-md flex-1 px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col justify-between gap-6">
          <section
            aria-label="Circle Shuffle live round"
            className="rounded-2xl bg-crimson text-ink p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xs font-bold uppercase tracking-[0.08em] tabular-nums text-ink">
                04 / CIRCLE SHUFFLE
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.06em] ${
                  isPaused ? 'bg-caution-yellow text-ink' : 'bg-paper-white text-ink'
                }`}
              >
                {isPaused ? 'Paused' : 'Live'}
              </span>
            </div>

            <div className="rounded-2xl bg-paper-white text-ink border-2 border-ink p-6 min-h-[256px] flex flex-col justify-between gap-6">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.08em] text-charcoal">
                {isPaused
                  ? 'Paused — hold gifts still'
                  : pacePreset === 'manual'
                    ? 'Manual pace — tap next prompt'
                    : 'Keep passing until the buzzer'}
              </p>

              <p
                data-testid="circle-shuffle-prompt"
                aria-live="polite"
                className="font-display font-extrabold text-[clamp(2.25rem,10vw,3.5rem)] leading-[1.03] tracking-[-0.03em] text-ink text-left break-words"
              >
                {currentPrompt}
              </p>

              <div className="space-y-2 pt-2">
                <div
                  aria-hidden="true"
                  className="h-2 w-full rounded-full bg-ink p-0.5 overflow-hidden"
                >
                  <div
                    className={`h-full w-full rounded-full ${
                      isPaused
                        ? 'bg-celadon'
                        : 'bg-ember-orange motion-safe:animate-pulse'
                    }`}
                  />
                </div>
                <p className="text-[13px] font-semibold leading-[1.2] tracking-[0.02em] text-charcoal">
                  {isPaused
                    ? 'Timer frozen. Tap Resume when ready.'
                    : 'Secret timer active — no countdown shown.'}
                </p>
              </div>
            </div>
          </section>

          <section aria-label="Round controls" className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={isPaused ? handleResume : handlePause}
                className="min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-ink text-bone-cream hover:bg-charcoal hover:text-paper-white px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100"
              >
                {isPaused ? (
                  <>
                    <Play className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
                    <span>Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleNextPrompt}
                className="min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-transparent text-ink border-2 border-ink hover:bg-sand px-4 py-3 text-base font-semibold tracking-[-0.015em] transition-colors duration-100"
              >
                <SkipForward className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
                <span>Next Prompt</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleStopNow}
              className="w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-crimson text-ink border-2 border-ink hover:opacity-90 px-5 py-3 text-base font-semibold tracking-[-0.015em] transition-opacity duration-100"
            >
              <Square className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
              <span>Stop Now</span>
            </button>
          </section>
        </main>
      )}
    </div>
  );
}
