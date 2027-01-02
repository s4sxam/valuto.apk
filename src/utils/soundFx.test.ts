import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  isSoundEnabled,
  playCoin,
  playDelete,
  playError,
  playSuccess,
  playTap,
  playToggle,
  resetSoundCacheForTests,
  setSoundEnabled,
  subscribeSoundEnabled,
} from './soundFx';

afterEach(() => {
  resetSoundCacheForTests();
  vi.unstubAllGlobals();
});

describe('soundFx', () => {
  test('defaults to enabled and safely no-ops without window/AudioContext', () => {
    expect(isSoundEnabled()).toBe(true);
    expect(() => {
      playTap();
      playToggle(true);
      playToggle(false);
      playSuccess();
      playCoin();
      playDelete();
      playError();
    }).not.toThrow();
  });

  test('persists sound preference and notifies subscribers', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });

    const spy = vi.fn();
    const unsub = subscribeSoundEnabled(spy);

    expect(isSoundEnabled()).toBe(true);
    setSoundEnabled(false);
    expect(isSoundEnabled()).toBe(false);
    expect(spy).toHaveBeenCalledWith(false);
    expect(store.get('valuto_sound_fx_v1')).toBe('0');

    resetSoundCacheForTests();
    expect(isSoundEnabled()).toBe(false);

    setSoundEnabled(true);
    expect(isSoundEnabled()).toBe(true);
    expect(spy).toHaveBeenCalledWith(true);
    expect(store.get('valuto_sound_fx_v1')).toBe('1');
    unsub();
  });
});
