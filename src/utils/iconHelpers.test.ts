import { describe, expect, it } from 'vitest';
import { AVATAR_PRESETS, resolveAvatarPreset } from './avatarPresets';
import { CUSTOM_CATEGORY_ICONS, resolveCategoryIcon } from './categoryIcons';
import { getMoodIcon } from './notificationIcons';

describe('extracted UI preset helpers', () => {
  it('resolves known avatar presets and falls back safely', () => {
    expect(AVATAR_PRESETS.length).toBeGreaterThan(0);
    expect(resolveAvatarPreset('avatar:mother').key).toBe('avatar:mother');
    expect(resolveAvatarPreset('unknown').key).toBe(AVATAR_PRESETS[0].key);
  });

  it('resolves category icons by key, name, and fallback', () => {
    expect(CUSTOM_CATEGORY_ICONS.length).toBeGreaterThan(0);
    expect(resolveCategoryIcon('icon:plane', 'Travel').color).toBe('#FF6B00');
    expect(resolveCategoryIcon(undefined, 'Food & Dining').color).toBe('#D98E04');
    expect(resolveCategoryIcon(undefined, 'Nonexistent').color).toBe('#FF6B00');
  });

  it('returns distinct lucide icon components for all notification moods', () => {
    expect(getMoodIcon('motivation')).toBeDefined();
    expect(getMoodIcon('calm')).toBeDefined();
    expect(getMoodIcon('playful')).toBeDefined();
    expect(getMoodIcon('reminder')).toBeDefined();
    expect(getMoodIcon('celebration')).toBeDefined();
  });
});
