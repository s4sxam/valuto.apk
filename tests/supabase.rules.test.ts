import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const owner = '00000000-0000-4000-8000-000000000001';
const member = '00000000-0000-4000-8000-000000000002';
const outsider = '00000000-0000-4000-8000-000000000003';
const unverified = '00000000-0000-4000-8000-000000000004';
const family = 'family_test';
const stamp = { $valuto: 'timestamp' };
const migrations = new URL('../supabase/migrations/', import.meta.url);
const permissionDenied = { code: '42501' };
let db: PGlite;

type RecordChange = {
  operation: 'set' | 'update' | 'delete';
  collection: string;
  parent: string;
  id: string;
  data?: Record<string, unknown>;
};

const ref = (collection: string, id: string, parent = '') => ({ collection, parent, id });
const set = (collection: string, id: string, data: Record<string, unknown>, parent = ''): RecordChange =>
  ({ operation: 'set', ...ref(collection, id, parent), data });
const update = (collection: string, id: string, data: Record<string, unknown>, parent = ''): RecordChange =>
  ({ operation: 'update', ...ref(collection, id, parent), data });
const del = (collection: string, id: string, parent = ''): RecordChange =>
  ({ operation: 'delete', ...ref(collection, id, parent) });

const profile = (uid: string) => ({
  uid, name: 'Valuto Member', email: 'test@example.invalid', photoUrl: '',
  familyId: '', pendingFamilyId: '', username: '', emoji: 'avatar:father',
  createdAt: stamp, profileCompleted: false,
});
const familyRow = {
  id: family, name: 'Household', createdBy: owner, admins: [owner],
  members: [owner], monthlyBudget: 1000, createdAt: stamp,
};
const expense = (id: string, uid: string, familyId = '') => ({
  id, userId: uid, userName: 'Member', userEmoji: 'avatar:father', familyId,
  spaceType: familyId ? 'FAMILY' : 'PERSONAL', categoryId: 'food', categoryName: 'Food',
  categoryEmoji: '🍴', amount: 42.50, note: '', month: 1, year: 2027,
  spentAt: 1798800000000, createdAt: stamp,
});

async function authAs(uid?: string) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid ?? '']);
  await db.exec(uid ? 'set role authenticated' : 'set role anon');
}

async function write(changes: RecordChange[], expected: unknown[] = []) {
  await db.query('select public.valuto_commit($1::jsonb, $2::jsonb)', [JSON.stringify(changes), JSON.stringify(expected)]);
}
async function read(collection: string, id: string, parent = '') {
  const result = await db.query<{ record: { revision: string; data: Record<string, unknown> } | null }>(
    'select public.valuto_get($1, $2, $3) as record', [collection, parent, id]
  );
  return result.rows[0].record;
}
async function list(collection: string, parent = '', key?: string, value?: unknown) {
  const result = await db.query<{ records: { id: string }[] }>(
    'select public.valuto_list($1, $2, $3, $4::jsonb, 100) as records',
    [collection, parent, key ?? null, JSON.stringify(value ?? null)]
  );
  return result.rows[0].records;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email_confirmed_at timestamptz, is_anonymous boolean default false);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
  `);
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  await db.query(
    'insert into auth.users (id, email_confirmed_at) values ($1, now()), ($2, now()), ($3, now()), ($4, null)',
    [owner, member, outsider, unverified],
  );
}, 90_000);

afterAll(async () => db?.close());

describe('Valuto Supabase database rules', () => {
  test('blocks anonymous RPCs and direct table access, and provisions a verified first profile', async () => {
    await authAs();
    await expect(read('users', owner)).rejects.toMatchObject(permissionDenied);
    await authAs(unverified);
    expect(await read('users', unverified)).toBeNull();
    await expect(write([set('users', unverified, profile(unverified))])).rejects.toMatchObject(permissionDenied);
    await authAs(owner);
    await expect(db.query('select * from valuto_private.documents')).rejects.toMatchObject(permissionDenied);
    expect(await read('users', owner)).toBeNull();
    await write([set('users', owner, profile(owner))], [{ ...ref('users', owner), revision: null }]);
    const saved = await read('users', owner);
    expect(saved?.data.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(saved?.data).toMatchObject({ uid: owner, profileCompleted: false, familyId: '' });
    await expect(write([set('users', owner, profile(owner))], [{ ...ref('users', owner), revision: null }]))
      .rejects.toMatchObject({ code: '40001' });
    await authAs(member);
    await expect(read('users', owner)).rejects.toMatchObject(permissionDenied);
    await write([set('users', member, profile(member))]);
    await authAs(outsider);
    await write([set('users', outsider, profile(outsider))]);
  });

  test('allows exact user directory lookups and atomically protects username ownership', async () => {
    await authAs(owner);
    const common = { uid: owner, name: 'Valuto Member', username: 'jan_member', emoji: '🎉', photoUrl: '' };
    await write([
      set('usernames', 'jan_member', { ...common, createdAt: stamp }),
      set('publicProfiles', owner, { ...common, updatedAt: stamp }),
      update('users', owner, { username: 'jan_member', profileCompleted: true }),
    ]);
    await authAs(outsider);
    expect((await read('publicProfiles', owner))?.data.username).toBe('jan_member');
    expect((await read('usernames', 'jan_member'))?.data.uid).toBe(owner);
    await expect(list('usernames')).rejects.toMatchObject(permissionDenied);
    await expect(list('publicProfiles')).rejects.toMatchObject(permissionDenied);
    await expect(write([
      update('users', outsider, { name: 'Would have changed' }),
      set('usernames', 'jan_member', { ...common, uid: outsider, createdAt: stamp }),
    ])).rejects.toMatchObject(permissionDenied);
    expect((await read('users', outsider))?.data.name).toBe('Valuto Member');
  });

  test('preserves household lookup, join requests, admin changes, and member boundaries', async () => {
    await authAs(owner);
    await expect(write([set('families', family, familyRow)])).rejects.toMatchObject(permissionDenied);
    await write([set('families', family, familyRow), update('users', owner, { familyId: family })]);
    await authAs(member);
    expect((await read('families', family))?.data.id).toBe(family);
    expect(await list('families', '', 'members', member)).toEqual([]);
    await expect(list('families', '', 'members', owner)).rejects.toMatchObject(permissionDenied);
    await expect(write([update('families', family, { members: [owner, member] })])).rejects.toMatchObject(permissionDenied);
    await write([
      set('joinRequests', member, {
        uid: member, familyId: family, name: 'New member', username: '', emoji: '🎉',
        status: 'PENDING', createdAt: stamp,
      }, family),
      update('users', member, { pendingFamilyId: family }),
    ]);
    expect((await read('joinRequests', member, family))?.data.status).toBe('PENDING');
    await expect(list('joinRequests', family)).rejects.toMatchObject(permissionDenied);
    await authAs(owner);
    expect((await list('joinRequests', family)).map(row => row.id)).toEqual([member]);
    await write([
      update('families', family, {
        members: { $valuto: 'union', items: [member] },
        [`memberProfiles.${member}`]: { name: 'New member', emoji: '🎉' },
      }),
      del('joinRequests', member, family),
    ]);
    await authAs(member);
    await write([update('users', member, { familyId: family, pendingFamilyId: '' })]);
    expect((await list('families', '', 'members', member)).map(row => row.id)).toEqual([family]);
    await expect(write([update('families', family, { admins: [owner, member] })])).rejects.toMatchObject(permissionDenied);
    await expect(write([update('families', family, { [`memberProfiles.${owner}`]: {} })])).rejects.toMatchObject(permissionDenied);
    await write([update('families', family, { [`memberProfiles.${member}`]: { name: 'Updated member' } })]);
    expect((await read('families', family))?.data.memberProfiles).toHaveProperty(member, { name: 'Updated member' });
  });

  test('keeps spending and date fields intact and rejects writes outside the rules', async () => {
    await authAs(owner);
    await write([set('expenses', 'private_expense', expense('private_expense', owner)),
      set('expenses', 'shared_expense', expense('shared_expense', owner, family))]);
    const budget = { id: `${owner}_1_2027`, ownerId: owner, spaceType: 'PERSONAL', month: 1, year: 2027, amount: 200 };
    await write([set('budgets', budget.id, budget)]);
    await write([update('budgets', budget.id, { amount: 250 })]);
    await expect(write([update('budgets', budget.id, { year: 2028 })])).rejects.toMatchObject(permissionDenied);
    await expect(write([set('expenses', 'bad_date', { ...expense('bad_date', owner), spentAt: '2027-01-01' })]))
      .rejects.toMatchObject(permissionDenied);
    await expect(write([set('expenses', 'bad_amount', { ...expense('bad_amount', owner), amount: 1000000 })]))
      .rejects.toMatchObject(permissionDenied);
    await authAs(member);
    const shared = await read('expenses', 'shared_expense');
    expect(shared?.data).toMatchObject({ amount: 42.5, spentAt: 1798800000000, month: 1, year: 2027 });
    await expect(read('expenses', 'private_expense')).rejects.toMatchObject(permissionDenied);
    await expect(write([update('expenses', 'shared_expense', { amount: 1 })])).rejects.toMatchObject(permissionDenied);
    expect((await list('expenses', '', 'familyId', family)).map(row => row.id)).toEqual(['shared_expense']);
    await authAs(outsider);
    await expect(list('expenses', '', 'familyId', family)).rejects.toMatchObject(permissionDenied);
    await expect(read('expenses', 'shared_expense')).rejects.toMatchObject(permissionDenied);
  });

  test('preserves private owner data, valid dates, and collection-specific write restrictions', async () => {
    await authAs(owner);
    const reminder = {
      id: 'rent', title: 'Rent', amount: 33, dueDay: 1, frequency: 'ONCE',
      categoryName: 'Bills', categoryEmoji: '💡', note: '', lastPaidMonth: '',
      dueDate: '2027-02-01', paidOccurrenceKeys: [], createdAt: stamp,
    };
    const category = { id: 'custom', name: 'Custom', emoji: '📎', colorHex: '#917AC4', isDefault: false };
    const receipt = {
      id: 'monitor', title: 'Monitor', merchant: 'Store', amount: 476.25, purchaseDate: '2027-02-01',
      warrantyMonths: 24, categoryName: 'Electronics', note: '', hasLocalPhoto: true, createdAt: stamp,
    };
    await write([
      set('reminders', 'rent', reminder, owner),
      set('categories', 'custom', category, owner),
      set('receipts', 'monitor', receipt, owner),
    ]);
    expect((await read('reminders', 'rent', owner))?.data.dueDate).toBe('2027-02-01');
    expect((await read('receipts', 'monitor', owner))?.data).toMatchObject({
      purchaseDate: '2027-02-01', hasLocalPhoto: true, warrantyMonths: 24,
    });
    await expect(write([update('reminders', 'rent', { dueDate: null }, owner)])).rejects.toMatchObject(permissionDenied);
    await expect(write([update('reminders', 'rent', { dueDate: '01/02/2027' }, owner)])).rejects.toMatchObject(permissionDenied);
    await expect(write([update('categories', 'custom', { name: 'Changed' }, owner)])).rejects.toMatchObject(permissionDenied);
    await authAs(outsider);
    await expect(read('reminders', 'rent', owner)).rejects.toMatchObject(permissionDenied);
    await expect(read('receipts', 'monitor', owner)).rejects.toMatchObject(permissionDenied);
    await expect(list('categories', owner)).rejects.toMatchObject(permissionDenied);
    await expect(write([del('categories', 'custom', owner)])).rejects.toMatchObject(permissionDenied);
  });

  test('filters expenses by space, month, year and pages via cursor in valuto_list_v2', async () => {
    await authAs(owner);
    await write([
      set('expenses', 'exp_a', { ...expense('exp_a', owner, ''), month: 1, year: 2027 }),
      set('expenses', 'exp_b', { ...expense('exp_b', owner, ''), month: 1, year: 2027 }),
      set('expenses', 'exp_c', { ...expense('exp_c', owner, ''), month: 2, year: 2027 }),
    ]);

    const janRes = await db.query<{ records: { id: string }[] }>(
      `select public.valuto_list_v2('expenses', '', 'userId', $1::jsonb, 'PERSONAL', 1, 2027, null, 1) as records`,
      [JSON.stringify(owner)]
    );
    expect(janRes.rows[0].records.map(r => r.id)).toEqual(['exp_a']);

    const page2 = await db.query<{ records: { id: string }[] }>(
      `select public.valuto_list_v2('expenses', '', 'userId', $1::jsonb, 'PERSONAL', 1, 2027, 'exp_a', 10) as records`,
      [JSON.stringify(owner)]
    );
    expect(page2.rows[0].records.map(r => r.id)).toEqual(['exp_b', 'private_expense']);

    await authAs(outsider);
    await expect(
      db.query(
        `select public.valuto_list_v2('expenses', '', 'userId', $1::jsonb, 'PERSONAL', 1, 2027, null, 10) as records`,
        [JSON.stringify(owner)]
      )
    ).rejects.toMatchObject(permissionDenied);
  });

  test('accepts POCKET_MONEY income as personal salary and rejects unknown sources', async () => {
    await authAs(owner);
    const validPocketMoney = {
      id: 'pm_jan',
      title: 'Pocket Money',
      amount: 3500,
      source: 'POCKET_MONEY',
      month: 1,
      year: 2027,
      receivedAt: 1798800000000,
      note: 'Monthly personal salary',
      createdAt: stamp,
    };
    await write([set('incomes', 'pm_jan', validPocketMoney, owner)]);
    expect((await read('incomes', 'pm_jan', owner))?.data).toMatchObject({
      source: 'POCKET_MONEY',
      amount: 3500,
    });
    await expect(
      write([
        set('incomes', 'bad_src', { ...validPocketMoney, id: 'bad_src', source: 'LOTTERY' }, owner),
      ])
    ).rejects.toMatchObject(permissionDenied);
  });

  test('removes family access after leaving in one transaction', async () => {
    await authAs(member);
    const leave = update('families', family, {
      members: { $valuto: 'remove', items: [member] },
      [`memberProfiles.${member}`]: { $valuto: 'delete' },
    });
    await expect(write([leave])).rejects.toMatchObject(permissionDenied);
    await write([leave, update('users', member, { familyId: '' })]);
    await expect(read('expenses', 'shared_expense')).rejects.toMatchObject(permissionDenied);
  });
});
