import { describe, expect, test } from 'vitest';
import {
  ALL_MOODS,
  applyPersonalityVoice,
  buildContextualCandidates,
  buildMissedDigestNotification,
  computeMoodAnalytics,
  createDefaultLearningState,
  DEFAULT_NOTIFICATION_PREFS,
  evaluateCustomRules,
  generateMadLibTemplate,
  getNextRandomDelayMs,
  isCategoryOnCooldown,
  isQuietHour,
  maskAmountsInText,
  NotificationContextSnapshot,
  PACE_RANGES_MS,
  pickNextNotification,
  prioritizeBurst,
  sanitizePrefs,
  selectMoodByBandit,
} from './notificationEngine';

const EMPTY_SNAPSHOT: NotificationContextSnapshot = {
  totalSpent: 0,
  currentBudget: 0,
  effectiveBudget: 0,
  remaining: 0,
  totalIncome: 0,
  savingsRate: null,
  dueBillsCount: 0,
  expenseCount: 0,
  todayExpenseCount: 0,
  todaySpend: 0,
  dailyAverage: 0,
  hasPocketMoneyThisMonth: false,
  dayOfMonth: 10,
  daysInMonth: 30,
  educationCount: 0,
  categoryTodayMap: {},
  loggingStreakDays: 0,
};

describe('notificationEngine V2', () => {
  test('quiet hours handle overnight wrap-around and daytime windows cleanly', () => {
    expect(isQuietHour(23, 22, 8)).toBe(true);
    expect(isQuietHour(2, 22, 8)).toBe(true);
    expect(isQuietHour(7, 22, 8)).toBe(true);
    expect(isQuietHour(8, 22, 8)).toBe(false);
    expect(isQuietHour(14, 22, 8)).toBe(false);
    expect(isQuietHour(10, 10, 10)).toBe(false);
    expect(isQuietHour(13, 12, 14)).toBe(true);
  });

  test('random delay respects pace bounds and applies exponential anti-fatigue backoff', () => {
    for (const pace of ['gentle', 'balanced', 'active'] as const) {
      const { minMs, maxMs } = PACE_RANGES_MS[pace];
      expect(getNextRandomDelayMs(pace, () => 0)).toBe(minMs);
      const mid = getNextRandomDelayMs(pace, () => 0.5);
      expect(mid).toBeGreaterThanOrEqual(minMs);
      expect(mid).toBeLessThanOrEqual(maxMs);
    }
    const base = getNextRandomDelayMs('balanced', () => 0, 0);
    expect(getNextRandomDelayMs('balanced', () => 0, 3)).toBe(base * 2);
    expect(getNextRandomDelayMs('balanced', () => 0, 6)).toBe(base * 4);
  });

  test('builds hyper-contextual alerts for bills, budget, vault, warranty, split, zero-spend, EOM, and education', () => {
    const cands = buildContextualCandidates(
      {
        ...EMPTY_SNAPSHOT,
        totalSpent: 8500,
        currentBudget: 10000,
        effectiveBudget: 10000,
        remaining: 1500,
        totalIncome: 20000,
        savingsRate: 57,
        dueBillsCount: 2,
        firstDueBillId: 'rem_1',
        firstDueBillTitle: 'Wi-Fi',
        upcomingBillTitle: 'Spotify',
        upcomingBillDays: 1,
        expenseCount: 10,
        todayExpenseCount: 0,
        hasPocketMoneyThisMonth: true,
        dayOfMonth: 29,
        daysInMonth: 30,
        topCategoryName: 'Food',
        topCategorySpend: 4200,
        topCategorySharePct: 49,
        educationCount: 2,
        nearVaultId: 'v1',
        nearVaultTitle: 'Laptop',
        nearVaultPct: 75,
        nearVaultLeft: 5000,
        expiringWarrantyTitle: 'Earbuds',
        expiringWarrantyDays: 7,
        unsettledSplitTitle: 'Dinner',
        unsettledSplitDays: 9,
        unsettledSplitAmount: 840,
        loggingStreakDays: 5,
        activeTripTitle: 'Goa',
        activeTripSpentPct: 70,
      },
      21
    );
    const ids = cands.map((c) => c.id);
    expect(ids.some((id) => id.startsWith('ctx_bills_2'))).toBe(true);
    expect(ids).toContain('ctx_budget_warn');
    expect(ids).toContain('ctx_savings_win');
    expect(ids).toContain('ctx_zero_spend');
    expect(ids).toContain('ctx_eom_surplus');
    expect(ids).toContain('ctx_edu_praise');
    expect(ids.some((id) => id.startsWith('ctx_warranty_'))).toBe(true);
    expect(ids.some((id) => id.startsWith('ctx_split_'))).toBe(true);
    expect(ids.some((id) => id.startsWith('ctx_vault_'))).toBe(true);
    expect(ids.some((id) => id.startsWith('ctx_trip_'))).toBe(true);
    expect(ids.some((id) => id.startsWith('ctx_streak_'))).toBe(true);
  });

  test('prioritizeBurst selects critical items above mood noise', () => {
    const burst = prioritizeBurst([
      { id: 'm', mood: 'playful', priority: 'mood', title: 'Hi', body: 'Hi' },
      { id: 'c', mood: 'reminder', priority: 'critical', title: 'Bill', body: 'Pay' },
      { id: 's', mood: 'celebration', priority: 'streak', title: 'Streak', body: 'Nice' },
    ]);
    expect(burst.winner?.id).toBe('c');
    expect(burst.suppressed).toHaveLength(2);
  });

  test('evaluateCustomRules triggers when spending or balance thresholds cross', () => {
    const hits = evaluateCustomRules(
      [
        {
          id: 'r1',
          enabled: true,
          label: 'Food Alert',
          metric: 'category_daily',
          categoryName: 'Food',
          operator: '>',
          threshold: 400,
          targetMood: 'playful',
        },
        {
          id: 'r2',
          enabled: true,
          label: 'Low Balance',
          metric: 'remaining_budget',
          operator: '<',
          threshold: 2000,
          targetMood: 'calm',
        },
      ],
      {
        ...EMPTY_SNAPSHOT,
        remaining: 1200,
        categoryTodayMap: { 'Food & Dining': 650 },
      }
    );
    expect(hits.map((h) => h.id)).toEqual(['rule_r1', 'rule_r2']);
  });

  test('personality voice packs, Mad-Libs generator, and privacy masking work cleanly', () => {
    const cfo = applyPersonalityVoice('Chai time!', 'Track it now!', 'cfo', 'playful');
    expect(cfo.title.startsWith('BRIEF:')).toBe(true);

    const zen = applyPersonalityVoice('Go!', 'Keep saving!', 'zen', 'motivation');
    expect(zen.body).toContain('Breathe easy.');

    const ml = generateMadLibTemplate('motivation', { ...EMPTY_SNAPSHOT, effectiveBudget: 5000, remaining: 2300 }, () => 0.1);
    expect(ml.body).toContain('₹2,300');

    expect(maskAmountsInText('Left: ₹1,234.50 and ₹500')).toBe('Left: ₹•••• and ₹••••');
  });

  test('cooldowns, bandit selection, missed digest, and Mood Wrapped stats work correctly', () => {
    const now = 10_000_000;
    expect(isCategoryOnCooldown('bills', { bills: now - 3_600_000 }, 6, now)).toBe(true);
    expect(isCategoryOnCooldown('bills', { bills: now - 7 * 3_600_000 }, 6, now)).toBe(false);

    const learning = createDefaultLearningState();
    learning.moodStats.celebration = { shown: 10, tapped: 9, dismissed: 1 };
    learning.activeHours[19] = 12;
    const picked = selectMoodByBandit(['calm', 'celebration'], learning.moodStats, () => 0.5);
    expect(['calm', 'celebration']).toContain(picked);

    const digest = buildMissedDigestNotification(36, { ...EMPTY_SNAPSHOT, dueBillsCount: 2, effectiveBudget: 8000, remaining: 3000 }, now);
    expect(digest?.title).toContain('While you were away');

    const stats = computeMoodAnalytics(
      [
        {
          id: '1',
          mood: 'celebration',
          title: 'Win',
          body: 'Nice',
          createdAt: now,
          read: true,
          pinned: true,
        },
      ],
      learning,
      5
    );
    expect(stats.mostTappedMood).toBe('celebration');
    expect(stats.peakHour).toBe(19);
    expect(stats.savedWisdomCount).toBe(1);
    expect(stats.recentPoolSize).toBe(5);
  });

  test('pickNextNotification respects enabledMoods, avoids repeats, and sanitizePrefs clamps bad inputs', () => {
    const first = pickNextNotification({
      enabledMoods: ['calm'],
      recentIds: [],
      snapshot: EMPTY_SNAPSHOT,
      hour: 19,
      nowMs: 1000,
      rng: () => 0.5,
    });
    expect(first.notification.mood).toBe('calm');

    const sanitized = sanitizePrefs({
      pace: 'warp',
      personality: 'alien',
      preset: 'unknown',
      soundPack: 'dubstep',
      quietStartHour: 99,
      quietEndHour: -5,
      cooldownHours: 999,
      enabledMoods: [],
      enabled: false,
    });
    expect(sanitized.pace).toBe(DEFAULT_NOTIFICATION_PREFS.pace);
    expect(sanitized.personality).toBe('coach');
    expect(sanitized.preset).toBe('standard');
    expect(sanitized.soundPack).toBe('glass');
    expect(sanitized.quietStartHour).toBe(23);
    expect(sanitized.quietEndHour).toBe(0);
    expect(sanitized.cooldownHours).toBe(24);
    expect(sanitized.enabledMoods).toEqual(ALL_MOODS);
    expect(sanitized.enabled).toBe(false);
  });
});
