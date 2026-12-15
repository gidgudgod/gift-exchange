import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CircleShuffleGame } from '@/components/circle-shuffle/CircleShuffleGame';
import {
  DURATION_PRESETS,
  PACE_PRESETS,
  createShuffledDeck,
  pickSecretDurationMs,
} from '@/lib/circle-shuffle/engine';
import {
  playFinaleBuzzer,
  playPromptTick,
  triggerVibration,
} from '@/lib/circle-shuffle/sound';
import { CIRCLE_SHUFFLE_PROMPTS } from '@/lib/content';

describe('Circle Shuffle (1-Phone Mode)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
    vi.stubGlobal('jest', {
      advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms),
    });
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('pins duration ranges (1-2m, 2-4m, 4-6m) and pace intervals (8s, 5s, 3.5s, manual)', () => {
    expect(DURATION_PRESETS.quick).toMatchObject({ minMs: 60_000, maxMs: 120_000 });
    expect(DURATION_PRESETS.standard).toMatchObject({ minMs: 120_000, maxMs: 240_000 });
    expect(DURATION_PRESETS.long).toMatchObject({ minMs: 240_000, maxMs: 360_000 });
    expect(PACE_PRESETS).toMatchObject({
      calm: { intervalMs: 8000 },
      normal: { intervalMs: 5000 },
      chaotic: { intervalMs: 3500 },
      manual: { intervalMs: null },
    });
    expect(pickSecretDurationMs('standard', () => 0.5)).toBe(180_000);
    expect(pickSecretDurationMs('quick', () => 0)).toBe(60_000);
    expect(pickSecretDurationMs('long', () => 1)).toBe(360_000);

    const lastPrompt = CIRCLE_SHUFFLE_PROMPTS[0]!;
    const reshuffled = createShuffledDeck(CIRCLE_SHUFFLE_PROMPTS, lastPrompt, () => 0);
    expect(reshuffled).toHaveLength(CIRCLE_SHUFFLE_PROMPTS.length);
    expect(new Set(reshuffled)).toEqual(new Set(CIRCLE_SHUFFLE_PROMPTS));
    expect(reshuffled[0]).not.toBe(lastPrompt);
  });

  it('makes zero fetch calls, hides remaining seconds, freezes countdown on Pause, and shows exact finale copy (Review Focus #5)', async () => {
    const user = userEvent.setup({
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });
    const fetchSpy = vi.mocked(fetch);

    render(<CircleShuffleGame secretDurationResolver={() => 10_000} />);

    await user.click(screen.getByRole('button', { name: /start round/i }));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/\b10s\b|\b0:10\b/i)).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(6000);
    });

    await user.click(screen.getByRole('button', { name: /pause/i }));
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.queryByText('STOP! Keep the gift in your hands!')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /resume/i }));
    act(() => {
      vi.advanceTimersByTime(4100);
    });

    expect(screen.getByText('STOP! Keep the gift in your hands!')).toBeInTheDocument();
    expect(
      screen.getByText('Ended up holding your own gift? Swap with the person on your left!'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /play another round/i }));
    expect(screen.queryByText('STOP! Keep the gift in your hands!')).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rotates prompts on pace interval, supports manual Next Prompt & Stop Now, and preserves settings on Change Settings', async () => {
    const user = userEvent.setup({
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });
    const resolver = vi.fn().mockReturnValue(60_000);

    render(<CircleShuffleGame secretDurationResolver={resolver} />);

    await user.click(screen.getByRole('button', { name: /chaotic/i }));
    await user.click(screen.getByRole('button', { name: /quick/i }));
    await user.click(screen.getByRole('button', { name: /start round/i }));

    expect(resolver).toHaveBeenCalledWith('quick');

    const firstPrompt = screen.getByTestId('circle-shuffle-prompt').textContent;
    expect(CIRCLE_SHUFFLE_PROMPTS).toContain(firstPrompt);

    act(() => {
      vi.advanceTimersByTime(3550);
    });
    const secondPrompt = screen.getByTestId('circle-shuffle-prompt').textContent;
    expect(secondPrompt).not.toBe(firstPrompt);
    expect(CIRCLE_SHUFFLE_PROMPTS).toContain(secondPrompt);

    await user.click(screen.getByRole('button', { name: /next prompt/i }));
    const thirdPrompt = screen.getByTestId('circle-shuffle-prompt').textContent;
    expect(thirdPrompt).not.toBe(secondPrompt);

    await user.click(screen.getByRole('button', { name: /stop now/i }));
    expect(screen.getByText('STOP! Keep the gift in your hands!')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /change settings/i }));
    expect(screen.getByRole('button', { name: /start round/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /chaotic/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /quick/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('does not auto-advance prompts when Manual pace is selected', async () => {
    const user = userEvent.setup({
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    render(<CircleShuffleGame secretDurationResolver={() => 60_000} />);

    await user.click(screen.getByRole('button', { name: /manual/i }));
    await user.click(screen.getByRole('button', { name: /start round/i }));

    const initialPrompt = screen.getByTestId('circle-shuffle-prompt').textContent;

    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(screen.getByTestId('circle-shuffle-prompt').textContent).toBe(initialPrompt);

    await user.click(screen.getByRole('button', { name: /next prompt/i }));
    expect(screen.getByTestId('circle-shuffle-prompt').textContent).not.toBe(initialPrompt);
  });

  it('safely synthesizes Web Audio & vibration when enabled and no-ops when disabled or unsupported', () => {
    expect(() => playPromptTick(true)).not.toThrow();
    expect(() => playFinaleBuzzer(true)).not.toThrow();
    expect(() => triggerVibration(100, true)).not.toThrow();

    const oscConnect = vi.fn();
    const oscStart = vi.fn();
    const oscStop = vi.fn();
    const gainConnect = vi.fn();
    const setValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();
    const linearRampToValueAtTime = vi.fn();

    const createOscillator = vi.fn(() => ({
      type: 'sine',
      frequency: { setValueAtTime, exponentialRampToValueAtTime },
      connect: oscConnect,
      start: oscStart,
      stop: oscStop,
      onended: null as (() => void) | null,
    }));

    const createGain = vi.fn(() => ({
      gain: { setValueAtTime, exponentialRampToValueAtTime, linearRampToValueAtTime },
      connect: gainConnect,
    }));

    class MockAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createOscillator = createOscillator;
      createGain = createGain;
    }

    const vibrateMock = vi.fn(() => true);
    vi.stubGlobal('AudioContext', MockAudioContext);
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: vibrateMock,
    });

    playPromptTick(false);
    playFinaleBuzzer(false);
    triggerVibration(150, false);
    expect(createOscillator).not.toHaveBeenCalled();
    expect(vibrateMock).not.toHaveBeenCalled();

    playPromptTick(true);
    expect(createOscillator).toHaveBeenCalled();

    const countBeforeBuzzer = createOscillator.mock.calls.length;
    playFinaleBuzzer(true);
    expect(createOscillator.mock.calls.length).toBeGreaterThan(countBeforeBuzzer);

    triggerVibration([150, 80, 200], true);
    expect(vibrateMock).toHaveBeenCalledWith([150, 80, 200]);

    // iOS Safari 'interrupted' AudioContext state resumes on both fresh creation and cached reuse
    const interruptedResume = vi.fn().mockResolvedValue(undefined);
    let interruptedState = 'interrupted';
    class InterruptedAudioContext {
      get state() {
        return interruptedState;
      }
      currentTime = 0;
      destination = {};
      resume = interruptedResume;
      close = vi.fn().mockResolvedValue(undefined);
      createOscillator = createOscillator;
      createGain = createGain;
    }

    vi.stubGlobal('AudioContext', InterruptedAudioContext);
    playPromptTick(true);
    expect(interruptedResume).toHaveBeenCalledTimes(1);
    playFinaleBuzzer(true);
    expect(interruptedResume).toHaveBeenCalledTimes(2);
    interruptedState = 'closed';
  });

  it('cycles through the entire shuffled deck without immediate repeats and respects the Sound & Vibration toggle', async () => {
    const createOscillator = vi.fn(() => ({
      type: 'sine',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null as (() => void) | null,
    }));

    class MockAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createOscillator = createOscillator;
      createGain = vi.fn(() => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      }));
    }

    vi.stubGlobal('AudioContext', MockAudioContext);
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: vibrateMock,
    });

    const user = userEvent.setup({
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    const { unmount } = render(<CircleShuffleGame secretDurationResolver={() => 500_000} />);

    // Mute Sound & Vibration
    const soundBtn = screen.getByRole('button', { name: /sound & vibration/i });
    expect(soundBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(soundBtn);
    expect(soundBtn).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('button', { name: /start round/i }));

    // Exhaust the full deck + 2 more prompts via Next Prompt, confirming no consecutive duplicate
    let previous = screen.getByTestId('circle-shuffle-prompt').textContent;
    for (let i = 0; i < CIRCLE_SHUFFLE_PROMPTS.length + 2; i += 1) {
      await user.click(screen.getByRole('button', { name: /next prompt/i }));
      const next = screen.getByTestId('circle-shuffle-prompt').textContent;
      expect(CIRCLE_SHUFFLE_PROMPTS).toContain(next);
      expect(next).not.toBe(previous);
      previous = next;
    }

    await user.click(screen.getByRole('button', { name: /stop now/i }));
    expect(screen.getByText('STOP! Keep the gift in your hands!')).toBeInTheDocument();
    expect(createOscillator).not.toHaveBeenCalled();
    expect(vibrateMock).not.toHaveBeenCalled();

    // Start again and unmount mid-round to confirm clean timer teardown without throwing
    await user.click(screen.getByRole('button', { name: /play another round/i }));
    unmount();
    act(() => {
      vi.advanceTimersByTime(600_000);
    });
  });

  it('renders only Home without Back when backHref is omitted', () => {
    render(<CircleShuffleGame />);

    expect(screen.getByRole('link', { name: /^home$/i })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: /back/i })).toBeNull();
  });

  it('renders Back alongside Home during setup when backHref is provided and hides Back once live', async () => {
    const user = userEvent.setup({
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    render(<CircleShuffleGame backHref="/?step=mode&mode=circle_shuffle" />);

    expect(screen.getByRole('link', { name: /back/i })).toHaveAttribute(
      'href',
      '/?step=mode&mode=circle_shuffle',
    );
    expect(screen.getByRole('link', { name: /^home$/i })).toHaveAttribute('href', '/');

    await user.click(screen.getByRole('button', { name: /start round/i }));

    expect(screen.queryByRole('link', { name: /back/i })).toBeNull();
    expect(screen.getByRole('link', { name: /^home$/i })).toHaveAttribute('href', '/');
  });
});
