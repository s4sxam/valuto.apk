import { requireSupabase } from './client';

export type DocumentData = Record<string, unknown>;
export type UpdateData<T> = Partial<T>;
export type Unsubscribe = () => void;
type Data = DocumentData;
type Ref = { collection: string; parent: string; id: string };
type Collection = { collection: string; parent: string };
type Filter = { key: string; value: string | number };
type Limit = { count: number };
type ListV2Options = {
  spaceType?: string;
  month?: number;
  year?: number;
  afterId?: string;
};
type Query = Collection & { filter?: Filter; count: number; v2?: ListV2Options };
type Row = { id: string; data: Data; revision: string };
type Change = Ref & { operation: 'set' | 'update' | 'delete'; data?: Data };
type Read = Ref & { revision: string | null };

class DatabaseError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function parsePath(parts: string[]): Ref {
  const tokens = parts.flatMap(part => part.split('/'));
  if (tokens.length === 1 || tokens.length === 2) {
    return { collection: tokens[0], parent: '', id: tokens[1] ?? '' };
  }
  if ((tokens.length === 3 || tokens.length === 4) &&
      (tokens[0] === 'users' || (tokens[0] === 'families' && tokens[2] === 'joinRequests'))) {
    return { collection: tokens[2], parent: tokens[1], id: tokens[3] ?? '' };
  }
  throw new Error('Invalid document path');
}

export const doc = (...parts: string[]): Ref => parsePath(parts);
export const collection = (...parts: string[]): Collection => parsePath(parts);
export const where = (key: string, operator: '==' | 'array-contains', value: string | number): Filter => {
  if ((key === 'members') !== (operator === 'array-contains')) throw new Error('Unsupported collection filter');
  return { key, value };
};
export const limit = (count: number): Limit => ({ count });
export const listV2 = (options: ListV2Options): { v2: ListV2Options } => ({ v2: options });
export const query = (ref: Collection, ...options: (Filter | Limit | { v2: ListV2Options })[]): Query => ({
  ...ref,
  filter: options.find((option): option is Filter => 'key' in option),
  count: options.find((option): option is Limit => 'count' in option)?.count ?? 100,
  v2: options.find((option): option is { v2: ListV2Options } => 'v2' in option)?.v2,
});

export const serverTimestamp = () => ({ $valuto: 'timestamp' });
export const arrayUnion = (...items: unknown[]) => ({ $valuto: 'union', items: [...new Set(items)] });
export const arrayRemove = (...items: unknown[]) => ({ $valuto: 'remove', items });
export const deleteField = () => ({ $valuto: 'delete' });

const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export function timestampMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || !UTC_TIMESTAMP.test(value)) return undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : undefined;
}

function snapshot(id: string, row: Row | null) {
  const data = row?.data;
  return {
    id,
    revision: row?.revision ?? null,
    exists(): this is { id: string; revision: string; data: () => Data } {
      return data !== undefined;
    },
    data: () => data ?? {},
  };
}

export async function getDoc(ref: Ref, signal?: AbortSignal) {
  const request = requireSupabase().rpc('valuto_get', {
    target_collection: ref.collection, target_parent: ref.parent, target_id: ref.id,
  });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw new DatabaseError(error.code, error.message);
  return snapshot(ref.id, data as Row | null);
}

export async function getDocs(ref: Query, signal?: AbortSignal) {
  const request = ref.v2
    ? requireSupabase().rpc('valuto_list_v2', {
        target_collection: ref.collection,
        target_parent: ref.parent,
        filter_key: ref.filter?.key ?? null,
        filter_value: ref.filter?.value ?? null,
        space_type: ref.v2.spaceType ?? null,
        target_month: ref.v2.month ?? null,
        target_year: ref.v2.year ?? null,
        after_id: ref.v2.afterId ?? null,
        result_limit: ref.count,
      })
    : requireSupabase().rpc('valuto_list', {
        target_collection: ref.collection,
        target_parent: ref.parent,
        filter_key: ref.filter?.key ?? null,
        filter_value: ref.filter?.value ?? null,
        result_limit: ref.count,
      });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);
  if (error) throw new DatabaseError(error.code, error.message);
  const docs = (data as Row[]).map(row => snapshot(row.id, row));
  return { docs, empty: docs.length === 0 };
}

type DocumentSnapshot = Awaited<ReturnType<typeof getDoc>>;
type QuerySnapshot = Awaited<ReturnType<typeof getDocs>>;
type Refresh = (changes?: Change[]) => void;
const watchers = new Set<Refresh>();

async function commit(changes: Change[], expectedReads: Read[] = []) {
  if (changes.length === 0) return;
  const { error } = await requireSupabase().rpc('valuto_commit', {
    changes,
    expected_reads: expectedReads,
  });
  if (error) throw new DatabaseError(error.code, error.message);
  watchers.forEach(refresh => refresh(changes));
}

export const setDoc = (ref: Ref, data: object) => commit([{ ...ref, operation: 'set', data: { ...data } }]);
export const updateDoc = (ref: Ref, data: object) => commit([{ ...ref, operation: 'update', data: { ...data } }]);
export const deleteDoc = (ref: Ref) => commit([{ ...ref, operation: 'delete' }]);

function batch() {
  const changes: Change[] = [];
  return {
    set: (ref: Ref, data: object) => { changes.push({ ...ref, operation: 'set', data: { ...data } }); },
    update: (ref: Ref, data: object) => { changes.push({ ...ref, operation: 'update', data: { ...data } }); },
    delete: (ref: Ref) => { changes.push({ ...ref, operation: 'delete' }); },
    commit: (reads?: Read[]) => commit(changes, reads),
  };
}

export const writeBatch = batch;

export async function runTransaction<T>(
  callback: (tx: ReturnType<typeof batch> & { get: (ref: Ref) => Promise<DocumentSnapshot> }) => Promise<T>
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const transaction = batch();
    const reads: Read[] = [];
    const result = await callback({
      ...transaction,
      async get(ref) {
        const result = await getDoc(ref);
        reads.push({ ...ref, revision: result.revision });
        return result;
      },
    });
    try {
      await transaction.commit(reads);
      return result;
    } catch (error) {
      if (!(error instanceof DatabaseError) || error.code !== '40001' || attempt >= 3) throw error;
    }
  }
}

export function onSnapshot(
  ref: Ref, onData: (snapshot: DocumentSnapshot) => void, onError?: (error: Error) => void
): () => void;
export function onSnapshot(
  ref: Query, onData: (snapshot: QuerySnapshot) => void, onError?: (error: Error) => void
): () => void;
export function onSnapshot(
  ref: Ref | Query,
  onData: ((snapshot: DocumentSnapshot) => void) | ((snapshot: QuerySnapshot) => void),
  onError?: (error: Error) => void,
): () => void {
  const controller = new AbortController();
  let pending = false;
  let refreshAgain = false;
  let previous: string | undefined;
  let previousError: string | undefined;

  const refresh: Refresh = (changes) => {
    if (controller.signal.aborted) return;
    if (changes?.every(change => change.collection !== 'families' &&
      (change.collection !== ref.collection || change.parent !== ref.parent ||
        ('id' in ref && change.id !== ref.id)))) return;
    if (pending) {
      refreshAgain = true;
      return;
    }
    pending = true;
    void (async () => {
      try {
        if ('id' in ref) {
          const result = await getDoc(ref, controller.signal);
          const revision = result.revision ?? '';
          if (!controller.signal.aborted && (revision !== previous || previousError)) {
            (onData as (value: DocumentSnapshot) => void)(result);
          }
          previous = revision;
        } else {
          const result = await getDocs(ref, controller.signal);
          const revision = result.docs.map(row => `${row.id}:${row.revision}`).join(',');
          if (!controller.signal.aborted && (revision !== previous || previousError)) {
            (onData as (value: QuerySnapshot) => void)(result);
          }
          previous = revision;
        }
        previousError = undefined;
      } catch (cause) {
        const error = cause instanceof Error ? cause : new Error('Could not read Valuto data.');
        if (!controller.signal.aborted && previousError !== error.message) onError?.(error);
        previousError = error.message;
      } finally {
        pending = false;
        if (refreshAgain) {
          refreshAgain = false;
          refresh();
        }
      }
    })();
  };

  const refreshOnReturn = () => { if (!document.hidden) refresh(); };
  watchers.add(refresh);
  const interval = setInterval(refreshOnReturn, 15_000);
  document.addEventListener('visibilitychange', refreshOnReturn);
  window.addEventListener('online', refreshOnReturn);
  refresh();
  return () => {
    controller.abort();
    clearInterval(interval);
    document.removeEventListener('visibilitychange', refreshOnReturn);
    window.removeEventListener('online', refreshOnReturn);
    watchers.delete(refresh);
  };
}
