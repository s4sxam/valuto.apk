import { AppRoute } from '../types/models';
import { formatRupees } from '../utils/formatters';
import { NotificationSoundPack } from '../utils/soundFx';

export type NotificationMood =
  | 'motivation'
  | 'calm'
  | 'playful'
  | 'reminder'
  | 'celebration';

export type NotificationPace = 'gentle' | 'balanced' | 'active';

export type NotificationPersonality = 'coach' | 'zen' | 'bestie' | 'cfo' | 'silent';

export type NotificationPreset = 'standard' | 'exam' | 'vacation' | 'sprint';

export type NotificationPriority = 'critical' | 'contextual' | 'streak' | 'mood';

export type QuickActionKind =
  | 'log_chai'
  | 'mark_bill_paid'
  | 'deposit_vault'
  | 'whatsapp_split'
  | 'mute_mood';

export interface NotificationQuickAction {
  kind: QuickActionKind;
  label: string;
  amount?: number;
  targetId?: string;
  phoneText?: string;
}

export interface NotificationRule {
  id: string;
  enabled: boolean;
  label: string;
  metric: 'daily_spend' | 'category_daily' | 'remaining_budget' | 'savings_rate';
  categoryName?: string;
  operator: '>' | '<';
  threshold: number;
  targetMood: NotificationMood;
  customMessage?: string;
}

export interface MoodEngagementStats {
  shown: number;
  tapped: number;
  dismissed: number;
}

export interface NotificationLearningState {
  moodStats: Record<NotificationMood, MoodEngagementStats>;
  activeHours: number[]; // length 24 histogram
  consecutiveIgnores: number;
  categoryLastShown: Record<string, number>;
  lastOpenedAt: number;
  suppressedBurstCount: number;
  firedMilestones: string[];
}

export interface NotificationPrefs {
  enabled: boolean;
  browserAlerts: boolean;
  playSound: boolean;
  soundPack: NotificationSoundPack;
  haptics: boolean;
  pace: NotificationPace;
  personality: NotificationPersonality;
  preset: NotificationPreset;
  quietStartHour: number; // 0..23
  quietEndHour: number; // 0..23
  enabledMoods: NotificationMood[];
  cooldownHours: number;
  privacyMask: boolean;
  rules: NotificationRule[];
}

export interface ValutoNotification {
  id: string;
  templateId?: string;
  categoryKey?: string;
  priority?: NotificationPriority;
  mood: NotificationMood;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  pinned?: boolean;
  snoozedUntil?: number;
  actionLabel?: string;
  actionRoute?: AppRoute;
  quickActions?: NotificationQuickAction[];
}

export interface NotificationContextSnapshot {
  totalSpent: number;
  currentBudget: number;
  effectiveBudget: number;
  remaining: number;
  totalIncome: number;
  savingsRate: number | null;
  dueBillsCount: number;
  firstDueBillId?: string;
  firstDueBillTitle?: string;
  upcomingBillTitle?: string;
  upcomingBillDays?: number;
  expenseCount: number;
  todayExpenseCount: number;
  todaySpend: number;
  dailyAverage: number;
  hasPocketMoneyThisMonth: boolean;
  dayOfMonth: number;
  daysInMonth: number;
  topCategoryName?: string;
  topCategorySpend?: number;
  topCategorySharePct?: number;
  educationCount: number;
  categoryTodayMap: Record<string, number>;
  nearVaultId?: string;
  nearVaultTitle?: string;
  nearVaultPct?: number;
  nearVaultLeft?: number;
  expiringWarrantyTitle?: string;
  expiringWarrantyDays?: number;
  unsettledSplitTitle?: string;
  unsettledSplitDays?: number;
  unsettledSplitAmount?: number;
  usualPayday?: number | null;
  loggingStreakDays: number;
  activeTripTitle?: string;
  activeTripSpentPct?: number;
}

export interface NotificationTemplate {
  id: string;
  mood: NotificationMood;
  categoryKey?: string;
  priority?: NotificationPriority;
  title: string;
  body: string;
  actionLabel?: string;
  actionRoute?: AppRoute;
  quickActions?: NotificationQuickAction[];
  /** Optional hour window (inclusive start, exclusive end) */
  hourWindow?: [number, number];
  /** Optional weekday filter (0 = Sun .. 6 = Sat) */
  weekdays?: number[];
}

export interface NotificationAnalyticsSummary {
  totalReceived: number;
  totalTapped: number;
  tapRatePct: number;
  mostTappedMood: NotificationMood | null;
  peakHour: number | null;
  savedWisdomCount: number;
  suppressedBurstCount: number;
  recentPoolSize: number;
  moodBreakdown: Array<{
    mood: NotificationMood;
    shown: number;
    tapped: number;
    dismissed: number;
    ratePct: number;
  }>;
}

export const MOOD_META: Record<
  NotificationMood,
  {
    label: string;
    shortLabel: string;
    accent: string;
    bgLight: string;
    sound: 'coin' | 'success' | 'tap';
  }
> = {
  motivation: {
    label: 'Motivation',
    shortLabel: 'Motivation',
    accent: '#FF6B00',
    bgLight: 'rgba(255, 107, 0, 0.14)',
    sound: 'success',
  },
  calm: {
    label: 'Calm & Mindful',
    shortLabel: 'Calm',
    accent: '#0FA39A',
    bgLight: 'rgba(15, 163, 154, 0.14)',
    sound: 'tap',
  },
  playful: {
    label: 'Playful Nudges',
    shortLabel: 'Playful',
    accent: '#8B2FC9',
    bgLight: 'rgba(139, 47, 201, 0.14)',
    sound: 'tap',
  },
  reminder: {
    label: 'Smart Reminders',
    shortLabel: 'Reminders',
    accent: '#3A86FF',
    bgLight: 'rgba(58, 134, 255, 0.14)',
    sound: 'tap',
  },
  celebration: {
    label: 'Wins & Milestones',
    shortLabel: 'Wins',
    accent: '#1B8A4E',
    bgLight: 'rgba(27, 138, 78, 0.14)',
    sound: 'coin',
  },
};

export const ALL_MOODS: NotificationMood[] = [
  'motivation',
  'calm',
  'playful',
  'reminder',
  'celebration',
];

export const PERSONALITY_META: Record<
  NotificationPersonality,
  { label: string; desc: string; badge: string }
> = {
  coach: { label: 'Coach', desc: 'Energetic & momentum-focused', badge: 'Hype' },
  zen: { label: 'Zen Monk', desc: 'Minimal, peaceful & unhurried', badge: 'Calm' },
  bestie: { label: 'Bestie', desc: 'Playful wit & light roasts', badge: 'Fun' },
  cfo: { label: 'CFO', desc: 'Crisp, sharp & numbers-first', badge: 'Data' },
  silent: { label: 'Silent Pro', desc: 'Critical & contextual alerts only', badge: 'Quiet' },
};

export const ALL_PERSONALITIES: NotificationPersonality[] = [
  'coach',
  'zen',
  'bestie',
  'cfo',
  'silent',
];

export const PRESET_META: Record<
  NotificationPreset,
  {
    label: string;
    desc: string;
    patch: Partial<NotificationPrefs>;
  }
> = {
  standard: {
    label: 'Standard',
    desc: 'Balanced mix of moods & live alerts',
    patch: {
      enabled: true,
      pace: 'balanced',
      personality: 'coach',
      enabledMoods: [...ALL_MOODS],
      cooldownHours: 6,
    },
  },
  exam: {
    label: 'Exam Mode',
    desc: 'Calm focus + gentle study reminders',
    patch: {
      enabled: true,
      pace: 'gentle',
      personality: 'zen',
      enabledMoods: ['motivation', 'calm', 'celebration'],
      cooldownHours: 8,
    },
  },
  vacation: {
    label: 'Vacation',
    desc: 'Trip budget pace & mindful checks',
    patch: {
      enabled: true,
      pace: 'gentle',
      personality: 'bestie',
      enabledMoods: ['playful', 'calm', 'reminder'],
      cooldownHours: 10,
    },
  },
  sprint: {
    label: 'Saving Sprint',
    desc: 'Tighter budget guard & zero-spend hype',
    patch: {
      enabled: true,
      pace: 'active',
      personality: 'cfo',
      enabledMoods: ['motivation', 'reminder', 'celebration', 'playful'],
      cooldownHours: 4,
    },
  },
};

export const ALL_PRESETS: NotificationPreset[] = ['standard', 'exam', 'vacation', 'sprint'];

export const PACE_RANGES_MS: Record<
  NotificationPace,
  { minMs: number; maxMs: number; label: string; hint: string }
> = {
  gentle: {
    minMs: 20 * 60_000,
    maxMs: 45 * 60_000,
    label: 'Gentle',
    hint: 'Every 20–45 min',
  },
  balanced: {
    minMs: 10 * 60_000,
    maxMs: 22 * 60_000,
    label: 'Balanced',
    hint: 'Every 10–22 min',
  },
  active: {
    minMs: 4 * 60_000,
    maxMs: 9 * 60_000,
    label: 'Active',
    hint: 'Every 4–9 min',
  },
};

export const PRIORITY_WEIGHT: Record<NotificationPriority, number> = {
  critical: 100,
  contextual: 70,
  streak: 50,
  mood: 25,
};

export const DEFAULT_NOTIFICATION_RULES: NotificationRule[] = [
  {
    id: 'rule_food_500',
    enabled: false,
    label: 'Daily Food check',
    metric: 'category_daily',
    categoryName: 'Food',
    operator: '>',
    threshold: 500,
    targetMood: 'playful',
    customMessage: 'Food spending crossed ₹500 today — chef mode tomorrow?',
  },
  {
    id: 'rule_low_rem_2000',
    enabled: false,
    label: 'Low cushion alert',
    metric: 'remaining_budget',
    operator: '<',
    threshold: 2000,
    targetMood: 'calm',
    customMessage: 'Remaining budget dipped below ₹2,000. Slow, steady finish.',
  },
];

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  browserAlerts: false,
  playSound: true,
  soundPack: 'glass',
  haptics: true,
  pace: 'balanced',
  personality: 'coach',
  preset: 'standard',
  quietStartHour: 22,
  quietEndHour: 8,
  enabledMoods: [...ALL_MOODS],
  cooldownHours: 6,
  privacyMask: true,
  rules: DEFAULT_NOTIFICATION_RULES,
};

export function createDefaultLearningState(): NotificationLearningState {
  return {
    moodStats: {
      motivation: { shown: 0, tapped: 0, dismissed: 0 },
      calm: { shown: 0, tapped: 0, dismissed: 0 },
      playful: { shown: 0, tapped: 0, dismissed: 0 },
      reminder: { shown: 0, tapped: 0, dismissed: 0 },
      celebration: { shown: 0, tapped: 0, dismissed: 0 },
    },
    activeHours: Array(24).fill(0),
    consecutiveIgnores: 0,
    categoryLastShown: {},
    lastOpenedAt: Date.now(),
    suppressedBurstCount: 0,
    firedMilestones: [],
  };
}

export const PREFS_STORAGE_KEY = 'valuto_notif_prefs_v1';
export const HISTORY_STORAGE_KEY = 'valuto_notif_history_v1';
export const RECENT_IDS_STORAGE_KEY = 'valuto_notif_recent_v1';
export const LEARNING_STORAGE_KEY = 'valuto_notif_learning_v2';
export const MAX_HISTORY_ITEMS = 60;
const MAX_RECENT_IDS = 24;

export const NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  // Motivation
  {
    id: 'mot_1',
    mood: 'motivation',
    categoryKey: 'habit',
    title: 'Small habits build big freedom',
    body: 'Logging even a ₹30 chai takes 3 seconds and keeps your whole month crystal clear.',
    actionLabel: 'Log Expense',
    actionRoute: 'add_expense',
    quickActions: [{ kind: 'log_chai', label: 'Log ₹30 Chai', amount: 30 }],
  },
  {
    id: 'mot_2',
    mood: 'motivation',
    categoryKey: 'savings',
    title: 'Your future self is cheering',
    body: 'Every rupee you intentionally save today buys peace of mind tomorrow.',
    actionLabel: 'Open Plans',
    actionRoute: 'planner',
  },
  {
    id: 'mot_3',
    mood: 'motivation',
    categoryKey: 'morning',
    title: 'Morning money reset',
    body: 'One quick glance at your daily allowance sets a confident tone for the day.',
    hourWindow: [7, 12],
    actionLabel: 'View Home',
    actionRoute: 'home',
  },
  {
    id: 'mot_4',
    mood: 'motivation',
    categoryKey: 'habit',
    title: 'Progress beats perfection',
    body: 'Missed logging yesterday? No stress — start fresh with today’s entries.',
    actionLabel: 'Add Today',
    actionRoute: 'add_expense',
  },
  {
    id: 'mot_5',
    mood: 'motivation',
    categoryKey: 'awareness',
    title: 'Control your flow',
    body: 'Knowing where your money goes beats wondering where it went every month-end.',
    actionLabel: 'Check Stats',
    actionRoute: 'analytics',
  },
  {
    id: 'mot_6',
    mood: 'motivation',
    categoryKey: 'habit',
    title: 'Consistency wins',
    body: 'Tracking for 2 minutes a day builds stronger money instincts than spreadsheets ever will.',
  },
  {
    id: 'mot_7',
    mood: 'motivation',
    categoryKey: 'vault',
    title: 'Protect your savings first',
    body: 'Move a tiny amount to your savings vault before weekend spending kicks in.',
    actionLabel: 'Open Vaults',
    actionRoute: 'planner',
  },
  // Day-of-week rhythm
  {
    id: 'dow_mon',
    mood: 'motivation',
    categoryKey: 'rhythm',
    weekdays: [1],
    title: 'Fresh Monday money reset',
    body: 'New week, clean slate. Pick one small spend to cut and watch it stack up.',
    actionLabel: 'View Budget',
    actionRoute: 'home',
  },
  {
    id: 'dow_wed',
    mood: 'reminder',
    categoryKey: 'rhythm',
    weekdays: [3],
    title: 'Midweek check-in',
    body: 'Halfway through the week — a 20-second glance keeps Friday surprises away.',
    actionLabel: 'Open Stats',
    actionRoute: 'analytics',
  },
  {
    id: 'dow_fri',
    mood: 'playful',
    categoryKey: 'rhythm',
    weekdays: [5],
    hourWindow: [15, 22],
    title: 'Weekend spend guard active',
    body: 'Have a blast tonight — just decide your fun cap before opening delivery apps!',
    actionLabel: 'Check Safe Spend',
    actionRoute: 'home',
  },
  {
    id: 'dow_sun',
    mood: 'calm',
    categoryKey: 'rhythm',
    weekdays: [0],
    hourWindow: [17, 22],
    title: 'Sunday week-in-review',
    body: 'Take two calm minutes to close out the week and step into Monday lighter.',
    actionLabel: 'Open Analytics',
    actionRoute: 'analytics',
  },

  // Calm & Mindful
  {
    id: 'calm_1',
    mood: 'calm',
    categoryKey: 'mindful',
    title: 'Pause for 10 seconds',
    body: 'Before a spontaneous buy, ask: will I still love this next Sunday?',
  },
  {
    id: 'calm_2',
    mood: 'calm',
    categoryKey: 'evening',
    title: 'Quiet evening check-in',
    body: 'Take a breath, jot down today’s spending, and close the day feeling organized.',
    hourWindow: [18, 22],
    actionLabel: 'Quick Log',
    actionRoute: 'add_expense',
  },
  {
    id: 'calm_3',
    mood: 'calm',
    categoryKey: 'mindful',
    title: 'Money should feel peaceful',
    body: 'Clarity removes anxiety. Your budget is a compass, not a cage.',
  },
  {
    id: 'calm_4',
    mood: 'calm',
    categoryKey: 'mindful',
    title: 'Zero guilt spending',
    body: 'If it fits your plan, enjoy it fully. Smart budgets make room for joy too.',
  },
  {
    id: 'calm_5',
    mood: 'calm',
    categoryKey: 'mindful',
    title: 'Slow down the scroll',
    body: 'Wishlist it for 24 hours instead of tapping Buy Now. Most urges fade kindly.',
  },
  {
    id: 'calm_6',
    mood: 'calm',
    categoryKey: 'savings',
    title: 'One step at a time',
    body: 'Even a ₹100 buffer is stronger than zero. Steady wins the long game.',
  },

  // Playful Nudges
  {
    id: 'play_1',
    mood: 'playful',
    categoryKey: 'snack',
    title: 'Chai & snacks audit',
    body: 'Did a surprise samosa or cold coffee sneak into your wallet today?',
    actionLabel: 'Fess Up',
    actionRoute: 'add_expense',
    quickActions: [{ kind: 'log_chai', label: 'Log ₹50 Chai', amount: 50 }],
  },
  {
    id: 'play_2',
    mood: 'playful',
    categoryKey: 'income',
    title: 'Pocket money check',
    body: 'Treating your pocket money like a personal salary makes saving way more fun.',
    actionLabel: 'Log Income',
    actionRoute: 'home',
  },
  {
    id: 'play_3',
    mood: 'playful',
    categoryKey: 'habit',
    title: 'UPI ping detector',
    body: 'That quick “just ₹99” scan adds up fast — keep your ledger sharper than your cravings.',
    actionLabel: 'Add Expense',
    actionRoute: 'add_expense',
  },
  {
    id: 'play_4',
    mood: 'playful',
    categoryKey: 'habit',
    title: 'Your wallet says hi',
    body: 'It appreciates the attention. Quick check-in keeps surprise month-end tears away.',
  },
  {
    id: 'play_5',
    mood: 'playful',
    categoryKey: 'savings',
    title: 'Cook once, save twice',
    body: 'Skip one delivery order today and toss that ₹350 straight into a goal vault.',
    actionLabel: 'See Plans',
    actionRoute: 'planner',
  },
  {
    id: 'play_6',
    mood: 'playful',
    categoryKey: 'education',
    title: 'Education pays interest',
    body: 'Books, courses, and stationery count as investments — log them under Education!',
    actionLabel: 'Log Study Spend',
    actionRoute: 'add_expense',
  },

  // Smart Reminders
  {
    id: 'rem_1',
    mood: 'reminder',
    categoryKey: 'habit',
    title: 'Quick daily log check',
    body: 'Any cash or card spends still sitting in your pocket? Add them before they slip your mind.',
    actionLabel: 'Add Expense',
    actionRoute: 'add_expense',
  },
  {
    id: 'rem_2',
    mood: 'reminder',
    categoryKey: 'midday',
    title: 'Mid-day spending pulse',
    body: 'A quick peek at your remaining budget keeps the rest of the day smooth.',
    hourWindow: [12, 18],
    actionLabel: 'View Budget',
    actionRoute: 'home',
  },
  {
    id: 'rem_3',
    mood: 'reminder',
    categoryKey: 'bills',
    title: 'Keep recurring bills tidy',
    body: 'Review upcoming bills and subscriptions so nothing catches you off guard.',
    actionLabel: 'Open Bills',
    actionRoute: 'planner',
  },
  {
    id: 'rem_4',
    mood: 'reminder',
    categoryKey: 'awareness',
    title: 'Check your insights',
    body: 'See which category is leading your spend this month with one tap.',
    actionLabel: 'Open Stats',
    actionRoute: 'analytics',
  },
  {
    id: 'rem_5',
    mood: 'reminder',
    categoryKey: 'family',
    title: 'Don’t forget shared splits',
    body: 'Split a lunch or outing recently? Record it in Family or Split history.',
    actionLabel: 'Family Space',
    actionRoute: 'family',
  },

  // Celebration / Wins
  {
    id: 'cel_1',
    mood: 'celebration',
    categoryKey: 'discipline',
    title: 'You’re building real discipline',
    body: 'Most people never track a single week — you’re taking charge of your money story.',
  },
  {
    id: 'cel_2',
    mood: 'celebration',
    categoryKey: 'discipline',
    title: 'Smart money mindset',
    body: 'Opening Valuto just to stay aware already puts you ahead of the curve.',
  },
  {
    id: 'cel_3',
    mood: 'celebration',
    categoryKey: 'savings',
    title: 'Every win counts',
    body: 'Whether you saved ₹50 or ₹5,000 today, momentum loves consistency.',
    actionLabel: 'View Progress',
    actionRoute: 'analytics',
  },
  {
    id: 'cel_4',
    mood: 'celebration',
    categoryKey: 'discipline',
    title: 'Budget boss energy',
    body: 'Your money works harder when you give every rupee a clear job.',
  },
];

// Combinatorial Mad-Libs pools for 1,000+ fresh messages
const MADLIBS_OPENERS: Record<NotificationMood, string[]> = {
  motivation: ['Quick boost:', 'Momentum check:', 'Keep pushing:', 'Eyes on freedom:', 'Level up:'],
  calm: ['Take a breath:', 'Gentle pause:', 'Soft reminder:', 'Stay grounded:', 'Steady rhythm:'],
  playful: ['Plot twist:', 'Wallet whisper:', 'Tiny vibe check:', 'Friendly poke:', 'Real talk:'],
  reminder: ['Quick ping:', 'Heads up:', 'Ledger check:', 'Smart radar:', 'Daily sync:'],
  celebration: ['Big win energy:', 'Cheers to you:', 'Gold star:', 'Crushing it:', 'Keep shining:'],
};

const MADLIBS_MIDDLES: Record<NotificationMood, string[]> = {
  motivation: [
    'every tracked rupee sharpens your instincts',
    'small choices today shape your whole month',
    'consistency beats giant one-time fixes',
    'your savings cushion loves tiny daily deposits',
    'clarity is your superpower right now',
  ],
  calm: [
    'your budget is a guide, never a punishment',
    'one mindful pause can save a week of stress',
    'organized money equals a quieter mind',
    'slow deliberate choices feel so good tomorrow',
    'peace of mind compounds faster than interest',
  ],
  playful: [
    'that sneaky snack never hides from your ledger',
    'coffee runs are sweeter when they fit the plan',
    'your future self just sent a thank-you emoji',
    'skipping one impulse buy unlocks instant flex',
    'your UPI history appreciates this check-in',
  ],
  reminder: [
    'glance at your daily allowance before dinner',
    'keep receipts and bills tidy while they’re fresh',
    'spot top categories before month-end creeps in',
    'check if today’s spends are all logged',
    'tiny updates keep your analytics razor sharp',
  ],
  celebration: [
    'awareness puts you ahead of most spenders',
    'showing up consistently is the hardest part',
    'every green day builds serious confidence',
    'you’re turning tracking into second nature',
    'your discipline is genuinely paying off',
  ],
};

const MADLIBS_CLOSINGS: Record<NotificationMood, string[]> = {
  motivation: ['Make today count.', 'You’ve got this.', 'Stay unstoppable.', 'Keep stacking wins.'],
  calm: ['Breathe and proceed.', 'No rush at all.', 'Enjoy the clarity.', 'Steady as she goes.'],
  playful: ['High five!', 'Your wallet approves.', 'Zero regrets.', 'Chef’s kiss.'],
  reminder: ['30 seconds tops.', 'One tap away.', 'Future you agrees.', 'Stay sharp.'],
  celebration: ['Proud of this.', 'Keep rolling!', 'Well earned.', 'Celebrate smartly.'],
};

/** Applies the chosen Personality Voice Pack to title/body copy dynamically. */
export function applyPersonalityVoice(
  title: string,
  body: string,
  personality: NotificationPersonality,
  mood: NotificationMood
): { title: string; body: string } {
  switch (personality) {
    case 'zen':
      return {
        title: title.replace(/!+/g, '.').replace(/\.$/, ''),
        body: `${body.replace(/!+/g, '.')} Breathe easy.`,
      };
    case 'bestie':
      if (mood === 'playful' || mood === 'motivation') {
        return { title: `${title} bestie`, body: `${body} No cap.` };
      }
      return { title, body: `${body} Got your back!` };
    case 'cfo':
      return {
        title: `BRIEF: ${title.toUpperCase().slice(0, 42)}`,
        body: body.replace(/!+/g, '.').replace(/bestie|No cap\./gi, '').trim(),
      };
    case 'silent':
    case 'coach':
    default:
      return { title, body };
  }
}

/** Generates a fresh combinatorial Mad-Libs notification with live rupee context when present. */
export function generateMadLibTemplate(
  mood: NotificationMood,
  snapshot: NotificationContextSnapshot,
  rng: () => number = Math.random
): NotificationTemplate {
  const pick = <T,>(arr: T[]) => arr[Math.floor(rng() * arr.length)];
  const opener = pick(MADLIBS_OPENERS[mood]);
  const middle = pick(MADLIBS_MIDDLES[mood]);
  const closing = pick(MADLIBS_CLOSINGS[mood]);

  const budgetBit =
    snapshot.effectiveBudget > 0 && snapshot.remaining > 0
      ? ` You still have ${formatRupees(Math.round(snapshot.remaining))} left this month.`
      : '';

  const id = `ml_${mood}_${opener.slice(0, 4)}_${middle.slice(0, 4)}_${Math.floor(rng() * 1000)}`;
  return {
    id,
    mood,
    categoryKey: `madlib_${mood}`,
    priority: 'mood',
    title: `${opener} ${middle.charAt(0).toUpperCase()}${middle.slice(1)}`,
    body: `${closing}${budgetBit}`.trim(),
    actionLabel: mood === 'reminder' ? 'View Home' : mood === 'celebration' ? 'See Stats' : 'Log Expense',
    actionRoute: mood === 'reminder' ? 'home' : mood === 'celebration' ? 'analytics' : 'add_expense',
  };
}

/** Masks Indian rupee amounts in notification text when Privacy Mode is enabled. */
export function maskAmountsInText(text: string): string {
  return text.replace(/₹\s?[\d,]+(?:\.\d+)?/g, '₹••••');
}

export function isQuietHour(
  hour: number,
  quietStartHour: number,
  quietEndHour: number
): boolean {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const start = ((Math.floor(quietStartHour) % 24) + 24) % 24;
  const end = ((Math.floor(quietEndHour) % 24) + 24) % 24;
  if (start === end) return false;
  if (start < end) {
    return h >= start && h < end;
  }
  return h >= start || h < end;
}

/**
 * Picks a natural jittered random delay inside the selected pace range,
 * applying anti-fatigue exponential backoff when user ignores consecutive nudges.
 */
export function getNextRandomDelayMs(
  pace: NotificationPace,
  rng: () => number = Math.random,
  consecutiveIgnores = 0
): number {
  const { minMs, maxMs } = PACE_RANGES_MS[pace] ?? PACE_RANGES_MS.balanced;
  const safeRng = Math.min(0.999999, Math.max(0, rng()));
  const r2 = Math.min(0.999999, Math.max(0, rng()));
  const blended = (safeRng + r2) / 2;
  const base = Math.round(minMs + blended * (maxMs - minMs));

  // Exponential anti-fatigue backoff: 3 ignores => 2x, 6+ ignores => 4x (capped at 4x)
  const backoffMult = consecutiveIgnores >= 6 ? 4 : consecutiveIgnores >= 3 ? 2 : 1;
  return base * backoffMult;
}

export function isCategoryOnCooldown(
  categoryKey: string | undefined,
  categoryLastShown: Record<string, number>,
  cooldownHours: number,
  nowMs: number
): boolean {
  if (!categoryKey || cooldownHours <= 0) return false;
  const last = categoryLastShown[categoryKey];
  if (!last) return false;
  return nowMs - last < cooldownHours * 3_600_000;
}

/** Computes mood probability weights using engagement (multi-armed bandit with 15% exploration). */
export function selectMoodByBandit(
  enabledMoods: NotificationMood[],
  moodStats: Record<NotificationMood, MoodEngagementStats>,
  rng: () => number = Math.random
): NotificationMood {
  const pool = enabledMoods.length > 0 ? enabledMoods : ALL_MOODS;
  if (pool.length === 1) return pool[0];

  // 15% pure exploration so moods you haven't seen in a while still surface
  if (rng() < 0.15) {
    return pool[Math.floor(rng() * pool.length)];
  }

  const weights = pool.map((mood) => {
    const s = moodStats[mood] ?? { shown: 0, tapped: 0, dismissed: 0 };
    // Laplace-smoothed engagement rate (baseline 0.5 for unseen moods)
    const score = (s.tapped + 1.5) / (s.shown + 3);
    return Math.max(0.15, score);
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let ticket = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    ticket -= weights[i];
    if (ticket <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export function sanitizePrefs(raw: unknown): NotificationPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_NOTIFICATION_PREFS };
  const obj = raw as Record<string, unknown>;
  const pace: NotificationPace =
    obj.pace === 'gentle' || obj.pace === 'balanced' || obj.pace === 'active'
      ? obj.pace
      : DEFAULT_NOTIFICATION_PREFS.pace;

  const personality: NotificationPersonality =
    obj.personality === 'coach' ||
    obj.personality === 'zen' ||
    obj.personality === 'bestie' ||
    obj.personality === 'cfo' ||
    obj.personality === 'silent'
      ? obj.personality
      : DEFAULT_NOTIFICATION_PREFS.personality;

  const preset: NotificationPreset =
    obj.preset === 'standard' ||
    obj.preset === 'exam' ||
    obj.preset === 'vacation' ||
    obj.preset === 'sprint'
      ? obj.preset
      : DEFAULT_NOTIFICATION_PREFS.preset;

  const soundPack: NotificationSoundPack =
    obj.soundPack === 'glass' ||
    obj.soundPack === 'coin' ||
    obj.soundPack === 'marimba' ||
    obj.soundPack === 'whisper' ||
    obj.soundPack === 'mute'
      ? obj.soundPack
      : DEFAULT_NOTIFICATION_PREFS.soundPack;

  const rawMoods = Array.isArray(obj.enabledMoods) ? obj.enabledMoods : ALL_MOODS;
  const enabledMoods = ALL_MOODS.filter((m) => rawMoods.includes(m));

  const clampHour = (val: unknown, fallback: number): number => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.min(23, Math.max(0, Math.floor(val)));
  };

  const rawRules = Array.isArray(obj.rules) ? obj.rules : DEFAULT_NOTIFICATION_RULES;
  const rules: NotificationRule[] = rawRules
    .filter(
      (r): r is NotificationRule =>
        Boolean(r) &&
        typeof r === 'object' &&
        typeof (r as NotificationRule).id === 'string' &&
        typeof (r as NotificationRule).threshold === 'number' &&
        ALL_MOODS.includes((r as NotificationRule).targetMood)
    )
    .slice(0, 12);

  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_NOTIFICATION_PREFS.enabled,
    browserAlerts:
      typeof obj.browserAlerts === 'boolean'
        ? obj.browserAlerts
        : DEFAULT_NOTIFICATION_PREFS.browserAlerts,
    playSound:
      typeof obj.playSound === 'boolean' ? obj.playSound : DEFAULT_NOTIFICATION_PREFS.playSound,
    soundPack,
    haptics: typeof obj.haptics === 'boolean' ? obj.haptics : DEFAULT_NOTIFICATION_PREFS.haptics,
    pace,
    personality,
    preset,
    quietStartHour: clampHour(obj.quietStartHour, DEFAULT_NOTIFICATION_PREFS.quietStartHour),
    quietEndHour: clampHour(obj.quietEndHour, DEFAULT_NOTIFICATION_PREFS.quietEndHour),
    enabledMoods: enabledMoods.length > 0 ? enabledMoods : [...ALL_MOODS],
    cooldownHours:
      typeof obj.cooldownHours === 'number' && Number.isFinite(obj.cooldownHours)
        ? Math.min(24, Math.max(0, Math.floor(obj.cooldownHours)))
        : DEFAULT_NOTIFICATION_PREFS.cooldownHours,
    privacyMask:
      typeof obj.privacyMask === 'boolean'
        ? obj.privacyMask
        : DEFAULT_NOTIFICATION_PREFS.privacyMask,
    rules: rules.length > 0 ? rules : [...DEFAULT_NOTIFICATION_RULES],
  };
}

export function loadNotificationPrefs(): NotificationPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadNotificationHistory(): ValutoNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ValutoNotification =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.title === 'string' &&
          typeof item.body === 'string' &&
          ALL_MOODS.includes(item.mood) &&
          typeof item.createdAt === 'number'
      )
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveNotificationHistory(items: ValutoNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // ignore storage errors
  }
}

export function loadRecentTemplateIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_IDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(-MAX_RECENT_IDS)
      : [];
  } catch {
    return [];
  }
}

export function saveRecentTemplateIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      RECENT_IDS_STORAGE_KEY,
      JSON.stringify(ids.slice(-MAX_RECENT_IDS))
    );
  } catch {
    // ignore storage errors
  }
}

export function loadLearningState(): NotificationLearningState {
  if (typeof window === 'undefined') return createDefaultLearningState();
  try {
    const raw = window.localStorage.getItem(LEARNING_STORAGE_KEY);
    if (!raw) return createDefaultLearningState();
    const parsed = JSON.parse(raw) as Partial<NotificationLearningState>;
    const base = createDefaultLearningState();
    return {
      moodStats: parsed.moodStats ? { ...base.moodStats, ...parsed.moodStats } : base.moodStats,
      activeHours:
        Array.isArray(parsed.activeHours) && parsed.activeHours.length === 24
          ? parsed.activeHours
          : base.activeHours,
      consecutiveIgnores:
        typeof parsed.consecutiveIgnores === 'number' ? Math.max(0, parsed.consecutiveIgnores) : 0,
      categoryLastShown:
        parsed.categoryLastShown && typeof parsed.categoryLastShown === 'object'
          ? parsed.categoryLastShown
          : {},
      lastOpenedAt: typeof parsed.lastOpenedAt === 'number' ? parsed.lastOpenedAt : Date.now(),
      suppressedBurstCount:
        typeof parsed.suppressedBurstCount === 'number' ? parsed.suppressedBurstCount : 0,
      firedMilestones: Array.isArray(parsed.firedMilestones)
        ? parsed.firedMilestones.filter((x): x is string => typeof x === 'string').slice(-50)
        : [],
    };
  } catch {
    return createDefaultLearningState();
  }
}

export function saveLearningState(state: NotificationLearningState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

/** Evaluates user-created IFTTT-style custom spending/balance rules. */
export function evaluateCustomRules(
  rules: NotificationRule[],
  snapshot: NotificationContextSnapshot
): NotificationTemplate[] {
  const out: NotificationTemplate[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    let current = 0;
    if (rule.metric === 'daily_spend') {
      current = snapshot.todaySpend;
    } else if (rule.metric === 'remaining_budget') {
      current = snapshot.remaining;
    } else if (rule.metric === 'savings_rate') {
      if (snapshot.savingsRate === null) continue;
      current = snapshot.savingsRate;
    } else if (rule.metric === 'category_daily') {
      const cat = (rule.categoryName ?? '').toLowerCase();
      const matched = Object.entries(snapshot.categoryTodayMap).find(([k]) =>
        k.toLowerCase().includes(cat)
      );
      current = matched ? matched[1] : 0;
    }

    const hit = rule.operator === '>' ? current > rule.threshold : current < rule.threshold;
    if (!hit) continue;

    out.push({
      id: `rule_${rule.id}`,
      mood: rule.targetMood,
      categoryKey: `rule_${rule.id}`,
      priority: 'contextual',
      title: rule.label || 'Custom Rule Triggered',
      body:
        rule.customMessage?.trim() ||
        `${rule.metric.replace('_', ' ')} is ${formatRupees(Math.round(current))} (${rule.operator} ${formatRupees(rule.threshold)}).`,
      actionLabel: 'View Home',
      actionRoute: 'home',
    });
  }
  return out;
}

/**
 * Generates ALL hyper-contextual smart notifications from real user financial data,
 * scored with priorities for burst protection.
 */
export function buildContextualCandidates(
  snapshot: NotificationContextSnapshot,
  hour: number = new Date().getHours()
): NotificationTemplate[] {
  const candidates: NotificationTemplate[] = [];

  // 1. Overdue / Due Bills (CRITICAL)
  if (snapshot.dueBillsCount > 0) {
    candidates.push({
      id: `ctx_bills_${snapshot.dueBillsCount}`,
      categoryKey: 'bills',
      priority: 'critical',
      mood: 'reminder',
      title:
        snapshot.dueBillsCount === 1
          ? snapshot.firstDueBillTitle
            ? `Bill due: ${snapshot.firstDueBillTitle}`
            : '1 bill is waiting for you'
          : `${snapshot.dueBillsCount} bills need attention`,
      body: 'Open Plans to mark it paid and keep your streak clean.',
      actionLabel: 'Open Plans',
      actionRoute: 'planner',
      quickActions: snapshot.firstDueBillId
        ? [{ kind: 'mark_bill_paid', label: 'Mark Paid', targetId: snapshot.firstDueBillId }]
        : undefined,
    });
  }

  // 2. Upcoming Subscription / Bill 48h heads-up
  if (snapshot.upcomingBillTitle && snapshot.upcomingBillDays !== undefined && snapshot.upcomingBillDays <= 2) {
    candidates.push({
      id: `ctx_sub_${snapshot.upcomingBillTitle}`,
      categoryKey: 'subscription',
      priority: 'contextual',
      mood: 'reminder',
      title: `${snapshot.upcomingBillTitle} renews soon`,
      body:
        snapshot.upcomingBillDays === 0
          ? 'Scheduled for today — review before it charges.'
          : `Due in ${snapshot.upcomingBillDays} day${snapshot.upcomingBillDays === 1 ? '' : 's'}. Cancel now if unused.`,
      actionLabel: 'Review Bills',
      actionRoute: 'planner',
    });
  }

  // 3. Morning Safe-to-Spend Brief (7 AM – 11 AM)
  if (hour >= 7 && hour < 11 && snapshot.effectiveBudget > 0 && snapshot.daysInMonth > 0) {
    const daysLeft = Math.max(1, snapshot.daysInMonth - snapshot.dayOfMonth + 1);
    const safeDaily = Math.max(0, Math.round(snapshot.remaining / daysLeft));
    candidates.push({
      id: 'ctx_morning_safe',
      categoryKey: 'morning_brief',
      priority: 'contextual',
      mood: 'motivation',
      title: `Today’s safe spend: ${formatRupees(safeDaily)}`,
      body:
        snapshot.dueBillsCount === 0
          ? 'Zero bills due today. Enjoy a clear, confident day!'
          : `${snapshot.dueBillsCount} bill${snapshot.dueBillsCount === 1 ? '' : 's'} due — factor that in today.`,
      actionLabel: 'View Home',
      actionRoute: 'home',
    });
  }

  // 4. Burn Rate Race & Budget Warnings
  if (snapshot.effectiveBudget > 0 && snapshot.totalSpent > 0) {
    const ratio = snapshot.totalSpent / snapshot.effectiveBudget;
    const monthProgress = snapshot.daysInMonth > 0 ? snapshot.dayOfMonth / snapshot.daysInMonth : 0.5;
    if (ratio >= 1) {
      const over = Math.round(snapshot.totalSpent - snapshot.effectiveBudget);
      candidates.push({
        id: 'ctx_budget_over',
        categoryKey: 'budget_warn',
        priority: 'critical',
        mood: 'calm',
        title: `Over budget by ${formatRupees(over)}`,
        body: 'No panic — pause optional buys for a couple days to rebalance smoothly.',
        actionLabel: 'Check Budget',
        actionRoute: 'home',
      });
    } else if (ratio >= 0.8) {
      const left = Math.max(0, Math.round(snapshot.effectiveBudget - snapshot.totalSpent));
      candidates.push({
        id: 'ctx_budget_warn',
        categoryKey: 'budget_warn',
        priority: 'critical',
        mood: 'calm',
        title: `Heads up: ${Math.round(ratio * 100)}% of budget used`,
        body: `You have ${formatRupees(left)} left this month. Slow and steady finishes strong.`,
        actionLabel: 'View Budget',
        actionRoute: 'home',
      });
    } else if (ratio - monthProgress > 0.14 && snapshot.dayOfMonth >= 5) {
      candidates.push({
        id: 'ctx_burn_race',
        categoryKey: 'burn_rate',
        priority: 'contextual',
        mood: 'reminder',
        title: `Burn rate running ahead`,
        body: `Day ${snapshot.dayOfMonth} of ${snapshot.daysInMonth}, and ${Math.round(ratio * 100)}% of budget is used. Easing back slightly keeps you green.`,
        actionLabel: 'Check Pace',
        actionRoute: 'analytics',
      });
    } else if (ratio < 0.5 && snapshot.expenseCount >= 3) {
      candidates.push({
        id: 'ctx_budget_cruise',
        categoryKey: 'budget_win',
        priority: 'streak',
        mood: 'celebration',
        title: 'Cruising comfortably under budget',
        body: `Only ${Math.round(ratio * 100)}% spent so far — awesome pacing!`,
        actionLabel: 'See Stats',
        actionRoute: 'analytics',
      });
    }
  }

  // 5. End-of-Month Rescue / Surplus Alert (last 3 days)
  if (snapshot.daysInMonth - snapshot.dayOfMonth <= 2 && snapshot.effectiveBudget > 0) {
    if (snapshot.remaining > 0) {
      candidates.push({
        id: 'ctx_eom_surplus',
        categoryKey: 'eom',
        priority: 'contextual',
        mood: 'celebration',
        title: `${formatRupees(Math.round(snapshot.remaining))} month-end surplus!`,
        body: 'You’re about to finish in the green. Tuck some into a Savings Vault?',
        actionLabel: 'Open Vaults',
        actionRoute: 'planner',
        quickActions: snapshot.nearVaultId
          ? [{ kind: 'deposit_vault', label: 'Save ₹100', amount: 100, targetId: snapshot.nearVaultId }]
          : undefined,
      });
    } else {
      candidates.push({
        id: 'ctx_eom_rescue',
        categoryKey: 'eom',
        priority: 'contextual',
        mood: 'calm',
        title: 'Final stretch of the month',
        body: 'Keep the last few days lean so next month starts with clean momentum.',
        actionLabel: 'View Stats',
        actionRoute: 'analytics',
      });
    }
  }

  // 6. Zero-Spend Day Celebration (8 PM+)
  if (hour >= 20 && snapshot.todayExpenseCount === 0 && snapshot.expenseCount > 0) {
    candidates.push({
      id: 'ctx_zero_spend',
      categoryKey: 'zero_spend',
      priority: 'streak',
      mood: 'celebration',
      title: 'No-Spend Day unlocked!',
      body: 'Zero expenses logged today. Your wallet is doing a happy dance.',
      actionLabel: 'View Progress',
      actionRoute: 'analytics',
    });
  }

  // 7. Category Drift Alert
  if (snapshot.topCategoryName && (snapshot.topCategorySharePct ?? 0) >= 38 && snapshot.expenseCount >= 4) {
    candidates.push({
      id: `ctx_drift_${snapshot.topCategoryName}`,
      categoryKey: 'drift',
      priority: 'contextual',
      mood: 'playful',
      title: `${snapshot.topCategoryName} leads at ${Math.round(snapshot.topCategorySharePct!)}%`,
      body: `${formatRupees(Math.round(snapshot.topCategorySpend ?? 0))} went to ${snapshot.topCategoryName} this month — worth a quick peek!`,
      actionLabel: 'Inspect',
      actionRoute: 'analytics',
    });
  }

  // 8. Late-Night Impulse Shield (11 PM – 2 AM)
  if (hour >= 23 || hour < 2) {
    candidates.push({
      id: 'ctx_late_night',
      categoryKey: 'late_night',
      priority: 'mood',
      mood: 'playful',
      title: 'Late-night cart check',
      body: 'Is it a real need, or a sleepy 1 AM want? Wishlist it till morning!',
    });
  }

  // 9. Vault Goal Proximity Alert
  if (snapshot.nearVaultId && snapshot.nearVaultTitle && (snapshot.nearVaultPct ?? 0) >= 25) {
    const pct = Math.round(snapshot.nearVaultPct ?? 0);
    candidates.push({
      id: `ctx_vault_${snapshot.nearVaultId}_${Math.floor(pct / 25) * 25}`,
      categoryKey: 'vault',
      priority: 'streak',
      mood: 'celebration',
      title: `${snapshot.nearVaultTitle} is ${pct}% funded!`,
      body:
        snapshot.nearVaultLeft && snapshot.nearVaultLeft > 0
          ? `Just ${formatRupees(Math.round(snapshot.nearVaultLeft))} more to reach your goal.`
          : 'You hit the target — incredible discipline!',
      actionLabel: 'Open Vaults',
      actionRoute: 'planner',
      quickActions: [
        { kind: 'deposit_vault', label: 'Add ₹100', amount: 100, targetId: snapshot.nearVaultId },
      ],
    });
  }

  // 10. Education & Growth Praise
  if (snapshot.educationCount > 0) {
    candidates.push({
      id: 'ctx_edu_praise',
      categoryKey: 'education',
      priority: 'mood',
      mood: 'motivation',
      title: 'Investing in yourself pays forever',
      body: `${snapshot.educationCount} Education ${snapshot.educationCount === 1 ? 'entry' : 'entries'} this month. Knowledge compounds faster than any stock.`,
      actionLabel: 'See Stats',
      actionRoute: 'analytics',
    });
  }

  // 11. Warranty Expiry Countdown
  if (snapshot.expiringWarrantyTitle && snapshot.expiringWarrantyDays !== undefined && snapshot.expiringWarrantyDays <= 30) {
    candidates.push({
      id: `ctx_warranty_${snapshot.expiringWarrantyTitle}`,
      categoryKey: 'warranty',
      priority: 'contextual',
      mood: 'reminder',
      title: `Warranty ending: ${snapshot.expiringWarrantyTitle}`,
      body: `Expires in ${snapshot.expiringWarrantyDays} day${snapshot.expiringWarrantyDays === 1 ? '' : 's'}. Check for any issues while covered.`,
      actionLabel: 'Open Vault',
      actionRoute: 'planner',
    });
  }

  // 12. Split & Settle-Up Polite Nudge
  if (snapshot.unsettledSplitTitle && (snapshot.unsettledSplitDays ?? 0) >= 7) {
    const amt = Math.round(snapshot.unsettledSplitAmount ?? 0);
    candidates.push({
      id: `ctx_split_${snapshot.unsettledSplitTitle}`,
      categoryKey: 'splits',
      priority: 'contextual',
      mood: 'reminder',
      title: `Unsettled split: ${snapshot.unsettledSplitTitle}`,
      body: `${formatRupees(amt)} pending for ${snapshot.unsettledSplitDays} days. Send a polite nudge?`,
      actionLabel: 'Family Space',
      actionRoute: 'family',
      quickActions: [
        {
          kind: 'whatsapp_split',
          label: 'Remind on WhatsApp',
          phoneText: `Hey! Gentle reminder about our split "${snapshot.unsettledSplitTitle}" (${formatRupees(amt)}) on Valuto.`,
        },
      ],
    });
  }

  // 13. Payday / Pocket Money countdown & prompt
  if (snapshot.usualPayday && Math.abs(snapshot.usualPayday - snapshot.dayOfMonth) === 1 && snapshot.usualPayday > snapshot.dayOfMonth) {
    candidates.push({
      id: 'ctx_payday_eve',
      categoryKey: 'payday',
      priority: 'streak',
      mood: 'celebration',
      title: 'Payday / Pocket Money tomorrow!',
      body: 'Decide right now how much goes straight to savings before spending starts.',
      actionLabel: 'Plan Vaults',
      actionRoute: 'planner',
    });
  } else if (!snapshot.hasPocketMoneyThisMonth && snapshot.totalIncome === 0) {
    candidates.push({
      id: 'ctx_pocket_money',
      categoryKey: 'income',
      priority: 'contextual',
      mood: 'playful',
      title: 'Don’t forget your Pocket Money',
      body: 'Log your personal salary or allowance to unlock real savings rate & net cashflow.',
      actionLabel: 'Add Now',
      actionRoute: 'home',
    });
  }

  // 14. Savings Rate Win
  if (snapshot.savingsRate !== null && snapshot.savingsRate >= 20) {
    candidates.push({
      id: 'ctx_savings_win',
      categoryKey: 'savings',
      priority: 'streak',
      mood: 'celebration',
      title: `${snapshot.savingsRate}% saved this month!`,
      body: 'You’re keeping a strong cushion between income and spending. Keep rolling.',
      actionLabel: 'Open Vaults',
      actionRoute: 'planner',
    });
  }

  // 15. Active Trip Pace
  if (snapshot.activeTripTitle && (snapshot.activeTripSpentPct ?? 0) >= 60) {
    candidates.push({
      id: `ctx_trip_${snapshot.activeTripTitle}`,
      categoryKey: 'trip',
      priority: 'contextual',
      mood: 'reminder',
      title: `${snapshot.activeTripTitle}: ${Math.round(snapshot.activeTripSpentPct!)}% used`,
      body: 'Keep a quick eye on souvenirs & dining to stay within your trip cap.',
      actionLabel: 'Open Trips',
      actionRoute: 'planner',
    });
  }

  // 16. Logging Streak Celebration
  if (snapshot.loggingStreakDays >= 3) {
    candidates.push({
      id: `ctx_streak_${snapshot.loggingStreakDays}`,
      categoryKey: 'streak',
      priority: 'streak',
      mood: 'celebration',
      title: `${snapshot.loggingStreakDays}-day logging streak!`,
      body: 'Consistency like this makes money clarity effortless.',
    });
  }

  return candidates;
}

/**
 * Sorts burst candidates by priority score and returns top winner + suppressed count.
 */
export function prioritizeBurst(candidates: NotificationTemplate[]): {
  winner: NotificationTemplate | null;
  suppressed: NotificationTemplate[];
} {
  if (candidates.length === 0) return { winner: null, suppressed: [] };
  const sorted = [...candidates].sort(
    (a, b) =>
      (PRIORITY_WEIGHT[b.priority ?? 'mood'] ?? 25) -
      (PRIORITY_WEIGHT[a.priority ?? 'mood'] ?? 25)
  );
  return { winner: sorted[0], suppressed: sorted.slice(1) };
}

/** Builds a clean "While you were away" summary card if user was away >= 12 hours. */
export function buildMissedDigestNotification(
  awayHours: number,
  snapshot: NotificationContextSnapshot,
  nowMs: number = Date.now()
): ValutoNotification | null {
  if (awayHours < 12) return null;
  const days = Math.floor(awayHours / 24);
  const awayText = days >= 1 ? `${days} day${days === 1 ? '' : 's'}` : `${Math.floor(awayHours)}h`;
  const parts: string[] = [];
  if (snapshot.dueBillsCount > 0) parts.push(`${snapshot.dueBillsCount} due bill${snapshot.dueBillsCount === 1 ? '' : 's'}`);
  if (snapshot.effectiveBudget > 0) parts.push(`${formatRupees(Math.max(0, Math.round(snapshot.remaining)))} budget left`);
  if (snapshot.nearVaultTitle && snapshot.nearVaultPct) parts.push(`${snapshot.nearVaultTitle} at ${Math.round(snapshot.nearVaultPct)}%`);

  return {
    id: `digest_${nowMs}`,
    templateId: 'missed_digest',
    categoryKey: 'digest',
    priority: 'contextual',
    mood: 'reminder',
    title: `While you were away (${awayText})`,
    body: parts.length > 0 ? parts.join(' · ') : 'Everything looks calm and tidy. Ready for a fresh check-in!',
    createdAt: nowMs,
    read: false,
    actionLabel: 'View Home',
    actionRoute: 'home',
  };
}

/**
 * Selects the next smart notification honoring:
 * - Enabled moods & personality voice pack
 * - Time-of-day & day-of-week rhythm windows
 * - Multi-armed bandit mood engagement weighting
 * - Category cooldowns & anti-repeat history
 * - Custom IFTTT rules & hyper-contextual triggers
 * - Combinatorial Mad-Libs generation for endless freshness
 */
export function pickNextNotification(opts: {
  enabledMoods: NotificationMood[];
  recentIds: string[];
  snapshot: NotificationContextSnapshot;
  personality?: NotificationPersonality;
  learning?: NotificationLearningState;
  cooldownHours?: number;
  rules?: NotificationRule[];
  hour?: number;
  weekday?: number;
  nowMs?: number;
  rng?: () => number;
}): {
  notification: ValutoNotification;
  nextRecentIds: string[];
  suppressedCount: number;
} {
  const rng = opts.rng ?? Math.random;
  const nowMs = opts.nowMs ?? Date.now();
  const dateObj = new Date(nowMs);
  const hour = opts.hour ?? dateObj.getHours();
  const weekday = opts.weekday ?? dateObj.getDay();
  const personality = opts.personality ?? 'coach';
  const cooldownHours = opts.cooldownHours ?? 0;
  const categoryLastShown = opts.learning?.categoryLastShown ?? {};
  const activeMoods = opts.enabledMoods.length > 0 ? opts.enabledMoods : ALL_MOODS;

  const customRuleHits = evaluateCustomRules(opts.rules ?? [], opts.snapshot).filter((t) =>
    activeMoods.includes(t.mood)
  );
  const contextual = buildContextualCandidates(opts.snapshot, hour).filter((t) =>
    activeMoods.includes(t.mood)
  );

  // Silent Pro only emits critical/contextual alerts (never random fluff)
  const allowStatic = personality !== 'silent';

  const notOnCooldown = (t: NotificationTemplate) =>
    t.priority === 'critical' ||
    !isCategoryOnCooldown(t.categoryKey, categoryLastShown, cooldownHours, nowMs);

  const freshRules = customRuleHits.filter(
    (t) => !opts.recentIds.includes(t.id) && notOnCooldown(t)
  );
  const freshContextual = contextual.filter(
    (t) => !opts.recentIds.includes(t.id) && notOnCooldown(t)
  );

  const staticPool = allowStatic
    ? NOTIFICATION_TEMPLATES.filter((t) => {
        if (!activeMoods.includes(t.mood)) return false;
        if (t.weekdays && !t.weekdays.includes(weekday)) return false;
        if (t.hourWindow) {
          const [start, end] = t.hourWindow;
          if (hour < start || hour >= end) return false;
        }
        return true;
      })
    : [];

  let chosen: NotificationTemplate | undefined;
  let suppressedCount = 0;

  // Priority 1: Custom rule hit
  if (freshRules.length > 0) {
    const burst = prioritizeBurst(freshRules);
    chosen = burst.winner ?? undefined;
    suppressedCount = burst.suppressed.length;
  }

  // Priority 2: Critical / fresh contextual (~55% preference when available)
  if (!chosen && freshContextual.length > 0) {
    const hasCritical = freshContextual.some((c) => c.priority === 'critical');
    if (hasCritical || !allowStatic || rng() < 0.55) {
      const burst = prioritizeBurst(freshContextual);
      chosen = burst.winner ?? undefined;
      suppressedCount = burst.suppressed.length;
    }
  }

  // Priority 3: Bandit-selected mood across curated static pool OR Mad-Libs generator (~28%)
  if (!chosen && allowStatic) {
    const desiredMood = opts.learning
      ? selectMoodByBandit(activeMoods, opts.learning.moodStats, rng)
      : activeMoods[Math.floor(rng() * activeMoods.length)];

    if (rng() < 0.28) {
      chosen = generateMadLibTemplate(desiredMood, opts.snapshot, rng);
    } else {
      const moodFresh = staticPool.filter(
        (t) => t.mood === desiredMood && !opts.recentIds.includes(t.id) && notOnCooldown(t)
      );
      const anyFresh = staticPool.filter((t) => !opts.recentIds.includes(t.id));
      if (moodFresh.length > 0) {
        chosen = moodFresh[Math.floor(rng() * moodFresh.length)];
      } else if (anyFresh.length > 0) {
        chosen = anyFresh[Math.floor(rng() * anyFresh.length)];
      }
    }
  }

  // Priority 4: Fallbacks
  if (!chosen && contextual.length > 0) {
    chosen = contextual[Math.floor(rng() * contextual.length)];
  }
  if (!chosen) {
    const fallbackPool = staticPool.length > 0 ? staticPool : NOTIFICATION_TEMPLATES;
    chosen = fallbackPool[Math.floor(rng() * fallbackPool.length)];
  }

  const voiced = applyPersonalityVoice(chosen.title, chosen.body, personality, chosen.mood);
  const nextRecentIds = [...opts.recentIds.filter((id) => id !== chosen.id), chosen.id].slice(
    -MAX_RECENT_IDS
  );

  return {
    notification: {
      id: `ntf_${nowMs}_${Math.floor(rng() * 10_000)}`,
      templateId: chosen.id,
      categoryKey: chosen.categoryKey,
      priority: chosen.priority ?? 'mood',
      mood: chosen.mood,
      title: voiced.title,
      body: voiced.body,
      createdAt: nowMs,
      read: false,
      actionLabel: chosen.actionLabel,
      actionRoute: chosen.actionRoute,
      quickActions: chosen.quickActions,
    },
    nextRecentIds,
    suppressedCount,
  };
}

/** Builds Mood Wrapped analytics from live history & learning stats. */
export function computeMoodAnalytics(
  history: ValutoNotification[],
  learning: NotificationLearningState,
  recentIdsCount: number
): NotificationAnalyticsSummary {
  const moodBreakdown = ALL_MOODS.map((mood) => {
    const s = learning.moodStats[mood] ?? { shown: 0, tapped: 0, dismissed: 0 };
    return {
      mood,
      shown: s.shown,
      tapped: s.tapped,
      dismissed: s.dismissed,
      ratePct: s.shown > 0 ? Math.round((s.tapped / s.shown) * 100) : 0,
    };
  });

  const totalShown = moodBreakdown.reduce((acc, m) => acc + m.shown, 0);
  const totalTapped = moodBreakdown.reduce((acc, m) => acc + m.tapped, 0);
  const ranked = [...moodBreakdown].filter((m) => m.shown > 0).sort((a, b) => b.tapped - a.tapped || b.ratePct - a.ratePct);

  let peakHour: number | null = null;
  let maxAct = 0;
  learning.activeHours.forEach((count, hr) => {
    if (count > maxAct) {
      maxAct = count;
      peakHour = hr;
    }
  });

  return {
    totalReceived: Math.max(history.length, totalShown),
    totalTapped,
    tapRatePct: totalShown > 0 ? Math.round((totalTapped / totalShown) * 100) : 0,
    mostTappedMood: ranked[0]?.mood ?? null,
    peakHour,
    savedWisdomCount: history.filter((item) => item.pinned).length,
    suppressedBurstCount: learning.suppressedBurstCount,
    recentPoolSize: recentIdsCount,
    moodBreakdown,
  };
}

export function formatHourShort(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export function formatRelativeTime(epochMs: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - epochMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}
