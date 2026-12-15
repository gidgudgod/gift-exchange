type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

interface ToneOptions {
  type: OscillatorType;
  startFreq: number;
  endFreq: number;
  startTime: number;
  duration: number;
  peakGain: number;
}

let cachedAudioContext: AudioContext | null = null;
let cachedAudioCtor: typeof AudioContext | null = null;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return (
    window.AudioContext ??
    (window as WindowWithWebkitAudio).webkitAudioContext ??
    null
  );
}

function getOrCreateAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    return null;
  }

  if (
    cachedAudioContext &&
    cachedAudioCtor === AudioCtx &&
    cachedAudioContext.state !== 'closed'
  ) {
    if (cachedAudioContext.state !== 'running') {
      try {
        void cachedAudioContext.resume?.().catch(() => {});
      } catch {
        // Ignore resume rejections outside user gestures.
      }
    }
    return cachedAudioContext;
  }

  if (cachedAudioContext && cachedAudioContext.state !== 'closed') {
    try {
      void cachedAudioContext.close?.().catch(() => {});
    } catch {
      // Ignore close errors when replacing a stale context.
    }
  }

  try {
    const ctx = new AudioCtx();
    cachedAudioContext = ctx;
    cachedAudioCtor = AudioCtx;
    if (ctx.state !== 'closed' && ctx.state !== 'running') {
      try {
        void ctx.resume?.().catch(() => {});
      } catch {
        // Ignore resume rejections outside user gestures.
      }
    }
    return ctx;
  } catch {
    cachedAudioContext = null;
    cachedAudioCtor = null;
    return null;
  }
}

function scheduleTone(ctx: AudioContext, options: ToneOptions): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const { type, startFreq, endFreq, startTime, duration, peakGain } = options;

  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, startTime);
  if (endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime?.(endFreq, startTime + duration);
  }

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.exponentialRampToValueAtTime?.(peakGain, startTime + Math.min(0.02, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime?.(0.001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.onended = () => {
    try {
      osc.disconnect?.();
      gain.disconnect?.();
    } catch {
      // Ignore node disconnect failures on torn-down contexts.
    }
  };

  osc.start(startTime);
  osc.stop(startTime + duration + 0.01);
}

/**
 * Unlocks or resumes the shared Web Audio context during a user gesture so delayed round buzzers play on mobile.
 */
export function primeAudio(enabled: boolean): void {
  if (!enabled) {
    return;
  }
  try {
    getOrCreateAudioContext();
  } catch {
    // Safely ignore unsupported audio environments.
  }
}

/**
 * Plays a subtle rising tick when Circle Shuffle advances to a new passing prompt.
 */
export function playPromptTick(enabled: boolean): void {
  if (!enabled) {
    return;
  }
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime ?? 0;
    scheduleTone(ctx, {
      type: 'triangle',
      startFreq: 680,
      endFreq: 920,
      startTime: now,
      duration: 0.075,
      peakGain: 0.08,
    });
  } catch {
    // Safely no-op when Web Audio is unavailable or blocked.
  }
}

/**
 * Plays a distinct two-pulse celebratory buzzer when the secret Circle Shuffle timer ends.
 */
export function playFinaleBuzzer(enabled: boolean): void {
  if (!enabled) {
    return;
  }
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime ?? 0;

    scheduleTone(ctx, {
      type: 'sawtooth',
      startFreq: 330,
      endFreq: 330,
      startTime: now,
      duration: 0.16,
      peakGain: 0.12,
    });
    scheduleTone(ctx, {
      type: 'triangle',
      startFreq: 440,
      endFreq: 440,
      startTime: now,
      duration: 0.16,
      peakGain: 0.11,
    });
    scheduleTone(ctx, {
      type: 'sawtooth',
      startFreq: 440,
      endFreq: 392,
      startTime: now + 0.2,
      duration: 0.38,
      peakGain: 0.14,
    });
    scheduleTone(ctx, {
      type: 'triangle',
      startFreq: 659.25,
      endFreq: 659.25,
      startTime: now + 0.2,
      duration: 0.38,
      peakGain: 0.12,
    });
  } catch {
    // Safely no-op when Web Audio is unavailable or blocked.
  }
}

/**
 * Triggers device haptic vibration when enabled and supported.
 */
export function triggerVibration(pattern: number | number[], enabled: boolean): void {
  if (!enabled || typeof navigator === 'undefined') {
    return;
  }
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Safely no-op when vibration is blocked or unsupported.
  }
}
