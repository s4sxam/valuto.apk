import type { Unsubscribe } from '../supabase/documents';
import { assertValidAmount } from '../domain/money';
import { MAX_TRIP_ITEMS } from '../domain/trips';
import {
  ExpenseTemplate,
  PaymentMethod,
  TripBudget,
  TripItem,
  WarrantyItem,
} from '../types/models';
import { MAX_EXPENSE_AMOUNT } from '../utils/constants';
import {
  clampInt,
  clampStr,
  isValidRecordId,
  sanitizeEpochMs,
  sanitizeRecordId,
} from '../utils/dataSanitizers';
import { generateId } from '../utils/formatters';
import {
  mutatePersonalCollection,
  subscribePersonalCollection,
} from './personalLocalStore';

function normalizePaymentMethod(v: unknown): PaymentMethod {
  return v === 'CASH' || v === 'CARD' || v === 'BANK' ? v : 'UPI';
}

function normalizeHex(v: unknown, fallback = '#3A86FF'): string {
  return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v) ? v : fallback;
}

function normalizeDateStr(v: unknown): string {
  return typeof v === 'string' &&
    /^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(v)
    ? v
    : '';
}

export const extrasRepository = {
  // ─── QUICK EXPENSE TEMPLATES (USER LOCAL STORAGE) ─────────────────────────

  subscribeTemplates(
    uid: string,
    onData: (items: ExpenseTemplate[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'templates',
      (items) => {
        onData([...items].sort((a, b) => b.createdAt - a.createdAt));
      },
      onError
    );
  },

  async addTemplate(
    uid: string,
    input: {
      label: string;
      categoryId: string;
      categoryName: string;
      categoryEmoji: string;
      amount: number;
      note: string;
      paymentMethod: PaymentMethod;
    }
  ): Promise<void> {
    const id = generateId();
    const label = clampStr(input.label, 32);
    if (!label) throw new Error('Enter a short template name.');
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: MAX_EXPENSE_AMOUNT,
      label: 'Template amount',
    });
    const record: ExpenseTemplate = {
      id,
      label,
      categoryId: sanitizeRecordId(input.categoryId, 'other'),
      categoryName: clampStr(input.categoryName, 30) || 'Other',
      categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:tag',
      amount: safeAmount,
      note: clampStr(input.note, 100),
      paymentMethod: normalizePaymentMethod(input.paymentMethod),
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'templates', (current) => [record, ...current]);
  },

  async deleteTemplate(uid: string, templateId: string): Promise<void> {
    if (!isValidRecordId(templateId)) return;
    mutatePersonalCollection(uid, 'templates', (current) =>
      current.filter((item) => item.id !== templateId)
    );
  },

  // ─── TRIP & EVENT BUDGETS (USER LOCAL STORAGE) ────────────────────────────

  subscribeTrips(
    uid: string,
    onData: (items: TripBudget[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'trips',
      (items) => {
        onData([...items].sort((a, b) => b.createdAt - a.createdAt));
      },
      onError
    );
  },

  async addTrip(
    uid: string,
    input: {
      title: string;
      budget: number;
      startDate: string;
      endDate: string;
      emoji: string;
      accentColor: string;
      note: string;
    }
  ): Promise<void> {
    const id = generateId();
    const title = clampStr(input.title, 40);
    if (!title) throw new Error('Enter a trip or event name.');
    const safeBudget = assertValidAmount(input.budget, {
      min: 1,
      max: 10_000_000,
      label: 'Trip budget',
    });
    const record: TripBudget = {
      id,
      title,
      budget: safeBudget,
      startDate: normalizeDateStr(input.startDate),
      endDate: normalizeDateStr(input.endDate),
      emoji: clampStr(input.emoji, 16) || 'icon:transport',
      accentColor: normalizeHex(input.accentColor, '#3A86FF'),
      note: clampStr(input.note, 100),
      items: [],
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'trips', (current) => [record, ...current]);
  },

  async updateTrip(
    uid: string,
    tripId: string,
    input: {
      title: string;
      budget: number;
      startDate: string;
      endDate: string;
      emoji: string;
      accentColor: string;
      note: string;
    }
  ): Promise<void> {
    if (!isValidRecordId(tripId)) return;
    const title = clampStr(input.title, 40);
    if (!title) throw new Error('Enter a trip or event name.');
    const safeBudget = assertValidAmount(input.budget, {
      min: 1,
      max: 10_000_000,
      label: 'Trip budget',
    });
    mutatePersonalCollection(uid, 'trips', (current) =>
      current.map((item) =>
        item.id === tripId
          ? {
              ...item,
              title,
              budget: safeBudget,
              startDate: normalizeDateStr(input.startDate),
              endDate: normalizeDateStr(input.endDate),
              emoji: clampStr(input.emoji, 16) || 'icon:transport',
              accentColor: normalizeHex(input.accentColor, '#3A86FF'),
              note: clampStr(input.note, 100),
            }
          : item
      )
    );
  },

  async updateTripItems(
    uid: string,
    tripId: string,
    items: readonly TripItem[]
  ): Promise<void> {
    if (!isValidRecordId(tripId)) return;
    const safeItems = items.slice(0, MAX_TRIP_ITEMS).map((item) => ({
      id: sanitizeRecordId(item.id, generateId()),
      title: clampStr(item.title, 40) || 'Expense',
      amount: assertValidAmount(item.amount, {
        min: 0.01,
        max: 10_000_000,
        label: 'Trip item amount',
      }),
      categoryName: clampStr(item.categoryName, 30) || 'Other',
      date: sanitizeEpochMs(item.date),
    }));
    mutatePersonalCollection(uid, 'trips', (current) =>
      current.map((trip) =>
        trip.id === tripId ? { ...trip, items: safeItems } : trip
      )
    );
  },

  async deleteTrip(uid: string, tripId: string): Promise<void> {
    if (!isValidRecordId(tripId)) return;
    mutatePersonalCollection(uid, 'trips', (current) =>
      current.filter((item) => item.id !== tripId)
    );
  },

  // ─── RECEIPT & WARRANTY VAULT (USER LOCAL STORAGE) ────────────────────────

  subscribeReceipts(
    uid: string,
    onData: (items: WarrantyItem[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'receipts',
      (items) => {
        onData([...items].sort((a, b) => b.createdAt - a.createdAt));
      },
      onError
    );
  },

  async addReceipt(
    uid: string,
    input: {
      id?: string;
      title: string;
      merchant: string;
      amount: number;
      purchaseDate: string;
      warrantyMonths: number;
      categoryName: string;
      note: string;
      hasLocalPhoto: boolean;
    }
  ): Promise<string> {
    const id = input.id && isValidRecordId(input.id) ? input.id : generateId();
    const title = clampStr(input.title, 40);
    if (!title) throw new Error('Enter an item or receipt title.');
    const safeDate = normalizeDateStr(input.purchaseDate);
    if (!safeDate) throw new Error('Choose a valid purchase date.');
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: 100_000_000,
      label: 'Purchase amount',
    });
    const record: WarrantyItem = {
      id,
      title,
      merchant: clampStr(input.merchant, 40),
      amount: safeAmount,
      purchaseDate: safeDate,
      warrantyMonths: clampInt(input.warrantyMonths, 0, 120, 0),
      categoryName: clampStr(input.categoryName, 30) || 'Shopping',
      note: clampStr(input.note, 100),
      hasLocalPhoto: Boolean(input.hasLocalPhoto),
      createdAt: Date.now(),
    };
    mutatePersonalCollection(uid, 'receipts', (current) => [record, ...current]);
    return id;
  },

  async updateReceipt(
    uid: string,
    receiptId: string,
    input: {
      title: string;
      merchant: string;
      amount: number;
      purchaseDate: string;
      warrantyMonths: number;
      categoryName: string;
      note: string;
      hasLocalPhoto: boolean;
    }
  ): Promise<void> {
    if (!isValidRecordId(receiptId)) return;
    const title = clampStr(input.title, 40);
    if (!title) throw new Error('Enter an item or receipt title.');
    const safeDate = normalizeDateStr(input.purchaseDate);
    if (!safeDate) throw new Error('Choose a valid purchase date.');
    const safeAmount = assertValidAmount(input.amount, {
      min: 0.01,
      max: 100_000_000,
      label: 'Purchase amount',
    });
    mutatePersonalCollection(uid, 'receipts', (current) =>
      current.map((item) =>
        item.id === receiptId
          ? {
              ...item,
              title,
              merchant: clampStr(input.merchant, 40),
              amount: safeAmount,
              purchaseDate: safeDate,
              warrantyMonths: clampInt(input.warrantyMonths, 0, 120, 0),
              categoryName: clampStr(input.categoryName, 30) || 'Shopping',
              note: clampStr(input.note, 100),
              hasLocalPhoto: Boolean(input.hasLocalPhoto),
            }
          : item
      )
    );
  },

  async deleteReceipt(uid: string, receiptId: string): Promise<void> {
    if (!isValidRecordId(receiptId)) return;
    mutatePersonalCollection(uid, 'receipts', (current) =>
      current.filter((item) => item.id !== receiptId)
    );
  },
};
