import {
  doc,
  setDoc,
  type Unsubscribe,
} from '../supabase/documents';
import { handleDatabaseError, OperationType } from '../supabase/errors';
import { buildExpenseWritePayload, type NewExpenseInput } from './budgetRepository';
import {
  FuturePlan,
  PlanPriority,
  Reminder,
  ReminderFrequency,
  SavingsVault,
  SpaceType,
  VaultActivity,
} from '../types/models';
import { assertValidAmount } from '../domain/money';
import { MAX_VAULT_ACTIVITY } from '../domain/vaults';
import {
  clampInt,
  clampStr,
  isValidRecordId,
  sanitizeEpochMs,
} from '../utils/dataSanitizers';
import { generateId } from '../utils/formatters';
import {
  buildPersonalExpenseFromPayload,
  mutatePersonalCollection,
  subscribePersonalCollection,
} from './personalLocalStore';

function sanitizeFrequency(freq: ReminderFrequency): ReminderFrequency {
  return freq === 'WEEKLY' || freq === 'ONCE' ? freq : 'MONTHLY';
}

function sanitizePriority(prio: PlanPriority): PlanPriority {
  return prio === 'HIGH' || prio === 'LOW' ? prio : 'MEDIUM';
}

function sanitizeAccentHex(hex: string): string {
  return /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : '#1B8A4E';
}

function sanitizeOccurrenceKeys(raw: readonly string[] | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((k) => typeof k === 'string' && /^[a-zA-Z0-9_-]{1,20}$/.test(k))
    .slice(-60);
}

function sanitizeVaultActivityList(raw: unknown): VaultActivity[] {
  if (!Array.isArray(raw)) return [];
  const items: VaultActivity[] = [];
  for (const entry of raw.slice(0, MAX_VAULT_ACTIVITY)) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const id =
      typeof obj.id === 'string' && isValidRecordId(obj.id) ? obj.id : generateId();
    const type = obj.type === 'WITHDRAW' ? 'WITHDRAW' : 'DEPOSIT';
    const amount =
      typeof obj.amount === 'number' && Number.isFinite(obj.amount) && obj.amount > 0
        ? obj.amount
        : 0;
    if (amount <= 0) continue;
    items.push({
      id,
      type,
      amount,
      note: clampStr(typeof obj.note === 'string' ? obj.note : '', 60),
      createdAt: sanitizeEpochMs(
        typeof obj.createdAt === 'number' ? obj.createdAt : Date.now()
      ),
    });
  }
  return items;
}

export const plannerRepository = {
  // ─── REMINDERS (USER LOCAL STORAGE) ────────────────────────────────────────

  subscribeReminders(
    uid: string,
    onData: (reminders: Reminder[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'reminders',
      (items) => {
        onData([...items].sort((a, b) => a.dueDay - b.dueDay));
      },
      onError
    );
  },

  async addReminder(
    uid: string,
    input: {
      title: string;
      amount: number;
      dueDay: number;
      frequency: ReminderFrequency;
      categoryName: string;
      categoryEmoji: string;
      note: string;
    }
  ): Promise<void> {
    const id = generateId();
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: 10_000_000,
      label: 'Reminder amount',
    });
    const safeDay = clampInt(input.dueDay, 1, 31, 1);
    const record: Reminder = {
      id,
      title: clampStr(input.title, 40) || 'Bill Reminder',
      amount: safeAmount,
      dueDay: safeDay,
      frequency: sanitizeFrequency(input.frequency),
      categoryName: clampStr(input.categoryName, 30) || 'Bills',
      categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:bolt',
      note: clampStr(input.note, 100),
      lastPaidMonth: '',
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'reminders', (current) => [record, ...current]);
  },

  async setReminderPaidMonth(
    uid: string,
    reminderId: string,
    monthKey: string
  ): Promise<void> {
    if (!isValidRecordId(reminderId)) return;
    const validKey = /^(([1-9]|1[0-2])-[0-9]{4})?$/.test(monthKey) ? monthKey : '';
    mutatePersonalCollection(uid, 'reminders', (current) =>
      current.map((item) =>
        item.id === reminderId ? { ...item, lastPaidMonth: validKey } : item
      )
    );
  },

  async setReminderOccurrenceState(
    uid: string,
    reminderId: string,
    patch: {
      lastPaidMonth: string;
      paidOccurrenceKeys: string[];
      skippedOccurrenceKeys: string[];
      completed: boolean;
    }
  ): Promise<void> {
    if (!isValidRecordId(reminderId)) return;
    const validLegacyKey = /^(([1-9]|1[0-2])-[0-9]{4})?$/.test(patch.lastPaidMonth)
      ? patch.lastPaidMonth
      : '';
    const safePaid = sanitizeOccurrenceKeys(patch.paidOccurrenceKeys);
    const safeSkipped = sanitizeOccurrenceKeys(patch.skippedOccurrenceKeys);
    mutatePersonalCollection(uid, 'reminders', (current) =>
      current.map((item) =>
        item.id === reminderId
          ? {
              ...item,
              lastPaidMonth: validLegacyKey,
              paidOccurrenceKeys: safePaid,
              skippedOccurrenceKeys: safeSkipped,
              completed: Boolean(patch.completed),
            }
          : item
      )
    );
  },

  async markReminderPaidWithExpense(
    uid: string,
    reminderId: string,
    patch: {
      lastPaidMonth: string;
      paidOccurrenceKeys: string[];
      skippedOccurrenceKeys: string[];
      completed: boolean;
    },
    expenseInput: NewExpenseInput
  ): Promise<void> {
    if (!isValidRecordId(reminderId)) return;
    const validLegacyKey = /^(([1-9]|1[0-2])-[0-9]{4})?$/.test(patch.lastPaidMonth)
      ? patch.lastPaidMonth
      : '';
    const safePaid = sanitizeOccurrenceKeys(patch.paidOccurrenceKeys);
    const safeSkipped = sanitizeOccurrenceKeys(patch.skippedOccurrenceKeys);
    const { id: expenseId, payload: expensePayload } =
      buildExpenseWritePayload(expenseInput);

    if (expenseInput.spaceType === SpaceType.FAMILY) {
      try {
        await setDoc(doc('expenses', expenseId), expensePayload);
      } catch (error) {
        handleDatabaseError(error, OperationType.WRITE, `expenses/${expenseId}`);
      }
    } else {
      const localExpense = buildPersonalExpenseFromPayload(expenseId, expensePayload);
      mutatePersonalCollection(uid, 'expenses', (current) => [
        localExpense,
        ...current,
      ]);
    }

    mutatePersonalCollection(uid, 'reminders', (current) =>
      current.map((item) =>
        item.id === reminderId
          ? {
              ...item,
              lastPaidMonth: validLegacyKey,
              paidOccurrenceKeys: safePaid,
              skippedOccurrenceKeys: safeSkipped,
              completed: Boolean(patch.completed),
            }
          : item
      )
    );
  },

  async updateReminder(
    uid: string,
    reminderId: string,
    input: {
      title: string;
      amount: number;
      dueDay: number;
      frequency: ReminderFrequency;
      categoryName: string;
      categoryEmoji: string;
      note: string;
    }
  ): Promise<void> {
    if (!isValidRecordId(reminderId)) return;
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: 10_000_000,
      label: 'Reminder amount',
    });
    const safeDay = clampInt(input.dueDay, 1, 31, 1);
    mutatePersonalCollection(uid, 'reminders', (current) =>
      current.map((item) =>
        item.id === reminderId
          ? {
              ...item,
              title: clampStr(input.title, 40) || 'Bill Reminder',
              amount: safeAmount,
              dueDay: safeDay,
              frequency: sanitizeFrequency(input.frequency),
              categoryName: clampStr(input.categoryName, 30) || 'Bills',
              categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:bolt',
              note: clampStr(input.note, 100),
            }
          : item
      )
    );
  },

  async deleteReminder(uid: string, reminderId: string): Promise<void> {
    if (!isValidRecordId(reminderId)) return;
    mutatePersonalCollection(uid, 'reminders', (current) =>
      current.filter((item) => item.id !== reminderId)
    );
  },

  // ─── FUTURE BUY PLANS (USER LOCAL STORAGE) ─────────────────────────────────

  subscribePlans(
    uid: string,
    onData: (plans: FuturePlan[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'plans',
      (items) => {
        const list = [...items].sort((a, b) => {
          if (a.purchased !== b.purchased) return a.purchased ? 1 : -1;
          const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
          if (rank[a.priority] !== rank[b.priority]) {
            return rank[a.priority] - rank[b.priority];
          }
          return b.createdAt - a.createdAt;
        });
        onData(list);
      },
      onError
    );
  },

  async addPlan(
    uid: string,
    input: {
      title: string;
      targetAmount: number;
      savedAmount: number;
      monthlySave: number;
      priority: PlanPriority;
      targetDate: string;
      categoryName: string;
      categoryEmoji: string;
      note: string;
    }
  ): Promise<void> {
    const id = generateId();
    const safeTarget = assertValidAmount(input.targetAmount, {
      min: 1,
      max: 100_000_000,
      label: 'Target amount',
    });
    const safeSaved = assertValidAmount(input.savedAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Saved amount',
    });
    const safeMonthly = assertValidAmount(input.monthlySave, {
      min: 0,
      max: 10_000_000,
      label: 'Monthly save amount',
    });
    const safeDate = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.targetDate)
      ? input.targetDate
      : '';
    const record: FuturePlan = {
      id,
      title: clampStr(input.title, 40) || 'Future Purchase',
      targetAmount: safeTarget,
      savedAmount: safeSaved,
      monthlySave: safeMonthly,
      priority: sanitizePriority(input.priority),
      targetDate: safeDate,
      categoryName: clampStr(input.categoryName, 30) || 'Shopping',
      categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:shopping',
      note: clampStr(input.note, 100),
      purchased: false,
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'plans', (current) => [record, ...current]);
  },

  async updatePlanSaved(
    uid: string,
    planId: string,
    savedAmount: number
  ): Promise<void> {
    if (!isValidRecordId(planId)) return;
    const safeSaved = assertValidAmount(savedAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Saved amount',
    });
    mutatePersonalCollection(uid, 'plans', (current) =>
      current.map((item) =>
        item.id === planId ? { ...item, savedAmount: safeSaved } : item
      )
    );
  },

  async markPlanPurchased(
    uid: string,
    planId: string,
    purchased: boolean,
    savedAmount?: number
  ): Promise<void> {
    if (!isValidRecordId(planId)) return;
    const nextSaved =
      typeof savedAmount === 'number'
        ? assertValidAmount(savedAmount, {
            min: 0,
            max: 100_000_000,
            label: 'Saved amount',
          })
        : undefined;
    mutatePersonalCollection(uid, 'plans', (current) =>
      current.map((item) =>
        item.id === planId
          ? {
              ...item,
              purchased: Boolean(purchased),
              ...(nextSaved !== undefined ? { savedAmount: nextSaved } : {}),
            }
          : item
      )
    );
  },

  async purchasePlanWithExpense(
    uid: string,
    planId: string,
    savedAmount: number,
    expenseInput: NewExpenseInput
  ): Promise<void> {
    if (!isValidRecordId(planId)) return;
    const safeSaved = assertValidAmount(savedAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Saved amount',
    });
    const { id: expenseId, payload: expensePayload } =
      buildExpenseWritePayload(expenseInput);

    if (expenseInput.spaceType === SpaceType.FAMILY) {
      try {
        await setDoc(doc('expenses', expenseId), expensePayload);
      } catch (error) {
        handleDatabaseError(error, OperationType.WRITE, `expenses/${expenseId}`);
      }
    } else {
      const localExpense = buildPersonalExpenseFromPayload(expenseId, expensePayload);
      mutatePersonalCollection(uid, 'expenses', (current) => [
        localExpense,
        ...current,
      ]);
    }

    mutatePersonalCollection(uid, 'plans', (current) =>
      current.map((item) =>
        item.id === planId
          ? { ...item, purchased: true, savedAmount: safeSaved }
          : item
      )
    );
  },

  async updatePlan(
    uid: string,
    planId: string,
    input: {
      title: string;
      targetAmount: number;
      savedAmount: number;
      monthlySave: number;
      priority: PlanPriority;
      targetDate: string;
      categoryName: string;
      categoryEmoji: string;
      note: string;
    }
  ): Promise<void> {
    if (!isValidRecordId(planId)) return;
    const safeTarget = assertValidAmount(input.targetAmount, {
      min: 1,
      max: 100_000_000,
      label: 'Target amount',
    });
    const safeSaved = assertValidAmount(input.savedAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Saved amount',
    });
    const safeMonthly = assertValidAmount(input.monthlySave, {
      min: 0,
      max: 10_000_000,
      label: 'Monthly save amount',
    });
    const safeDate = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.targetDate)
      ? input.targetDate
      : '';
    mutatePersonalCollection(uid, 'plans', (current) =>
      current.map((item) =>
        item.id === planId
          ? {
              ...item,
              title: clampStr(input.title, 40) || 'Future Purchase',
              targetAmount: safeTarget,
              savedAmount: safeSaved,
              monthlySave: safeMonthly,
              priority: sanitizePriority(input.priority),
              targetDate: safeDate,
              categoryName: clampStr(input.categoryName, 30) || 'Shopping',
              categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:shopping',
              note: clampStr(input.note, 100),
            }
          : item
      )
    );
  },

  async deletePlan(uid: string, planId: string): Promise<void> {
    if (!isValidRecordId(planId)) return;
    mutatePersonalCollection(uid, 'plans', (current) =>
      current.filter((item) => item.id !== planId)
    );
  },

  // ─── SAVINGS VAULTS & GOAL BUCKETS (USER LOCAL STORAGE) ───────────────────

  subscribeVaults(
    uid: string,
    onData: (vaults: SavingsVault[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'vaults',
      (items) => {
        const list = [...items].sort((a, b) => {
          const aDone = a.targetAmount > 0 && a.currentAmount >= a.targetAmount;
          const bDone = b.targetAmount > 0 && b.currentAmount >= b.targetAmount;
          if (aDone !== bDone) return aDone ? 1 : -1;
          return b.createdAt - a.createdAt;
        });
        onData(list);
      },
      onError
    );
  },

  async addVault(
    uid: string,
    input: {
      title: string;
      targetAmount: number;
      currentAmount: number;
      monthlyTarget: number;
      categoryEmoji: string;
      accentColor: string;
      spaceType: SpaceType;
      targetDate: string;
      locked: boolean;
      note: string;
    }
  ): Promise<void> {
    const id = generateId();
    const safeTarget = assertValidAmount(input.targetAmount, {
      min: 1,
      max: 100_000_000,
      label: 'Vault target',
    });
    const safeCurrent = assertValidAmount(input.currentAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Initial balance',
    });
    const safeMonthly = assertValidAmount(input.monthlyTarget, {
      min: 0,
      max: 10_000_000,
      label: 'Monthly goal',
    });
    const safeDate = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.targetDate)
      ? input.targetDate
      : '';
    const initialActivity: VaultActivity[] =
      safeCurrent > 0
        ? [
            {
              id: generateId(),
              type: 'DEPOSIT',
              amount: safeCurrent,
              note: 'Opening balance',
              createdAt: sanitizeEpochMs(Date.now()),
            },
          ]
        : [];
    const record: SavingsVault = {
      id,
      title: clampStr(input.title, 40) || 'Savings Vault',
      targetAmount: safeTarget,
      currentAmount: safeCurrent,
      monthlyTarget: safeMonthly,
      categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:tag',
      accentColor: sanitizeAccentHex(input.accentColor),
      spaceType:
        input.spaceType === SpaceType.FAMILY ? SpaceType.FAMILY : SpaceType.PERSONAL,
      targetDate: safeDate,
      locked: Boolean(input.locked),
      note: clampStr(input.note, 100),
      recentActivity: initialActivity,
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'vaults', (current) => [record, ...current]);
  },

  async updateVault(
    uid: string,
    vaultId: string,
    input: {
      title: string;
      targetAmount: number;
      monthlyTarget: number;
      categoryEmoji: string;
      accentColor: string;
      spaceType: SpaceType;
      targetDate: string;
      locked: boolean;
      note: string;
    }
  ): Promise<void> {
    if (!isValidRecordId(vaultId)) return;
    const safeTarget = assertValidAmount(input.targetAmount, {
      min: 1,
      max: 100_000_000,
      label: 'Vault target',
    });
    const safeMonthly = assertValidAmount(input.monthlyTarget, {
      min: 0,
      max: 10_000_000,
      label: 'Monthly goal',
    });
    const safeDate = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.targetDate)
      ? input.targetDate
      : '';
    mutatePersonalCollection(uid, 'vaults', (current) =>
      current.map((item) =>
        item.id === vaultId
          ? {
              ...item,
              title: clampStr(input.title, 40) || 'Savings Vault',
              targetAmount: safeTarget,
              monthlyTarget: safeMonthly,
              categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:tag',
              accentColor: sanitizeAccentHex(input.accentColor),
              spaceType:
                input.spaceType === SpaceType.FAMILY
                  ? SpaceType.FAMILY
                  : SpaceType.PERSONAL,
              targetDate: safeDate,
              locked: Boolean(input.locked),
              note: clampStr(input.note, 100),
            }
          : item
      )
    );
  },

  async transactVault(
    uid: string,
    vaultId: string,
    nextAmount: number,
    nextActivity: readonly VaultActivity[]
  ): Promise<void> {
    if (!isValidRecordId(vaultId)) return;
    const safeAmount = assertValidAmount(nextAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Vault balance',
    });
    const safeActivity = sanitizeVaultActivityList(nextActivity);
    mutatePersonalCollection(uid, 'vaults', (current) =>
      current.map((item) =>
        item.id === vaultId
          ? {
              ...item,
              currentAmount: safeAmount,
              recentActivity: safeActivity,
            }
          : item
      )
    );
  },

  async transactVaultWithExpense(
    uid: string,
    vaultId: string,
    nextAmount: number,
    nextActivity: readonly VaultActivity[],
    expenseInput: NewExpenseInput
  ): Promise<void> {
    if (!isValidRecordId(vaultId)) return;
    const safeAmount = assertValidAmount(nextAmount, {
      min: 0,
      max: 100_000_000,
      label: 'Vault balance',
    });
    const safeActivity = sanitizeVaultActivityList(nextActivity);
    const { id: expenseId, payload: expensePayload } =
      buildExpenseWritePayload(expenseInput);

    if (expenseInput.spaceType === SpaceType.FAMILY) {
      try {
        await setDoc(doc('expenses', expenseId), expensePayload);
      } catch (error) {
        handleDatabaseError(error, OperationType.WRITE, `expenses/${expenseId}`);
      }
    } else {
      const localExpense = buildPersonalExpenseFromPayload(expenseId, expensePayload);
      mutatePersonalCollection(uid, 'expenses', (current) => [
        localExpense,
        ...current,
      ]);
    }

    mutatePersonalCollection(uid, 'vaults', (current) =>
      current.map((item) =>
        item.id === vaultId
          ? {
              ...item,
              currentAmount: safeAmount,
              recentActivity: safeActivity,
            }
          : item
      )
    );
  },

  async deleteVault(uid: string, vaultId: string): Promise<void> {
    if (!isValidRecordId(vaultId)) return;
    mutatePersonalCollection(uid, 'vaults', (current) =>
      current.filter((item) => item.id !== vaultId)
    );
  },
};
