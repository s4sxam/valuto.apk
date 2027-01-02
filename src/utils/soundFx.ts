const STORAGE_KEY = 'valuto_sound_fx_v1';

type SoundListener = (enabled: boolean) => void;
const listeners = new Set<SoundListener>();

let cachedCtx: AudioContext | null = null;
let cachedEnabled: boolean | null = null;

function readStorageEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return true;
    return raw !== '0' && raw !== 'false';
  } catch {
    return true;
  }
}

export function isSoundEnabled(): boolean {
  if (cachedEnabled === null) {
    cachedEnabled = readStorageEnabled();
  }
  return cachedEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  cachedEnabled = enabled;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }
  listeners.forEach((fn) => fn(enabled));
}

export function subscribeSoundEnabled(listener: SoundListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test helper to reset cached preference state between unit tests. */
export function resetSoundCacheForTests(): void {
  cachedEnabled = null;
  cachedCtx = null;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!cachedCtx || cachedCtx.state === 'closed') {
      cachedCtx = new Ctor();
    }
    if (cachedCtx.state === 'suspended') {
      void cachedCtx.resume().catch(() => {
        // Autoplay policy may block until next user gesture
      });
    }
    return cachedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    freq: number;
    endFreq?: number;
    startOffset?: number;
    duration: number;
    volume: number;
    attack?: number;
  }
): void {
  const now = ctx.currentTime + (opts.startOffset ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freq, now);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.endFreq),
      now + opts.duration
    );
  }

  const attack = opts.attack ?? 0.008;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(opts.volume, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.duration + 0.02);
}

/** Crisp tactile micro-tick for buttons, tabs, and chips. */
export function playTap(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, {
      type: 'sine',
      freq: 580,
      endFreq: 260,
      duration: 0.055,
      volume: 0.045,
      attack: 0.004,
    });
  } catch {
    // swallow audio synthesis errors
  }
}

/** Soft directional pop for toggles, space switcher, and day/night switch. */
export function playToggle(on: boolean): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, {
      type: 'triangle',
      freq: on ? 390 : 520,
      endFreq: on ? 660 : 320,
      duration: 0.085,
      volume: 0.055,
      attack: 0.006,
    });
  } catch {
    // swallow
  }
}

/** Warm ascending chord chime for saving expenses or completing tasks. */
export function playSuccess(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, {
      type: 'sine',
      freq: 523.25, // C5
      duration: 0.16,
      volume: 0.075,
      attack: 0.008,
    });
    playTone(ctx, {
      type: 'sine',
      freq: 659.25, // E5
      startOffset: 0.065,
      duration: 0.22,
      volume: 0.075,
      attack: 0.008,
    });
    playTone(ctx, {
      type: 'triangle',
      freq: 783.99, // G5
      startOffset: 0.13,
      duration: 0.28,
      volume: 0.045,
      attack: 0.01,
    });
  } catch {
    // swallow
  }
}

/** Bright sparkle coin chime for Pocket Money, income inflows, and savings goals. */
export function playCoin(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, {
      type: 'sine',
      freq: 987.77, // B5
      duration: 0.14,
      volume: 0.065,
      attack: 0.005,
    });
    playTone(ctx, {
      type: 'sine',
      freq: 1318.51, // E6
      startOffset: 0.075,
      duration: 0.34,
      volume: 0.075,
      attack: 0.005,
    });
    playTone(ctx, {
      type: 'triangle',
      freq: 1975.53, // B6 subtle shimmer
      startOffset: 0.095,
      duration: 0.24,
      volume: 0.025,
      attack: 0.006,
    });
  } catch {
    // swallow
  }
}

/** Soft muted descending thud for deletions. */
export function playDelete(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, {
      type: 'triangle',
      freq: 220,
      endFreq: 95,
      duration: 0.12,
      volume: 0.065,
      attack: 0.005,
    });
  } catch {
    // swallow
  }
}

/** Subtle low double-pulse for validation or network errors. */
export function playError(): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, {
      type: 'sawtooth',
      freq: 190,
      endFreq: 155,
      duration: 0.09,
      volume: 0.035,
      attack: 0.005,
    });
    playTone(ctx, {
      type: 'sawtooth',
      freq: 155,
      endFreq: 125,
      startOffset: 0.1,
      duration: 0.13,
      volume: 0.035,
      attack: 0.005,
    });
  } catch {
    // swallow
  }
}

export type NotificationSoundPack = 'glass' | 'coin' | 'marimba' | 'whisper' | 'mute';

export const SOUND_PACK_META: Record<
  NotificationSoundPack,
  { label: string; desc: string }
> = {
  glass: { label: 'Soft Glass', desc: 'Crisp airy harmonic chime' },
  coin: { label: 'Retro Coin', desc: 'Bright playful arcade sparkle' },
  marimba: { label: 'Marimba', desc: 'Warm wooden acoustic pulse' },
  whisper: { label: 'Whisper', desc: 'Subtle single low tick' },
  mute: { label: 'Silent', desc: 'No sound on arrival' },
};

/** Mood-aware chime synth honoring the chosen sound pack and global Sound FX toggle. */
export function playMoodChime(
  mood: 'motivation' | 'calm' | 'playful' | 'reminder' | 'celebration',
  pack: NotificationSoundPack = 'glass'
): void {
  if (!isSoundEnabled() || pack === 'mute') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (pack === 'whisper') {
      playTone(ctx, {
        type: 'sine',
        freq: mood === 'celebration' ? 520 : mood === 'calm' ? 320 : 410,
        duration: 0.06,
        volume: 0.025,
        attack: 0.012,
      });
      return;
    }

    if (pack === 'coin') {
      if (mood === 'celebration' || mood === 'motivation') {
        playCoin();
      } else {
        playTone(ctx, {
          type: 'square',
          freq: mood === 'playful' ? 880 : 660,
          endFreq: mood === 'playful' ? 1175 : 880,
          duration: 0.09,
          volume: 0.028,
          attack: 0.004,
        });
      }
      return;
    }

    if (pack === 'marimba') {
      const notes =
        mood === 'celebration'
          ? [523.25, 659.25, 783.99, 1046.5]
          : mood === 'motivation'
          ? [440, 554.37, 659.25]
          : mood === 'calm'
          ? [329.63, 392.0]
          : mood === 'playful'
          ? [587.33, 493.88, 659.25]
          : [392.0, 523.25];
      notes.forEach((freq, i) => {
        playTone(ctx, {
          type: 'triangle',
          freq,
          endFreq: freq * 0.992,
          startOffset: i * 0.075,
          duration: 0.19,
          volume: 0.07,
          attack: 0.004,
        });
      });
      return;
    }

    // Default: Soft Glass
    if (mood === 'celebration') {
      playTone(ctx, { type: 'sine', freq: 659.25, duration: 0.22, volume: 0.06 });
      playTone(ctx, { type: 'sine', freq: 987.77, startOffset: 0.07, duration: 0.3, volume: 0.055 });
      playTone(ctx, { type: 'triangle', freq: 1318.51, startOffset: 0.14, duration: 0.36, volume: 0.03 });
    } else if (mood === 'motivation') {
      playTone(ctx, { type: 'sine', freq: 523.25, duration: 0.18, volume: 0.055 });
      playTone(ctx, { type: 'sine', freq: 783.99, startOffset: 0.08, duration: 0.26, volume: 0.05 });
    } else if (mood === 'calm') {
      playTone(ctx, { type: 'sine', freq: 392.0, duration: 0.35, volume: 0.04, attack: 0.025 });
      playTone(ctx, { type: 'sine', freq: 523.25, startOffset: 0.12, duration: 0.42, volume: 0.03, attack: 0.03 });
    } else if (mood === 'playful') {
      playTone(ctx, { type: 'triangle', freq: 587.33, endFreq: 783.99, duration: 0.11, volume: 0.05 });
      playTone(ctx, { type: 'triangle', freq: 783.99, endFreq: 1046.5, startOffset: 0.09, duration: 0.14, volume: 0.045 });
    } else {
      playTone(ctx, { type: 'sine', freq: 440, duration: 0.12, volume: 0.045 });
      playTone(ctx, { type: 'sine', freq: 554.37, startOffset: 0.09, duration: 0.16, volume: 0.045 });
    }
  } catch {
    // swallow audio synthesis errors
  }
}

/** Distinct tactile haptic signatures per mood (safe no-op on desktop browsers). */
export function triggerMoodHaptic(
  mood: 'motivation' | 'calm' | 'playful' | 'reminder' | 'celebration',
  critical = false
): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    if (critical) {
      navigator.vibrate([28, 45, 28, 45, 36]);
      return;
    }
    switch (mood) {
      case 'calm':
        navigator.vibrate([12]);
        break;
      case 'celebration':
        navigator.vibrate([18, 40, 26]);
        break;
      case 'motivation':
        navigator.vibrate([22, 30, 16]);
        break;
      case 'playful':
        navigator.vibrate([10, 25, 10]);
        break;
      case 'reminder':
        navigator.vibrate([18, 55, 18]);
        break;
    }
  } catch {
    // ignore unsupported vibration errors
  }
}

