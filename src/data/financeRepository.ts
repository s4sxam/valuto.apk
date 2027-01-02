import type { Unsubscribe } from '../supabase/documents';
import {
  CategoryBudget,
  Income,
  IncomeSource,
  NetWorthCategory,
  NetWorthItem,
  NetWorthKind,
  SplitParticipant,
  SplitRecord,
} from '../types/models';
import { assertValidAmount, validateAndReconcileSplit } from '../domain/money';
import {
  clampInt,
  clampStr,
  isValidRecordId,
  MAX_YEAR,
  MIN_YEAR,
  sanitizeEpochMs,
  sanitizeSplitParticipants,
} from '../utils/dataSanitizers';
import { generateId } from '../utils/formatters';
import {
  mutatePersonalCollection,
  readPersonalCollection,
  subscribePersonalCollection,
} from './personalLocalStore';

const VALID_SOURCES: IncomeSource[] = [
  'SALARY',
  'POCKET_MONEY',
  'FREELANCE',
  'BUSINESS',
  'REFUND',
  'GIFT',
  'OTHER',
];

const VALID_NET_WORTH_CATEGORIES: readonly NetWorthCategory[] = [
  'CASH_BANK',
  'INVESTMENTS',
  'SAVINGS_VAULTS',
  'PROPERTY',
  'GOLD_OTHER',
  'HOME_LOAN',
  'CAR_LOAN',
  'PERSONAL_LOAN',
  'CREDIT_CARD',
  'OTHER_DEBT',
];

function safeCategoryBudgetId(categoryName: string): string {
  const slug = categoryName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `cat_${slug || 'other'}`.slice(0, 120);
}

export const financeRepository = {
  // ─── INCOMES (USER LOCAL STORAGE) ──────────────────────────────────────────

  subscribeIncomes(
    uid: string,
    month: number,
    year: number,
    onData: (incomes: Income[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    return subscribePersonalCollection(
      uid,
      'incomes',
      (items) => {
        const list = items
          .filter((item) => item.month === safeMonth && item.year === safeYear)
          .sort((a, b) => b.receivedAt - a.receivedAt);
        onData(list);
      },
      onError
    );
  },

  async fetchIncomesForMonth(
    uid: string,
    month: number,
    year: number
  ): Promise<Income[]> {
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    return readPersonalCollection(uid, 'incomes')
      .filter((item) => item.month === safeMonth && item.year === safeYear)
      .sort((a, b) => b.receivedAt - a.receivedAt);
  },

  async fetchAllIncomes(uid: string): Promise<Income[]> {
    return readPersonalCollection(uid, 'incomes').sort(
      (a, b) => b.receivedAt - a.receivedAt
    );
  },

  async addIncome(
    uid: string,
    input: {
      title: string;
      amount: number;
      source: IncomeSource;
      month: number;
      year: number;
      receivedAt: number;
      note: string;
    }
  ): Promise<void> {
    const id = generateId();
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: 100_000_000,
      label: 'Income amount',
    });
    const safeSource = VALID_SOURCES.includes(input.source) ? input.source : 'OTHER';
    const record: Income = {
      id,
      title: clampStr(input.title, 40) || 'Income',
      amount: safeAmount,
      source: safeSource,
      month: clampInt(input.month, 1, 12, 1),
      year: clampInt(input.year, MIN_YEAR, MAX_YEAR, new Date().getFullYear()),
      receivedAt: sanitizeEpochMs(input.receivedAt),
      note: clampStr(input.note, 100),
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'incomes', (current) => [record, ...current]);
  },

  async updateIncome(
    uid: string,
    incomeId: string,
    input: {
      title: string;
      amount: number;
      source: IncomeSource;
      month: number;
      year: number;
      receivedAt: number;
      note: string;
    }
  ): Promise<void> {
    if (!isValidRecordId(incomeId)) return;
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: 100_000_000,
      label: 'Income amount',
    });
    const safeSource = VALID_SOURCES.includes(input.source) ? input.source : 'OTHER';
    mutatePersonalCollection(uid, 'incomes', (current) =>
      current.map((item) =>
        item.id === incomeId
          ? {
              ...item,
              title: clampStr(input.title, 40) || 'Income',
              amount: safeAmount,
              source: safeSource,
              month: clampInt(input.month, 1, 12, 1),
              year: clampInt(input.year, MIN_YEAR, MAX_YEAR, new Date().getFullYear()),
              receivedAt: sanitizeEpochMs(input.receivedAt),
              note: clampStr(input.note, 100),
            }
          : item
      )
    );
  },

  async deleteIncome(uid: string, incomeId: string): Promise<void> {
    if (!isValidRecordId(incomeId)) return;
    mutatePersonalCollection(uid, 'incomes', (current) =>
      current.filter((item) => item.id !== incomeId)
    );
  },

  // ─── CATEGORY BUDGETS (USER LOCAL STORAGE) ─────────────────────────────────

  subscribeCategoryBudgets(
    uid: string,
    onData: (budgets: CategoryBudget[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'categoryBudgets',
      (items) => {
        const list = [...items].sort((a, b) =>
          a.categoryName.localeCompare(b.categoryName)
        );
        onData(list);
      },
      onError
    );
  },

  async setCategoryBudget(
    uid: string,
    categoryName: string,
    limitAmount: number
  ): Promise<void> {
    const id = safeCategoryBudgetId(categoryName);
    const safeLimit = assertValidAmount(limitAmount, {
      min: 1,
      max: 10_000_000,
      label: 'Category budget limit',
    });
    const payload: CategoryBudget = {
      id,
      categoryName: clampStr(categoryName, 30) || 'Other',
      limit: safeLimit,
    };
    mutatePersonalCollection(uid, 'categoryBudgets', (current) => {
      const exists = current.some((b) => b.id === id);
      return exists
        ? current.map((b) => (b.id === id ? payload : b))
        : [...current, payload];
    });
  },

  async deleteCategoryBudget(uid: string, budgetId: string): Promise<void> {
    if (!isValidRecordId(budgetId)) return;
    mutatePersonalCollection(uid, 'categoryBudgets', (current) =>
      current.filter((b) => b.id !== budgetId)
    );
  },

  // ─── SPLIT BILL HISTORY (USER LOCAL STORAGE) ───────────────────────────────

  subscribeSplits(
    uid: string,
    onData: (splits: SplitRecord[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'splits',
      (items) => {
        onData([...items].sort((a, b) => b.createdAt - a.createdAt));
      },
      onError
    );
  },

  async addSplit(
    uid: string,
    input: {
      title: string;
      totalAmount: number;
      paidBy: string;
      participants: SplitParticipant[];
    }
  ): Promise<void> {
    const safeTotal = assertValidAmount(input.totalAmount, {
      min: 0.01,
      max: 10_000_000,
      label: 'Split total',
    });
    const safeParticipants = validateAndReconcileSplit(
      safeTotal,
      input.participants,
      'INR'
    );
    const record: SplitRecord = {
      id: generateId(),
      title: clampStr(input.title, 40) || 'Split Bill',
      totalAmount: safeTotal,
      paidBy: clampStr(input.paidBy, 30) || 'You',
      participants: safeParticipants,
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'splits', (current) => [record, ...current]);
  },

  async updateSplitParticipants(
    uid: string,
    splitId: string,
    participants: SplitParticipant[]
  ): Promise<void> {
    if (!isValidRecordId(splitId)) return;
    const safeParticipants = sanitizeSplitParticipants(participants);
    if (safeParticipants.length === 0) {
      throw new Error('Split must keep at least one participant.');
    }
    mutatePersonalCollection(uid, 'splits', (current) =>
      current.map((s) =>
        s.id === splitId ? { ...s, participants: safeParticipants } : s
      )
    );
  },

  async deleteSplit(uid: string, splitId: string): Promise<void> {
    if (!isValidRecordId(splitId)) return;
    mutatePersonalCollection(uid, 'splits', (current) =>
      current.filter((s) => s.id !== splitId)
    );
  },

  // ─── NET WORTH & ASSET TRACKER (USER LOCAL STORAGE) ────────────────────────

  subscribeNetWorthItems(
    uid: string,
    onData: (items: NetWorthItem[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'netWorthItems',
      (items) => {
        const list = [...items].sort((a, b) => {
          if (a.kind !== b.kind) return a.kind === 'ASSET' ? -1 : 1;
          return b.amount - a.amount;
        });
        onData(list);
      },
      onError
    );
  },

  async addNetWorthItem(
    uid: string,
    input: {
      id?: string;
      kind: NetWorthKind;
      category: NetWorthCategory;
      title: string;
      amount: number;
      institution: string;
      note: string;
    }
  ): Promise<void> {
    const id = input.id && isValidRecordId(input.id) ? input.id : generateId();
    const safeKind: NetWorthKind = input.kind === 'LIABILITY' ? 'LIABILITY' : 'ASSET';
    const safeCategory: NetWorthCategory = VALID_NET_WORTH_CATEGORIES.includes(input.category)
      ? input.category
      : safeKind === 'LIABILITY'
      ? 'OTHER_DEBT'
      : 'CASH_BANK';
    const safeAmount = assertValidAmount(input.amount, {
      min: 0,
      max: 1_000_000_000,
      label: safeKind === 'ASSET' ? 'Asset value' : 'Liability balance',
    });
    const now = Date.now();
    const record: NetWorthItem = {
      id,
      kind: safeKind,
      category: safeCategory,
      title: clampStr(input.title, 40) || (safeKind === 'ASSET' ? 'Asset' : 'Liability'),
      amount: safeAmount,
      institution: clampStr(input.institution, 40),
      note: clampStr(input.note, 60),
      createdAt: now,
      updatedAt: now,
    };
    mutatePersonalCollection(uid, 'netWorthItems', (current) => {
      const exists = current.some((item) => item.id === id);
      return exists
        ? current.map((item) => (item.id === id ? { ...record, createdAt: item.createdAt } : item))
        : [record, ...current];
    });
  },

  async updateNetWorthItem(
    uid: string,
    itemId: string,
    input: {
      kind: NetWorthKind;
      category: NetWorthCategory;
      title: string;
      amount: number;
      institution: string;
      note: string;
    }
  ): Promise<void> {
    if (!isValidRecordId(itemId)) return;
    const safeKind: NetWorthKind = input.kind === 'LIABILITY' ? 'LIABILITY' : 'ASSET';
    const safeCategory: NetWorthCategory = VALID_NET_WORTH_CATEGORIES.includes(input.category)
      ? input.category
      : safeKind === 'LIABILITY'
      ? 'OTHER_DEBT'
      : 'CASH_BANK';
    const safeAmount = assertValidAmount(input.amount, {
      min: 0,
      max: 1_000_000_000,
      label: safeKind === 'ASSET' ? 'Asset value' : 'Liability balance',
    });
    mutatePersonalCollection(uid, 'netWorthItems', (current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              kind: safeKind,
              category: safeCategory,
              title:
                clampStr(input.title, 40) ||
                (safeKind === 'ASSET' ? 'Asset' : 'Liability'),
              amount: safeAmount,
              institution: clampStr(input.institution, 40),
              note: clampStr(input.note, 60),
              updatedAt: Date.now(),
            }
          : item
      )
    );
  },

  async deleteNetWorthItem(uid: string, itemId: string): Promise<void> {
    if (!isValidRecordId(itemId)) return;
    mutatePersonalCollection(uid, 'netWorthItems', (current) =>
      current.filter((item) => item.id !== itemId)
    );
  },
};
