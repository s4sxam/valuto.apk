import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SpaceType } from '../types/models';
import { budgetRepository } from './budgetRepository';
import { extrasRepository } from './extrasRepository';
import { financeRepository } from './financeRepository';
import {
  getPersonalStorageKey,
  setPersonalStorageAdapterForTests,
  type StorageLike,
} from './personalLocalStore';
import { plannerRepository } from './plannerRepository';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
  };
}

describe('personalLocalStore & local-only Personal repositories', () => {
  let memoryStorage: StorageLike;

  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    setPersonalStorageAdapterForTests(memoryStorage);
  });

  afterEach(() => {
    setPersonalStorageAdapterForTests(null);
  });

  it('stores personal budgets, categories, and personal expenses in user-scoped local storage without Supabase', async () => {
    const uid = 'user_alpha_1';
    const otherUid = 'user_beta_2';

    let latestBudget = 0;
    const unsubBudget = budgetRepository.subscribePersonalBudget(uid, 4, 2026, (amount) => {
      latestBudget = amount;
    });
    expect(latestBudget).toBe(0);

    await budgetRepository.setPersonalBudget(uid, 4, 2026, 25000);
    expect(latestBudget).toBe(25000);
    expect(await budgetRepository.fetchPersonalBudget(uid, 4, 2026)).toBe(25000);
    expect(await budgetRepository.fetchPersonalBudget(otherUid, 4, 2026)).toBe(0);
    expect(memoryStorage.getItem(getPersonalStorageKey(uid, 'budgets'))).toContain('25000');

    let latestCategories: string[] = [];
    const unsubCats = budgetRepository.subscribeUserCategories(uid, (cats) => {
      latestCategories = cats.map((c) => c.name);
    });
    const customCat = await budgetRepository.addCustomCategory(uid, 'Coffee', 'icon:coffee');
    expect(latestCategories).toContain('Coffee');
    await budgetRepository.deleteCustomCategory(uid, customCat.id);
    expect(latestCategories).not.toContain('Coffee');

    let monthExpensesCount = 0;
    const unsubExpenses = budgetRepository.subscribePersonalExpenses(uid, 4, 2026, (items) => {
      monthExpensesCount = items.length;
    });

    await budgetRepository.addExpense({
      spaceType: SpaceType.PERSONAL,
      familyId: '',
      userId: uid,
      userName: 'Alex',
      userEmoji: 'avatar:family',
      categoryId: 'food',
      categoryName: 'Food',
      categoryEmoji: 'icon:food',
      amount: 450,
      note: 'Lunch bowl',
      month: 4,
      year: 2026,
      spentAt: Date.UTC(2026, 3, 5, 12, 0, 0),
      paymentMethod: 'UPI',
    });

    expect(monthExpensesCount).toBe(1);
    const fetchedMonth = await budgetRepository.fetchExpensesForMonth(
      SpaceType.PERSONAL,
      uid,
      4,
      2026
    );
    expect(fetchedMonth).toHaveLength(1);
    expect(fetchedMonth[0].note).toBe('Lunch bowl');
    expect(await budgetRepository.fetchAllExpenses(SpaceType.PERSONAL, otherUid)).toEqual([]);

    const expenseId = fetchedMonth[0].id;
    await budgetRepository.updateExpense(expenseId, {
      categoryId: 'food',
      categoryName: 'Food',
      categoryEmoji: 'icon:food',
      amount: 525,
      note: 'Lunch & coffee',
      month: 4,
      year: 2026,
      spentAt: Date.UTC(2026, 3, 5, 13, 0, 0),
      paymentMethod: 'CARD',
    });

    const afterUpdate = await budgetRepository.fetchExpensesForRange(
      SpaceType.PERSONAL,
      uid,
      Date.UTC(2026, 3, 1),
      Date.UTC(2026, 3, 30)
    );
    expect(afterUpdate[0].amount).toBe(525);
    expect(afterUpdate[0].paymentMethod).toBe('CARD');

    await budgetRepository.addExpenseWithSplit(
      uid,
      {
        spaceType: SpaceType.PERSONAL,
        familyId: '',
        userId: uid,
        userName: 'Alex',
        userEmoji: 'avatar:family',
        categoryId: 'food',
        categoryName: 'Food',
        categoryEmoji: 'icon:food',
        amount: 600,
        note: 'Dinner split',
        month: 4,
        year: 2026,
      },
      {
        title: 'Dinner',
        totalAmount: 1200,
        paidBy: 'Alex',
        participants: [
          { name: 'Alex', share: 600, settled: true },
          { name: 'Sam', share: 600, settled: false },
        ],
      }
    );

    expect(monthExpensesCount).toBe(2);

    await budgetRepository.deleteExpense(expenseId);
    expect(monthExpensesCount).toBe(1);

    unsubBudget();
    unsubCats();
    unsubExpenses();
  });

  it('keeps Family expenses on Supabase (does not route SpaceType.FAMILY to local personal store)', async () => {
    const uid = 'user_family_1';
    await expect(
      budgetRepository.addExpense({
        spaceType: SpaceType.FAMILY,
        familyId: 'fam_12345',
        userId: uid,
        userName: 'Alex',
        userEmoji: 'avatar:family',
        categoryId: 'food',
        categoryName: 'Food',
        categoryEmoji: 'icon:food',
        amount: 800,
        note: 'Groceries',
        month: 4,
        year: 2026,
      })
    ).rejects.toThrow();
    expect(memoryStorage.getItem(getPersonalStorageKey(uid, 'expenses'))).toBeNull();
  });

  it('persists incomes, category budgets, splits, net worth, planner items, and extras locally per user', async () => {
    const uid = 'user_personal_full';

    await financeRepository.addIncome(uid, {
      title: 'Salary',
      amount: 85000,
      source: 'SALARY',
      month: 4,
      year: 2026,
      receivedAt: Date.UTC(2026, 3, 1),
      note: 'April',
    });
    expect(await financeRepository.fetchIncomesForMonth(uid, 4, 2026)).toHaveLength(1);
    expect(await financeRepository.fetchAllIncomes(uid)).toHaveLength(1);

    await financeRepository.setCategoryBudget(uid, 'Food', 6000);
    await financeRepository.addSplit(uid, {
      title: 'Cab',
      totalAmount: 400,
      paidBy: 'You',
      participants: [
        { name: 'You', share: 200, settled: true },
        { name: 'Riya', share: 200, settled: false },
      ],
    });
    await financeRepository.addNetWorthItem(uid, {
      kind: 'ASSET',
      category: 'CASH_BANK',
      title: 'Savings',
      amount: 150000,
      institution: 'HDFC',
      note: 'Emergency',
    });

    let reminderCount = 0;
    const unsubRem = plannerRepository.subscribeReminders(uid, (items) => {
      reminderCount = items.length;
    });
    await plannerRepository.addReminder(uid, {
      title: 'Internet',
      amount: 999,
      dueDay: 10,
      frequency: 'MONTHLY',
      categoryName: 'Bills',
      categoryEmoji: 'icon:bolt',
      note: '',
    });
    expect(reminderCount).toBe(1);
    unsubRem();

    await plannerRepository.addPlan(uid, {
      title: 'Headphones',
      targetAmount: 15000,
      savedAmount: 5000,
      monthlySave: 2500,
      priority: 'HIGH',
      targetDate: '2026-09',
      categoryName: 'Shopping',
      categoryEmoji: 'icon:shopping',
      note: '',
    });

    await plannerRepository.addVault(uid, {
      title: 'Travel Fund',
      targetAmount: 50000,
      currentAmount: 10000,
      monthlyTarget: 5000,
      categoryEmoji: 'icon:transport',
      accentColor: '#1B8A4E',
      spaceType: SpaceType.PERSONAL,
      targetDate: '2026-12',
      locked: false,
      note: '',
    });

    await extrasRepository.addTemplate(uid, {
      label: 'Morning Tea',
      categoryId: 'food',
      categoryName: 'Food',
      categoryEmoji: 'icon:food',
      amount: 30,
      note: 'Chai',
      paymentMethod: 'UPI',
    });
    await extrasRepository.addTrip(uid, {
      title: 'Goa',
      budget: 25000,
      startDate: '2026-05-10',
      endDate: '2026-05-14',
      emoji: 'icon:transport',
      accentColor: '#3A86FF',
      note: '',
    });
    const receiptId = await extrasRepository.addReceipt(uid, {
      title: 'Laptop',
      merchant: 'Apple',
      amount: 99000,
      purchaseDate: '2026-04-01',
      warrantyMonths: 12,
      categoryName: 'Shopping',
      note: '',
      hasLocalPhoto: false,
    });
    expect(receiptId).toBeTruthy();

    let receiptsCount = 0;
    const unsubReceipts = extrasRepository.subscribeReceipts(uid, (items) => {
      receiptsCount = items.length;
    });
    expect(receiptsCount).toBe(1);
    unsubReceipts();
  });
});
