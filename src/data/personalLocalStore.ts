import { isValidRecordId } from '../utils/dataSanitizers';
import type {
  Category,
  CategoryBudget,
  Expense,
  ExpenseTemplate,
  FuturePlan,
  Income,
  NetWorthItem,
  Reminder,
  SavingsVault,
  SplitRecord,
  TripBudget,
  WarrantyItem,
} from '../types/models';

export interface PersonalBudgetEntry {
  id: string;
  ownerId: string;
  month: number;
  year: number;
  amount: number;
}

export interface PersonalCollectionMap {
  expenses: Expense;
  budgets: PersonalBudgetEntry;
  categories: Category;
  reminders: Reminder;
  plans: FuturePlan;
  vaults: SavingsVault;
  incomes: Income;
  categoryBudgets: CategoryBudget;
  splits: SplitRecord;
  netWorthItems: NetWorthItem;
  templates: ExpenseTemplate;
  trips: TripBudget;
  receipts: WarrantyItem;
}

export type PersonalCollectionName = keyof PersonalCollectionMap;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

const KEY_PREFIX = 'valuto_personal_v1_';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
  };
}

let customStorage: StorageLike | null = null;
const fallbackMemoryStorage = createMemoryStorage();

function getStorage(): StorageLike {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return fallbackMemoryStorage;
}

export function setPersonalStorageAdapterForTests(adapter: StorageLike | null): void {
  customStorage = adapter;
}

export function getPersonalStorageKey(
  uid: string,
  collection: PersonalCollectionName
): string {
  return `${KEY_PREFIX}${uid}_${collection}`;
}

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();

function notify(uid: string, collection: PersonalCollectionName): void {
  const key = getPersonalStorageKey(uid, collection);
  const bucket = listeners.get(key);
  if (!bucket) return;
  for (const fn of Array.from(bucket)) {
    fn();
  }
}

export function readPersonalCollection<K extends PersonalCollectionName>(
  uid: string,
  collection: K
): PersonalCollectionMap[K][] {
  if (!isValidRecordId(uid)) return [];
  const key = getPersonalStorageKey(uid, collection);
  try {
    const raw = getStorage().getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PersonalCollectionMap[K] =>
        Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    );
  } catch {
    return [];
  }
}

export function writePersonalCollection<K extends PersonalCollectionName>(
  uid: string,
  collection: K,
  items: readonly PersonalCollectionMap[K][]
): void {
  if (!isValidRecordId(uid)) {
    throw new Error('Sign in before saving personal data.');
  }
  const key = getPersonalStorageKey(uid, collection);
  try {
    getStorage().setItem(key, JSON.stringify(items));
  } catch (error) {
    const msg =
      error instanceof Error && error.message
        ? error.message
        : 'Device storage is full or unavailable.';
    throw new Error(`Could not save personal data to device storage: ${msg}`);
  }
  notify(uid, collection);
}

export function mutatePersonalCollection<K extends PersonalCollectionName>(
  uid: string,
  collection: K,
  updater: (
    current: PersonalCollectionMap[K][]
  ) => PersonalCollectionMap[K][]
): PersonalCollectionMap[K][] {
  const current = readPersonalCollection(uid, collection);
  const next = updater(current);
  writePersonalCollection(uid, collection, next);
  return next;
}

export function subscribePersonalCollection<K extends PersonalCollectionName>(
  uid: string,
  collection: K,
  onChange: (items: PersonalCollectionMap[K][]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!isValidRecordId(uid)) {
    onChange([]);
    return () => {};
  }

  const key = getPersonalStorageKey(uid, collection);
  const emit = () => {
    try {
      onChange(readPersonalCollection(uid, collection));
    } catch (err) {
      if (onError && err instanceof Error) {
        onError(err);
      }
    }
  };

  let bucket = listeners.get(key);
  if (!bucket) {
    bucket = new Set<Listener>();
    listeners.set(key, bucket);
  }
  bucket.add(emit);

  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      emit();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  emit();

  return () => {
    const set = listeners.get(key);
    if (set) {
      set.delete(emit);
      if (set.size === 0) {
        listeners.delete(key);
      }
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function findPersonalExpenseOwnerById(
  expenseId: string
): { uid: string; expense: Expense } | null {
  if (!isValidRecordId(expenseId)) return null;
  const storage = getStorage();
  const suffix = '_expenses';
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k || !k.startsWith(KEY_PREFIX) || !k.endsWith(suffix)) continue;
    const uid = k.slice(KEY_PREFIX.length, -suffix.length);
    if (!isValidRecordId(uid)) continue;
    const list = readPersonalCollection(uid, 'expenses');
    const found = list.find((e) => e.id === expenseId);
    if (found) {
      return { uid, expense: found };
    }
  }
  return null;
}

export function buildPersonalExpenseFromPayload(
  id: string,
  payload: Record<string, unknown>,
  nowMs = Date.now()
): Expense {
  const pm = payload.paymentMethod;
  const paymentMethod =
    pm === 'UPI' || pm === 'CASH' || pm === 'CARD' || pm === 'BANK'
      ? pm
      : undefined;
  const spentAt =
    typeof payload.spentAt === 'number' && Number.isFinite(payload.spentAt) && payload.spentAt > 0
      ? payload.spentAt
      : nowMs;
  return {
    id,
    spaceType: payload.spaceType as Expense['spaceType'],
    familyId: typeof payload.familyId === 'string' ? payload.familyId : '',
    userId: typeof payload.userId === 'string' ? payload.userId : '',
    userName: typeof payload.userName === 'string' ? payload.userName : 'Member',
    userEmoji: typeof payload.userEmoji === 'string' ? payload.userEmoji : 'avatar:family',
    categoryId: typeof payload.categoryId === 'string' ? payload.categoryId : 'other',
    categoryName: typeof payload.categoryName === 'string' ? payload.categoryName : 'Other',
    categoryEmoji:
      typeof payload.categoryEmoji === 'string' ? payload.categoryEmoji : 'icon:tag',
    amount: typeof payload.amount === 'number' ? payload.amount : 0,
    note: typeof payload.note === 'string' ? payload.note : '',
    month: typeof payload.month === 'number' ? payload.month : 1,
    year: typeof payload.year === 'number' ? payload.year : new Date(spentAt).getFullYear(),
    date: spentAt,
    ...(paymentMethod ? { paymentMethod } : {}),
  };
}
