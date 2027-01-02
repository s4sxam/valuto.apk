export interface WrappedUnlockStatus {
  unlocked: boolean;
  /** Number of days remaining until unlock (0 if unlocked) */
  daysRemaining: number;
  /** Day-of-month when the drop opens (for current period) */
  unlockDay: number;
  /** Month (1-12) when the drop opens */
  unlockMonth: number;
  /** Progress ratio 0..1 leading up to unlock */
  progressPct: number;
  /** Whether this period is already in the past (always unlocked) */
  isPastPeriod: boolean;
  /** Whether today is the exact drop day */
  isDropDayToday: boolean;
  /** Friendly human status label */
  statusLabel: string;
}

/**
 * Deterministic 32-bit hash (FNV-1a style) so the secret December drop day
 * is random-feeling per user & year yet stays stable across refreshes.
 */
function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Picks a deterministic random day in December's final week (Dec 25–31)
 * for a given user & year.
 */
export function getYearlyDropDayInDecember(year: number, userSeed: string = 'valuto'): number {
  const hash = hashSeed(`${userSeed}:${year}:yearly_wrapped_drop`);
  return 25 + (hash % 7); // 25, 26, 27, 28, 29, 30, or 31
}

/**
 * Monthly Wrapped unlocks at the end of the month (final 3 days: daysInMonth - 2 .. daysInMonth),
 * and stays permanently unlocked for all past months.
 */
export function getMonthlyWrappedUnlockStatus(
  month: number,
  year: number,
  now: Date = new Date()
): WrappedUnlockStatus {
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  const nowDay = now.getDate();

  const daysInTarget = new Date(year, month, 0).getDate();
  const unlockDay = Math.max(1, daysInTarget - 2); // final 3 days of the month

  const isPastPeriod = year < nowYear || (year === nowYear && month < nowMonth);
  const isFuturePeriod = year > nowYear || (year === nowYear && month > nowMonth);

  if (isPastPeriod) {
    return {
      unlocked: true,
      daysRemaining: 0,
      unlockDay,
      unlockMonth: month,
      progressPct: 100,
      isPastPeriod: true,
      isDropDayToday: false,
      statusLabel: 'Unlocked recap',
    };
  }

  if (isFuturePeriod) {
    return {
      unlocked: false,
      daysRemaining: daysInTarget,
      unlockDay,
      unlockMonth: month,
      progressPct: 0,
      isPastPeriod: false,
      isDropDayToday: false,
      statusLabel: 'Coming soon',
    };
  }

  const unlocked = nowDay >= unlockDay;
  const daysRemaining = unlocked ? 0 : unlockDay - nowDay;
  const progressPct = unlocked
    ? 100
    : Math.min(99, Math.max(4, Math.round((nowDay / unlockDay) * 100)));

  return {
    unlocked,
    daysRemaining,
    unlockDay,
    unlockMonth: month,
    progressPct,
    isPastPeriod: false,
    isDropDayToday: nowDay === unlockDay,
    statusLabel: unlocked
      ? 'Month-end drop live!'
      : daysRemaining === 1
      ? 'Drops tomorrow'
      : `Drops in ${daysRemaining} days`,
  };
}

/**
 * Yearly Wrapped drops on a surprise random day in the last week of December (Dec 25–31),
 * and stays permanently unlocked for all past years.
 */
export function getYearlyWrappedUnlockStatus(
  year: number,
  userSeed: string = 'valuto',
  now: Date = new Date()
): WrappedUnlockStatus {
  const nowYear = now.getFullYear();
  const dropDay = getYearlyDropDayInDecember(year, userSeed);

  if (year < nowYear) {
    return {
      unlocked: true,
      daysRemaining: 0,
      unlockDay: dropDay,
      unlockMonth: 12,
      progressPct: 100,
      isPastPeriod: true,
      isDropDayToday: false,
      statusLabel: `${year} archive unlocked`,
    };
  }

  if (year > nowYear) {
    return {
      unlocked: false,
      daysRemaining: 365,
      unlockDay: dropDay,
      unlockMonth: 12,
      progressPct: 0,
      isPastPeriod: false,
      isDropDayToday: false,
      statusLabel: 'Surprise December drop',
    };
  }

  const dropDate = new Date(year, 11, dropDay, 0, 0, 0);
  const startOfYear = new Date(year, 0, 1, 0, 0, 0);
  const nowMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

  const unlocked = nowMidnight.getTime() >= dropDate.getTime();
  const msPerDay = 86_400_000;
  const daysRemaining = unlocked
    ? 0
    : Math.max(1, Math.ceil((dropDate.getTime() - nowMidnight.getTime()) / msPerDay));
  const totalSpanDays = Math.max(1, (dropDate.getTime() - startOfYear.getTime()) / msPerDay);
  const elapsedDays = Math.max(0, (nowMidnight.getTime() - startOfYear.getTime()) / msPerDay);
  const progressPct = unlocked
    ? 100
    : Math.min(99, Math.max(2, Math.round((elapsedDays / totalSpanDays) * 100)));

  return {
    unlocked,
    daysRemaining,
    unlockDay: dropDay,
    unlockMonth: 12,
    progressPct,
    isPastPeriod: false,
    isDropDayToday: nowMidnight.getTime() === dropDate.getTime(),
    statusLabel: unlocked
      ? `${year} drop is live!`
      : 'Surprise drop in the last week of Dec',
  };
}
