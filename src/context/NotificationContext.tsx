import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useVaulto } from './VaultoContext';
import {
  ALL_MOODS,
  buildContextualCandidates,
  buildMissedDigestNotification,
  computeMoodAnalytics,
  createDefaultLearningState,
  getNextRandomDelayMs,
  isQuietHour,
  loadLearningState,
  loadNotificationHistory,
  loadNotificationPrefs,
  loadRecentTemplateIds,
  maskAmountsInText,
  MAX_HISTORY_ITEMS,
  NotificationAnalyticsSummary,
  NotificationContextSnapshot,
  NotificationLearningState,
  NotificationMood,
  NotificationPrefs,
  NotificationPreset,
  NotificationQuickAction,
  NotificationRule,
  pickNextNotification,
  PRESET_META,
  saveLearningState,
  saveNotificationHistory,
  saveNotificationPrefs,
  saveRecentTemplateIds,
  ValutoNotification,
} from '../domain/notificationEngine';
import {
  getMonthlyWrappedUnlockStatus,
  getYearlyWrappedUnlockStatus,
} from '../domain/wrappedSchedule';
import {
  createTabLeaderElection,
  dispatchOsNotification,
  downloadWisdomQuoteCard,
  isNativeLocalAlertsAvailable,
  requestNativeNotificationPermission,
  syncNativeScheduledAlarms,
} from '../utils/notificationBridge';
import { addAmounts, sumAmounts } from '../domain/money';
import { getWarrantyStatus } from '../domain/warranty';
import { countActionableReminders, getReminderStatus } from '../utils/reminderStatus';
import { playMoodChime, triggerMoodHaptic } from '../utils/soundFx';
import { formatRupees } from '../utils/formatters';
import { SpaceType } from '../types/models';

const MAX_FLOATING = 3;
const WELCOME_NUDGE_DELAY_MS = 16_000;
const SNOOZE_POLL_MS = 15_000;

export type SimulatorScenario =
  | 'burn_rate'
  | 'bill_due'
  | 'zero_spend'
  | 'vault_75'
  | 'payday'
  | 'missed_digest'
  | 'late_night'
  | 'warranty'
  | 'split_nudge'
  | 'education_win';

interface NotificationContextValue {
  prefs: NotificationPrefs;
  learning: NotificationLearningState;
  analytics: NotificationAnalyticsSummary;
  history: ValutoNotification[];
  floating: ValutoNotification[];
  queuedCount: number;
  unreadCount: number;
  nextScheduledAt: number | null;
  inboxOpen: boolean;
  isLeaderTab: boolean;
  nativeSupported: boolean;
  privacyBlurred: boolean;
  setInboxOpen: (open: boolean) => void;
  setFlowSuppressed: (key: string, active: boolean) => void;
  updatePrefs: (patch: Partial<NotificationPrefs>) => void;
  applyPreset: (preset: NotificationPreset) => void;
  toggleMood: (mood: NotificationMood) => void;
  muteMood: (mood: NotificationMood) => void;
  addRule: (rule: Omit<NotificationRule, 'id'>) => void;
  toggleRule: (id: string) => void;
  deleteRule: (id: string) => void;
  triggerRandomNow: (forcedMood?: NotificationMood) => void;
  simulateScenario: (scenario: SimulatorScenario) => void;
  dismissFloating: (id: string, userDismissed?: boolean) => void;
  markAsRead: (id: string, engaged?: boolean) => void;
  markAllRead: () => void;
  togglePin: (id: string) => void;
  snoozeNotification: (id: string, minutes: number) => void;
  runQuickAction: (item: ValutoNotification, action: NotificationQuickAction) => Promise<void>;
  shareQuoteCard: (item: ValutoNotification) => Promise<boolean>;
  clearHistory: () => void;
  resetLearning: () => void;
  requestBrowserPermission: () => Promise<NotificationPermission | 'unsupported'>;
  maskText: (text: string) => string;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function computeDaysUntil(dateStr: string | undefined): number | undefined {
  if (!dateStr) return undefined;
  const target = new Date(`${dateStr}T23:59:59`);
  if (Number.isNaN(target.getTime())) return undefined;
  return Math.ceil((target.getTime() - Date.now()) / 86_400_000);
}

function computeLoggingStreak(timestamps: number[]): number {
  if (timestamps.length === 0) return 0;
  const dayKeys = new Set(
    timestamps.map((ms) => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    })
  );
  let streak = 0;
  const cursor = new Date();
  // Allow streak to stay alive if today has no log yet but yesterday did
  const todayKey = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
  if (!dayKeys.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  for (let i = 0; i < 90; i++) {
    const key = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
    if (!dayKeys.has(key)) break;
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const {
    authUser,
    profile,
    family,
    month,
    year,
    privacyMode,
    totalSpent,
    currentBudget,
    effectiveBudget,
    remaining,
    dailyAverage,
    totalIncome,
    savingsRate,
    reminders,
    expenses,
    familyExpenses,
    categories,
    incomes,
    vaults,
    receipts,
    splits,
    trips,
    activeSpace,
    addExpense,
    toggleReminderPaid,
    transactVault,
    showToast,
  } = useVaulto();

  const [prefs, setPrefs] = useState<NotificationPrefs>(() => ({
    ...loadNotificationPrefs(),
    enabled: true,
  }));
  const [learning, setLearning] = useState<NotificationLearningState>(() => loadLearningState());
  const [history, setHistory] = useState<ValutoNotification[]>(() => loadNotificationHistory());
  const [floating, setFloating] = useState<ValutoNotification[]>([]);
  const [heldQueue, setHeldQueue] = useState<ValutoNotification[]>([]);
  const [nextScheduledAt, setNextScheduledAt] = useState<number | null>(null);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [isLeaderTab, setIsLeaderTab] = useState(true);
  const [suppressionKeys, setSuppressionKeys] = useState<Record<string, boolean>>({});

  const nativeSupported = useMemo(() => isNativeLocalAlertsAvailable(), []);
  const recentIdsRef = useRef<string[]>(loadRecentTemplateIds());
  const timerRef = useRef<number | null>(null);
  const leaderRef = useRef(true);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const learningRef = useRef(learning);
  learningRef.current = learning;
  const historyRef = useRef(history);
  historyRef.current = history;
  const suppressedRef = useRef(false);
  const prevExpenseCountRef = useRef<number | null>(null);
  const prevFamilyCountRef = useRef<number | null>(null);
  const prevIncomeCountRef = useRef<number | null>(null);
  const milestoneScopeRef = useRef<string>('');
  const digestCheckedRef = useRef(false);

  const isSuppressed = useMemo(
    () => Object.values(suppressionKeys).some(Boolean),
    [suppressionKeys]
  );
  suppressedRef.current = isSuppressed;

  const privacyBlurred = privacyMode && prefs.privacyMask;

  const maskText = useCallback(
    (text: string) => (privacyBlurred ? maskAmountsInText(text) : text),
    [privacyBlurred]
  );

  // Build rich live financial snapshot
  const snapshot = useMemo<NotificationContextSnapshot>(() => {
    const now = new Date();
    const dayOfMonth = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const dueBills = reminders.filter((r) => {
      const s = getReminderStatus(r);
      return s.state === 'today' || s.state === 'overdue';
    });
    const firstDue = dueBills[0];

    let upcomingBillTitle: string | undefined;
    let upcomingBillDays: number | undefined;
    for (const r of reminders) {
      const status = getReminderStatus(r);
      if (status.state !== 'soon' && status.state !== 'upcoming') continue;
      const diff = status.daysDiff;
      if (diff >= 0 && diff <= 2 && (upcomingBillDays === undefined || diff < upcomingBillDays)) {
        upcomingBillTitle = r.title;
        upcomingBillDays = diff;
      }
    }

    const todayExpenses = expenses.filter((e) => e.date >= todayStart);
    const todaySpend = sumAmounts(todayExpenses.map((e) => e.amount));
    const categoryTotals: Record<string, number> = {};
    const categoryTodayMap: Record<string, number> = {};
    let educationCount = 0;

    for (const e of expenses) {
      categoryTotals[e.categoryName] = addAmounts(categoryTotals[e.categoryName] ?? 0, e.amount);
      if (e.date >= todayStart) {
        categoryTodayMap[e.categoryName] = addAmounts(categoryTodayMap[e.categoryName] ?? 0, e.amount);
      }
      if (e.categoryName.toLowerCase().includes('education')) {
        educationCount++;
      }
    }

    let topCategoryName: string | undefined;
    let topCategorySpend = 0;
    for (const [name, amt] of Object.entries(categoryTotals)) {
      if (amt > topCategorySpend) {
        topCategorySpend = amt;
        topCategoryName = name;
      }
    }
    const topCategorySharePct =
      totalSpent > 0 && topCategorySpend > 0 ? (topCategorySpend / totalSpent) * 100 : 0;

    // Nearest vault >= 25%
    let nearVault: { id: string; title: string; pct: number; left: number } | undefined;
    for (const v of vaults) {
      if (v.targetAmount <= 0) continue;
      const pct = (v.currentAmount / v.targetAmount) * 100;
      if (pct >= 25 && (!nearVault || pct > nearVault.pct)) {
        nearVault = {
          id: v.id,
          title: v.title,
          pct,
          left: Math.max(0, v.targetAmount - v.currentAmount),
        };
      }
    }

    // Nearest expiring warranty <= 30d
    let expiringWarrantyTitle: string | undefined;
    let expiringWarrantyDays: number | undefined;
    for (const w of receipts) {
      const status = getWarrantyStatus(w, now);
      if (status.state !== 'expiring' || status.daysLeft === null) continue;
      if (expiringWarrantyDays === undefined || status.daysLeft < expiringWarrantyDays) {
        expiringWarrantyTitle = w.title;
        expiringWarrantyDays = status.daysLeft;
      }
    }

    // Oldest unsettled split >= 7 days
    let unsettledSplitTitle: string | undefined;
    let unsettledSplitDays: number | undefined;
    let unsettledSplitAmount: number | undefined;
    for (const s of splits) {
      const pending = s.participants.filter((p) => !p.settled);
      if (pending.length === 0) continue;
      const daysOld = Math.floor((now.getTime() - s.createdAt) / 86_400_000);
      if (daysOld >= 7 && (unsettledSplitDays === undefined || daysOld > unsettledSplitDays)) {
        unsettledSplitTitle = s.title;
        unsettledSplitDays = daysOld;
        unsettledSplitAmount = sumAmounts(pending.map((p) => p.share));
      }
    }

    // Usual payday from incomes
    const paydayCounts: Record<number, number> = {};
    for (const inc of incomes) {
      if (inc.source === 'SALARY' || inc.source === 'POCKET_MONEY') {
        const d = new Date(inc.receivedAt).getDate();
        paydayCounts[d] = (paydayCounts[d] ?? 0) + 1;
      }
    }
    let usualPayday: number | null = null;
    let maxPayCount = 0;
    for (const [d, c] of Object.entries(paydayCounts)) {
      if (c > maxPayCount) {
        maxPayCount = c;
        usualPayday = Number(d);
      }
    }

    // Active trip >= 60%
    let activeTripTitle: string | undefined;
    let activeTripSpentPct: number | undefined;
    for (const trip of trips) {
      if (trip.budget <= 0) continue;
      const spent = sumAmounts(trip.items.map((it) => it.amount));
      const pct = (spent / trip.budget) * 100;
      const endLeft = computeDaysUntil(trip.endDate);
      if ((endLeft === undefined || endLeft >= 0) && pct >= 60) {
        activeTripTitle = trip.title;
        activeTripSpentPct = pct;
        break;
      }
    }

    return {
      totalSpent,
      currentBudget,
      effectiveBudget: effectiveBudget || currentBudget,
      remaining,
      totalIncome,
      savingsRate,
      dueBillsCount: countActionableReminders(reminders),
      firstDueBillId: firstDue?.id,
      firstDueBillTitle: firstDue?.title,
      upcomingBillTitle,
      upcomingBillDays,
      expenseCount: expenses.length,
      todayExpenseCount: todayExpenses.length,
      todaySpend,
      dailyAverage,
      hasPocketMoneyThisMonth: incomes.some((inc) => inc.source === 'POCKET_MONEY'),
      dayOfMonth,
      daysInMonth,
      topCategoryName,
      topCategorySpend,
      topCategorySharePct,
      educationCount,
      categoryTodayMap,
      nearVaultId: nearVault?.id,
      nearVaultTitle: nearVault?.title,
      nearVaultPct: nearVault?.pct,
      nearVaultLeft: nearVault?.left,
      expiringWarrantyTitle,
      expiringWarrantyDays,
      unsettledSplitTitle,
      unsettledSplitDays,
      unsettledSplitAmount,
      usualPayday,
      loggingStreakDays: computeLoggingStreak(expenses.map((e) => e.date)),
      activeTripTitle,
      activeTripSpentPct,
    };
  }, [
    reminders,
    expenses,
    incomes,
    vaults,
    receipts,
    splits,
    trips,
    totalSpent,
    currentBudget,
    effectiveBudget,
    remaining,
    dailyAverage,
    totalIncome,
    savingsRate,
  ]);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const updateLearning = useCallback(
    (updater: (prev: NotificationLearningState) => NotificationLearningState) => {
      setLearning((prev) => {
        const next = updater(prev);
        learningRef.current = next;
        saveLearningState(next);
        return next;
      });
    },
    []
  );

  // Cross-tab leader election
  useEffect(() => {
    const handle = createTabLeaderElection((leader) => {
      leaderRef.current = leader;
      setIsLeaderTab(leader);
    });
    return () => handle.destroy();
  }, []);

  // Record habit heatmap hour & detect missed-nudge digest on app open
  const isReady = Boolean(authUser && profile?.profileCompleted);
  useEffect(() => {
    if (!isReady || digestCheckedRef.current) return;
    digestCheckedRef.current = true;

    const nowMs = Date.now();
    const hour = new Date(nowMs).getHours();
    const awayHours = (nowMs - (learningRef.current.lastOpenedAt || nowMs)) / 3_600_000;

    updateLearning((prev) => {
      const activeHours = [...prev.activeHours];
      activeHours[hour] = (activeHours[hour] ?? 0) + 1;
      return { ...prev, activeHours, lastOpenedAt: nowMs };
    });

    if (prefsRef.current.enabled && awayHours >= 12) {
      const digest = buildMissedDigestNotification(awayHours, snapshotRef.current, nowMs);
      if (digest) {
        setHistory((prev) => {
          const next = [digest, ...prev].slice(0, MAX_HISTORY_ITEMS);
          saveNotificationHistory(next);
          return next;
        });
        setFloating((prev) => [digest, ...prev.slice(0, MAX_FLOATING - 1)]);
      }
    }

    // Celebrate Monthly Wrapped (month-end) & Yearly Wrapped (surprise Dec 25-31 drop) once per period
    if (prefsRef.current.enabled) {
      const nowDate = new Date(nowMs);
      const curMonth = nowDate.getMonth() + 1;
      const curYear = nowDate.getFullYear();
      const userSeed = authUser?.uid || 'valuto_guest';
      const fired = learningRef.current.firedMilestones;

      const mStatus = getMonthlyWrappedUnlockStatus(curMonth, curYear, nowDate);
      const mKey = `wrapped_m_${curYear}_${curMonth}`;
      if (mStatus.unlocked && !fired.includes(mKey)) {
        const monthName = nowDate.toLocaleString('en-IN', { month: 'long' });
        const dropNotif: ValutoNotification = {
          id: `drop_${mKey}_${nowMs}`,
          mood: 'celebration',
          priority: 'streak',
          categoryKey: 'wrapped',
          title: `${monthName} Wrapped is live!`,
          body: 'Your end-of-month money story just unlocked. Tap to watch the reveal.',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Open Story',
          actionRoute: 'analytics',
        };
        updateLearning((prev) => ({
          ...prev,
          firedMilestones: [...prev.firedMilestones, mKey].slice(-50),
        }));
        setHistory((prev) => {
          const next = [dropNotif, ...prev].slice(0, MAX_HISTORY_ITEMS);
          saveNotificationHistory(next);
          return next;
        });
        setFloating((prev) => [dropNotif, ...prev.slice(0, MAX_FLOATING - 1)]);
      }

      const yStatus = getYearlyWrappedUnlockStatus(curYear, userSeed, nowDate);
      const yKey = `wrapped_y_${curYear}`;
      if (yStatus.unlocked && !fired.includes(yKey)) {
        const yearNotif: ValutoNotification = {
          id: `drop_${yKey}_${nowMs}`,
          mood: 'celebration',
          priority: 'critical',
          categoryKey: 'wrapped',
          title: `Surprise! ${curYear} Yearly Wrapped dropped`,
          body: 'Your full-year cinematic recap is ready. Come see your money persona!',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Watch Recap',
          actionRoute: 'analytics',
        };
        updateLearning((prev) => ({
          ...prev,
          firedMilestones: [...prev.firedMilestones, yKey].slice(-50),
        }));
        setHistory((prev) => {
          const next = [yearNotif, ...prev].slice(0, MAX_HISTORY_ITEMS);
          saveNotificationHistory(next);
          return next;
        });
        setFloating((prev) => [yearNotif, ...prev.slice(0, MAX_FLOATING - 1)]);
      }
    }
  }, [isReady, authUser?.uid, updateLearning]);

  const emitNotification = useCallback(
    (notif: ValutoNotification, opts?: { bypassSuppression?: boolean; suppressedBurst?: number }) => {
      const curPrefs = prefsRef.current;

      setHistory((prev) => {
        const next = [notif, ...prev].slice(0, MAX_HISTORY_ITEMS);
        saveNotificationHistory(next);
        return next;
      });

      updateLearning((prev) => {
        const curStat = prev.moodStats[notif.mood] ?? { shown: 0, tapped: 0, dismissed: 0 };
        const categoryLastShown = notif.categoryKey
          ? { ...prev.categoryLastShown, [notif.categoryKey]: notif.createdAt }
          : prev.categoryLastShown;
        return {
          ...prev,
          moodStats: {
            ...prev.moodStats,
            [notif.mood]: { ...curStat, shown: curStat.shown + 1 },
          },
          categoryLastShown,
          suppressedBurstCount: prev.suppressedBurstCount + (opts?.suppressedBurst ?? 0),
        };
      });

      if (suppressedRef.current && !opts?.bypassSuppression) {
        setHeldQueue((prev) => [notif, ...prev].slice(0, 5));
        return;
      }

      setFloating((prev) => [notif, ...prev.slice(0, MAX_FLOATING - 1)]);

      if (curPrefs.playSound) {
        playMoodChime(notif.mood, curPrefs.soundPack);
      }
      if (curPrefs.haptics) {
        triggerMoodHaptic(notif.mood, notif.priority === 'critical');
      }

      if (
        curPrefs.browserAlerts &&
        typeof window !== 'undefined' &&
        (nativeSupported || ('Notification' in window && Notification.permission === 'granted')) &&
        document.visibilityState === 'hidden'
      ) {
        const safeTitle = privacyBlurred ? maskAmountsInText(notif.title) : notif.title;
        const safeBody = privacyBlurred ? maskAmountsInText(notif.body) : notif.body;
        void dispatchOsNotification(`Valuto · ${safeTitle}`, safeBody, notif.mood);
      }
    },
    [nativeSupported, privacyBlurred, updateLearning]
  );

  // Release held queue gracefully once focus lock lifts (e.g., closing Add Expense or unlocking PIN)
  useEffect(() => {
    if (isSuppressed || heldQueue.length === 0) return;
    const [next, ...rest] = heldQueue;
    setHeldQueue(rest);
    setFloating((prev) => [next, ...prev.slice(0, MAX_FLOATING - 1)]);
  }, [isSuppressed, heldQueue]);

  // Session micro-triggers (milestones, first Education log, Pocket Money landing, Family Pulse)
  const milestoneScopeKey = `${authUser?.uid ?? ''}_${activeSpace}_${family?.id ?? ''}_${year}_${month}`;
  useEffect(() => {
    if (!isReady) {
      prevExpenseCountRef.current = null;
      prevFamilyCountRef.current = null;
      prevIncomeCountRef.current = null;
      milestoneScopeRef.current = '';
      return;
    }
    if (milestoneScopeRef.current !== milestoneScopeKey || prevExpenseCountRef.current === null) {
      milestoneScopeRef.current = milestoneScopeKey;
      prevExpenseCountRef.current = expenses.length;
      prevFamilyCountRef.current = familyExpenses.length;
      prevIncomeCountRef.current = incomes.length;
      return;
    }

    const fired = learningRef.current.firedMilestones;
    const addMilestone = (id: string, notif: ValutoNotification) => {
      if (fired.includes(id)) return;
      updateLearning((prev) => ({
        ...prev,
        firedMilestones: [...prev.firedMilestones, id].slice(-50),
      }));
      if (prefsRef.current.enabled) {
        emitNotification(notif, { bypassSuppression: true });
      }
    };

    if (expenses.length > prevExpenseCountRef.current) {
      const count = expenses.length;
      if ([10, 25, 50, 100].includes(count)) {
        addMilestone(`exp_${count}`, {
          id: `ms_exp_${Date.now()}`,
          mood: 'celebration',
          priority: 'streak',
          categoryKey: 'milestone',
          title: `${count} expenses logged!`,
          body: 'That’s serious consistency. Your analytics are glowing right now.',
          createdAt: Date.now(),
          read: false,
          actionLabel: 'See Stats',
          actionRoute: 'analytics',
        });
      }
      const newest = expenses[0];
      if (newest && newest.categoryName.toLowerCase().includes('education')) {
        addMilestone(`edu_first_${new Date().getMonth()}`, {
          id: `ms_edu_${Date.now()}`,
          mood: 'motivation',
          priority: 'streak',
          categoryKey: 'education',
          title: 'Brain investment logged!',
          body: 'Education compounds faster than any stock. Proud of you!',
          createdAt: Date.now(),
          read: false,
        });
      }
    }

    if (incomes.length > (prevIncomeCountRef.current ?? 0)) {
      const latestInc = incomes[0];
      if (latestInc && latestInc.source === 'POCKET_MONEY') {
        addMilestone(`pm_${latestInc.id}`, {
          id: `ms_pm_${Date.now()}`,
          mood: 'celebration',
          priority: 'streak',
          categoryKey: 'payday',
          title: `Pocket Money landed!`,
          body: `${formatRupees(latestInc.amount)} recorded as your personal salary. Tuck a piece away first!`,
          createdAt: Date.now(),
          read: false,
          actionLabel: 'Open Vaults',
          actionRoute: 'planner',
        });
      }
    }

    if (
      activeSpace === SpaceType.FAMILY &&
      familyExpenses.length > (prevFamilyCountRef.current ?? 0)
    ) {
      const latestFam = familyExpenses[0];
      if (latestFam && latestFam.userId !== authUser?.uid) {
        addMilestone(`fam_${latestFam.id}`, {
          id: `ms_fam_${Date.now()}`,
          mood: 'reminder',
          priority: 'contextual',
          categoryKey: 'family',
          title: `${latestFam.userName || 'Family'} added an expense`,
          body: `${latestFam.categoryName} · ${formatRupees(latestFam.amount)}`,
          createdAt: Date.now(),
          read: false,
          actionLabel: 'Family Space',
          actionRoute: 'family',
        });
      }
    }

    prevExpenseCountRef.current = expenses.length;
    prevFamilyCountRef.current = familyExpenses.length;
    prevIncomeCountRef.current = incomes.length;
  }, [
    isReady,
    milestoneScopeKey,
    expenses,
    familyExpenses,
    incomes,
    activeSpace,
    authUser?.uid,
    emitNotification,
    updateLearning,
  ]);

  const setFlowSuppressed = useCallback((key: string, active: boolean) => {
    setSuppressionKeys((prev) => {
      if (Boolean(prev[key]) === active) return prev;
      return { ...prev, [key]: active };
    });
  }, []);

  const unreadCount = useMemo(
    () => history.reduce((acc, item) => acc + (item.read ? 0 : 1), 0),
    [history]
  );

  const analytics = useMemo(
    () => computeMoodAnalytics(history, learning, recentIdsRef.current.length),
    [history, learning]
  );

  const updatePrefs = useCallback((patch: Partial<NotificationPrefs>) => {
    setPrefs((prev) => {
      const next: NotificationPrefs = {
        ...prev,
        ...patch,
        enabledMoods:
          patch.enabledMoods && patch.enabledMoods.length > 0
            ? patch.enabledMoods
            : prev.enabledMoods,
      };
      saveNotificationPrefs(next);
      return next;
    });
  }, []);

  const applyPreset = useCallback((preset: NotificationPreset) => {
    const meta = PRESET_META[preset];
    setPrefs((prev) => {
      const next: NotificationPrefs = {
        ...prev,
        ...meta.patch,
        preset,
        enabledMoods: meta.patch.enabledMoods ?? prev.enabledMoods,
      };
      saveNotificationPrefs(next);
      return next;
    });
    showToast(`Preset switched to ${meta.label}`, 'success');
  }, [showToast]);

  const toggleMood = useCallback((mood: NotificationMood) => {
    setPrefs((prev) => {
      const has = prev.enabledMoods.includes(mood);
      if (has && prev.enabledMoods.length === 1) return prev;
      const enabledMoods = has
        ? prev.enabledMoods.filter((m) => m !== mood)
        : ALL_MOODS.filter((m) => prev.enabledMoods.includes(m) || m === mood);
      const next = { ...prev, enabledMoods };
      saveNotificationPrefs(next);
      return next;
    });
  }, []);

  const muteMood = useCallback((mood: NotificationMood) => {
    setPrefs((prev) => {
      if (prev.enabledMoods.length <= 1) return prev;
      const enabledMoods = prev.enabledMoods.filter((m) => m !== mood);
      const next = { ...prev, enabledMoods };
      saveNotificationPrefs(next);
      return next;
    });
    showToast(`Muted ${mood} nudges`, 'info');
  }, [showToast]);

  const addRule = useCallback((rule: Omit<NotificationRule, 'id'>) => {
    setPrefs((prev) => {
      const next: NotificationPrefs = {
        ...prev,
        rules: [
          ...prev.rules,
          { ...rule, id: `r_${Date.now()}_${Math.floor(Math.random() * 999)}` },
        ].slice(0, 12),
      };
      saveNotificationPrefs(next);
      return next;
    });
  }, []);

  const toggleRule = useCallback((id: string) => {
    setPrefs((prev) => {
      const next = {
        ...prev,
        rules: prev.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
      };
      saveNotificationPrefs(next);
      return next;
    });
  }, []);

  const deleteRule = useCallback((id: string) => {
    setPrefs((prev) => {
      const next = {
        ...prev,
        rules: prev.rules.filter((r) => r.id !== id),
      };
      saveNotificationPrefs(next);
      return next;
    });
  }, []);

  const triggerRandomNow = useCallback(
    (forcedMood?: NotificationMood) => {
      const curPrefs = prefsRef.current;
      const { notification, nextRecentIds, suppressedCount } = pickNextNotification({
        enabledMoods: forcedMood ? [forcedMood] : curPrefs.enabledMoods,
        recentIds: recentIdsRef.current,
        snapshot: snapshotRef.current,
        personality: curPrefs.personality,
        learning: learningRef.current,
        cooldownHours: forcedMood ? 0 : curPrefs.cooldownHours,
        rules: curPrefs.rules,
      });
      recentIdsRef.current = nextRecentIds;
      saveRecentTemplateIds(nextRecentIds);
      emitNotification(notification, { bypassSuppression: true, suppressedBurst: suppressedCount });
    },
    [emitNotification]
  );

  const simulateScenario = useCallback(
    (scenario: SimulatorScenario) => {
      const nowMs = Date.now();
      const map: Record<SimulatorScenario, ValutoNotification> = {
        burn_rate: {
          id: `sim_burn_${nowMs}`,
          mood: 'reminder',
          priority: 'contextual',
          title: 'Burn rate running ahead',
          body: 'Day 10 of 30, and 48% of budget is used. Slowing ₹120/day keeps you green.',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Check Pace',
          actionRoute: 'analytics',
        },
        bill_due: {
          id: `sim_bill_${nowMs}`,
          mood: 'reminder',
          priority: 'critical',
          title: 'Bill due: Wi-Fi Fiber',
          body: '₹799 is waiting in Plans. Mark it paid to keep your streak spotless.',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Open Plans',
          actionRoute: 'planner',
        },
        zero_spend: {
          id: `sim_zero_${nowMs}`,
          mood: 'celebration',
          priority: 'streak',
          title: 'No-Spend Day unlocked!',
          body: 'Zero expenses logged today. Your wallet is doing a happy dance.',
          createdAt: nowMs,
          read: false,
          actionLabel: 'View Progress',
          actionRoute: 'analytics',
        },
        vault_75: {
          id: `sim_vault_${nowMs}`,
          mood: 'celebration',
          priority: 'streak',
          title: 'Emergency Vault is 75% funded!',
          body: 'Just ₹2,500 more to reach your target. Almost there!',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Open Vaults',
          actionRoute: 'planner',
        },
        payday: {
          id: `sim_pay_${nowMs}`,
          mood: 'celebration',
          priority: 'streak',
          title: 'Payday / Pocket Money tomorrow!',
          body: 'Decide right now how much goes straight to savings before spending starts.',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Plan Vaults',
          actionRoute: 'planner',
        },
        missed_digest:
          buildMissedDigestNotification(38, snapshotRef.current, nowMs) ?? {
            id: `sim_dig_${nowMs}`,
            mood: 'reminder',
            title: 'While you were away (1 day)',
            body: '1 due bill · ₹4,200 budget left · Emergency Vault at 75%',
            createdAt: nowMs,
            read: false,
            actionLabel: 'View Home',
            actionRoute: 'home',
          },
        late_night: {
          id: `sim_night_${nowMs}`,
          mood: 'playful',
          priority: 'mood',
          title: 'Late-night cart check',
          body: 'Is it a real need, or a sleepy 1 AM want? Wishlist it till morning!',
          createdAt: nowMs,
          read: false,
        },
        warranty: {
          id: `sim_war_${nowMs}`,
          mood: 'reminder',
          priority: 'contextual',
          title: 'Warranty ending: Wireless Earbuds',
          body: 'Expires in 7 days. Check for any issues while still covered.',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Open Vault',
          actionRoute: 'planner',
        },
        split_nudge: {
          id: `sim_spl_${nowMs}`,
          mood: 'reminder',
          priority: 'contextual',
          title: 'Unsettled split: Weekend Dinner',
          body: '₹840 pending for 9 days. Send a polite nudge?',
          createdAt: nowMs,
          read: false,
          actionLabel: 'Family Space',
          actionRoute: 'family',
          quickActions: [
            {
              kind: 'whatsapp_split',
              label: 'Remind on WhatsApp',
              phoneText: 'Hey! Friendly reminder about our Weekend Dinner split (₹840) on Valuto.',
            },
          ],
        },
        education_win: {
          id: `sim_edu_${nowMs}`,
          mood: 'motivation',
          priority: 'mood',
          title: 'Investing in yourself pays forever',
          body: 'Education expenses compound faster than any stock. Keep learning!',
          createdAt: nowMs,
          read: false,
          actionLabel: 'See Stats',
          actionRoute: 'analytics',
        },
      };

      emitNotification(map[scenario], { bypassSuppression: true });
    },
    [emitNotification]
  );

  // Intelligent randomized background scheduler (respects leader election, quiet hours, backoff)
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (!isReady || !prefs.enabled) {
      setNextScheduledAt(null);
      return;
    }

    let cancelled = false;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      setNextScheduledAt(Date.now() + delayMs);
      timerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        const cur = prefsRef.current;
        const hour = new Date().getHours();
        if (
          cur.enabled &&
          leaderRef.current &&
          !isQuietHour(hour, cur.quietStartHour, cur.quietEndHour) &&
          document.visibilityState === 'visible'
        ) {
          triggerRandomNow();
        }
        scheduleNext(
          getNextRandomDelayMs(cur.pace, Math.random, learningRef.current.consecutiveIgnores)
        );
      }, delayMs);
    };

    const initialDelay =
      history.length === 0
        ? WELCOME_NUDGE_DELAY_MS
        : getNextRandomDelayMs(prefs.pace, Math.random, learningRef.current.consecutiveIgnores);
    scheduleNext(initialDelay);

    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, prefs.enabled, prefs.pace, prefs.quietStartHour, prefs.quietEndHour, triggerRandomNow]);

  // Snooze Queue poller
  useEffect(() => {
    if (!isReady) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      setHistory((prev) => {
        const due = prev.filter((item) => item.snoozedUntil && item.snoozedUntil <= now);
        if (due.length === 0) return prev;
        due.forEach((item) => {
          setFloating((fPrev) => [
            { ...item, snoozedUntil: undefined },
            ...fPrev.slice(0, MAX_FLOATING - 1),
          ]);
        });
        const next = prev.map((item) =>
          item.snoozedUntil && item.snoozedUntil <= now
            ? { ...item, snoozedUntil: undefined }
            : item
        );
        saveNotificationHistory(next);
        return next;
      });
    }, SNOOZE_POLL_MS);
    return () => window.clearInterval(interval);
  }, [isReady]);

  // Sync native Android local alarms when running inside Capacitor with LocalNotifications plugin
  useEffect(() => {
    if (!isReady || !nativeSupported) return;
    const now = new Date();
    const morning = new Date(now);
    morning.setDate(morning.getDate() + (morning.getHours() >= 9 ? 1 : 0));
    morning.setHours(9, 0, 0, 0);

    const evening = new Date(now);
    evening.setDate(evening.getDate() + (evening.getHours() >= 20 ? 1 : 0));
    evening.setHours(20, 0, 0, 0);

    const candidates = buildContextualCandidates(snapshot, 9).slice(0, 2);
    void syncNativeScheduledAlarms(prefs.enabled, [
      {
        id: 9101,
        title: 'Valuto Morning Brief',
        body:
          snapshot.effectiveBudget > 0
            ? `Check today’s safe-to-spend balance (${formatRupees(Math.max(0, Math.round(snapshot.remaining)))} left).`
            : 'Take 10 seconds to set today’s money intention.',
        at: morning,
        mood: 'motivation',
      },
      {
        id: 9102,
        title: 'Valuto Evening Check-In',
        body: 'Log any cash or UPI spends before calling it a night.',
        at: evening,
        mood: 'calm',
      },
      ...candidates.map((c, idx) => ({
        id: 9103 + idx,
        title: c.title,
        body: c.body,
        at: new Date(Date.now() + (idx + 2) * 3_600_000),
        mood: c.mood,
      })),
    ]);
  }, [isReady, nativeSupported, prefs.enabled, snapshot]);

  const dismissFloating = useCallback(
    (id: string, userDismissed = false) => {
      setFloating((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target && userDismissed) {
          updateLearning((l) => {
            const s = l.moodStats[target.mood] ?? { shown: 0, tapped: 0, dismissed: 0 };
            return {
              ...l,
              consecutiveIgnores: l.consecutiveIgnores + 1,
              moodStats: {
                ...l.moodStats,
                [target.mood]: { ...s, dismissed: s.dismissed + 1 },
              },
            };
          });
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [updateLearning]
  );

  const markAsRead = useCallback(
    (id: string, engaged = false) => {
      const targetMood = engaged
        ? historyRef.current.find((item) => item.id === id)?.mood
        : undefined;
      setHistory((prev) => {
        const next = prev.map((item) => (item.id === id ? { ...item, read: true } : item));
        saveNotificationHistory(next);
        return next;
      });
      if (engaged) {
        updateLearning((l) => {
          if (!targetMood) return { ...l, consecutiveIgnores: 0 };
          const s = l.moodStats[targetMood] ?? { shown: 0, tapped: 0, dismissed: 0 };
          return {
            ...l,
            consecutiveIgnores: 0,
            moodStats: {
              ...l.moodStats,
              [targetMood]: { ...s, tapped: s.tapped + 1 },
            },
          };
        });
      }
    },
    [updateLearning]
  );

  const markAllRead = useCallback(() => {
    setHistory((prev) => {
      const next = prev.map((item) => (item.read ? item : { ...item, read: true }));
      saveNotificationHistory(next);
      return next;
    });
  }, []);

  const togglePin = useCallback((id: string) => {
    setHistory((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, pinned: !item.pinned } : item
      );
      saveNotificationHistory(next);
      return next;
    });
  }, []);

  const snoozeNotification = useCallback(
    (id: string, minutes: number) => {
      const wakeAt = Date.now() + minutes * 60_000;
      setFloating((prev) => prev.filter((item) => item.id !== id));
      setHistory((prev) => {
        const next = prev.map((item) =>
          item.id === id ? { ...item, snoozedUntil: wakeAt } : item
        );
        saveNotificationHistory(next);
        return next;
      });
      const label = minutes >= 60 ? `${Math.round(minutes / 60)}h` : `${minutes}m`;
      showToast(`Snoozed for ${label}`, 'info');
    },
    [showToast]
  );

  const runQuickAction = useCallback(
    async (item: ValutoNotification, action: NotificationQuickAction) => {
      markAsRead(item.id, true);
      setFloating((prev) => prev.filter((f) => f.id !== item.id));

      if (action.kind === 'mute_mood') {
        muteMood(item.mood);
        return;
      }

      if (action.kind === 'log_chai') {
        const foodCat =
          categories.find((c) => c.name.toLowerCase().includes('food')) ?? categories[0];
        if (!foodCat) {
          showToast('No category available yet.', 'warning');
          return;
        }
        await addExpense(foodCat, action.amount ?? 30, 'Chai (Quick Nudge)', Date.now(), 'UPI');
        showToast(`Logged ${formatRupees(action.amount ?? 30)} chai!`, 'success');
        return;
      }

      if (action.kind === 'mark_bill_paid' && action.targetId) {
        const rem = reminders.find((r) => r.id === action.targetId);
        if (rem) {
          await toggleReminderPaid(rem, true);
          showToast(`Marked "${rem.title}" paid!`, 'success');
        }
        return;
      }

      if (action.kind === 'deposit_vault' && action.targetId) {
        const vault = vaults.find((v) => v.id === action.targetId);
        if (vault) {
          await transactVault(vault, {
            type: 'DEPOSIT',
            amount: action.amount ?? 100,
            note: 'Quick nudge deposit',
          });
          showToast(`Added ${formatRupees(action.amount ?? 100)} to ${vault.title}!`, 'success');
        }
        return;
      }

      if (action.kind === 'whatsapp_split' && action.phoneText) {
        const url = `https://wa.me/?text=${encodeURIComponent(action.phoneText)}`;
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          void navigator.clipboard.writeText(action.phoneText).catch(() => undefined);
        }
        showToast('Reminder copied — ready to paste in WhatsApp!', 'info');
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.click();
      }
    },
    [addExpense, categories, markAsRead, muteMood, reminders, showToast, toggleReminderPaid, transactVault, vaults]
  );

  const shareQuoteCard = useCallback(
    async (item: ValutoNotification): Promise<boolean> => {
      const ok = await downloadWisdomQuoteCard(item);
      if (ok) {
        showToast('Saved shareable PNG quote card!', 'success');
      } else {
        showToast('Could not generate quote card.', 'warning');
      }
      return ok;
    },
    [showToast]
  );

  const clearHistory = useCallback(() => {
    setHistory((prev) => {
      // Preserve pinned wisdom quotes unless all cleared twice
      const pinnedOnly = prev.filter((item) => item.pinned);
      const next = pinnedOnly.length < prev.length ? pinnedOnly : [];
      saveNotificationHistory(next);
      return next;
    });
  }, []);

  const resetLearning = useCallback(() => {
    const fresh = createDefaultLearningState();
    setLearning(fresh);
    learningRef.current = fresh;
    saveLearningState(fresh);
    recentIdsRef.current = [];
    saveRecentTemplateIds([]);
    showToast('Adaptive learning & anti-repeat pool reset.', 'info');
  }, [showToast]);

  const requestBrowserPermission = useCallback(async (): Promise<
    NotificationPermission | 'unsupported'
  > => {
    if (nativeSupported) {
      const perm = await requestNativeNotificationPermission();
      updatePrefs({ browserAlerts: perm === 'granted' });
      return perm;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    const perm = await Notification.requestPermission();
    updatePrefs({ browserAlerts: perm === 'granted' });
    return perm;
  }, [nativeSupported, updatePrefs]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      prefs,
      learning,
      analytics,
      history,
      floating,
      queuedCount: heldQueue.length,
      unreadCount,
      nextScheduledAt,
      inboxOpen,
      isLeaderTab,
      nativeSupported,
      privacyBlurred,
      setInboxOpen,
      setFlowSuppressed,
      updatePrefs,
      applyPreset,
      toggleMood,
      muteMood,
      addRule,
      toggleRule,
      deleteRule,
      triggerRandomNow,
      simulateScenario,
      dismissFloating,
      markAsRead,
      markAllRead,
      togglePin,
      snoozeNotification,
      runQuickAction,
      shareQuoteCard,
      clearHistory,
      resetLearning,
      requestBrowserPermission,
      maskText,
    }),
    [
      prefs,
      learning,
      analytics,
      history,
      floating,
      heldQueue.length,
      unreadCount,
      nextScheduledAt,
      inboxOpen,
      isLeaderTab,
      nativeSupported,
      privacyBlurred,
      setFlowSuppressed,
      updatePrefs,
      applyPreset,
      toggleMood,
      muteMood,
      addRule,
      toggleRule,
      deleteRule,
      triggerRandomNow,
      simulateScenario,
      dismissFloating,
      markAsRead,
      markAllRead,
      togglePin,
      snoozeNotification,
      runQuickAction,
      shareQuoteCard,
      clearHistory,
      resetLearning,
      requestBrowserPermission,
      maskText,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
