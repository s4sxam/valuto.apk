import { describe, expect, test } from 'vitest';
import {
  getMonthlyWrappedUnlockStatus,
  getYearlyDropDayInDecember,
  getYearlyWrappedUnlockStatus,
} from './wrappedSchedule';

describe('wrappedSchedule', () => {
  test('monthly wrapped stays locked mid-month and unlocks in the last 3 days', () => {
    const mid = getMonthlyWrappedUnlockStatus(4, 2027, new Date(2027, 3, 15));
    expect(mid.unlocked).toBe(false);
    expect(mid.unlockDay).toBe(28); // April has 30 days -> 28, 29, 30
    expect(mid.daysRemaining).toBe(13);

    const drop = getMonthlyWrappedUnlockStatus(4, 2027, new Date(2027, 3, 28));
    expect(drop.unlocked).toBe(true);
    expect(drop.isDropDayToday).toBe(true);
    expect(drop.daysRemaining).toBe(0);

    const lastDay = getMonthlyWrappedUnlockStatus(4, 2027, new Date(2027, 3, 30));
    expect(lastDay.unlocked).toBe(true);
    expect(lastDay.isDropDayToday).toBe(false);
  });

  test('past months and past years are always unlocked', () => {
    const pastMonth = getMonthlyWrappedUnlockStatus(12, 2026, new Date(2027, 0, 2));
    expect(pastMonth.unlocked).toBe(true);
    expect(pastMonth.isPastPeriod).toBe(true);

    const pastYear = getYearlyWrappedUnlockStatus(2026, 'user_1', new Date(2027, 0, 2));
    expect(pastYear.unlocked).toBe(true);
    expect(pastYear.isPastPeriod).toBe(true);
  });

  test('yearly drop day is deterministically random within Dec 25..31', () => {
    const days = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const d = getYearlyDropDayInDecember(2027, `user_${i}`);
      expect(d).toBeGreaterThanOrEqual(25);
      expect(d).toBeLessThanOrEqual(31);
      days.add(d);
    }
    // Across 40 seeds we should see variety inside the final week
    expect(days.size).toBeGreaterThan(2);

    // Same user & year is always stable
    expect(getYearlyDropDayInDecember(2027, 'same_uid')).toBe(
      getYearlyDropDayInDecember(2027, 'same_uid')
    );
  });

  test('yearly wrapped unlocks strictly on or after its December drop day', () => {
    const seed = 'test_user_abc';
    const dropDay = getYearlyDropDayInDecember(2027, seed);

    const before = getYearlyWrappedUnlockStatus(2027, seed, new Date(2027, 11, dropDay - 1));
    expect(before.unlocked).toBe(false);
    expect(before.daysRemaining).toBe(1);

    const onDay = getYearlyWrappedUnlockStatus(2027, seed, new Date(2027, 11, dropDay));
    expect(onDay.unlocked).toBe(true);
    expect(onDay.isDropDayToday).toBe(true);

    const dec31 = getYearlyWrappedUnlockStatus(2027, seed, new Date(2027, 11, 31));
    expect(dec31.unlocked).toBe(true);
  });
});
