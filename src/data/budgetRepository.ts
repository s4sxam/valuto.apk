import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  listV2,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  timestampMs,
  Unsubscribe,
  UpdateData,
  updateDoc,
  where,
  writeBatch,
} from '../supabase/documents';
import { handleDatabaseError, OperationType } from '../supabase/errors';
import {
  Category,
  Expense,
  FamilyGroup,
  FamilyJoinRequest,
  FamilyMemberProfile,
  PaymentMethod,
  PublicProfile,
  SpaceType,
  SplitParticipant,
} from '../types/models';
import { DEFAULT_CATEGORIES, MAX_EXPENSE_AMOUNT } from '../utils/constants';
import { assertValidAmount, validateAndReconcileSplit } from '../domain/money';
import {
  clampInt,
  clampStr,
  isValidRecordId,
  isValidUsername,
  MAX_YEAR,
  MIN_YEAR,
  normalizeMemberProfile,
  normalizeUsernameInput,
  sanitizeEpochMs,
  sanitizeRecordId,
  sanitizePhotoUrl,
} from '../utils/dataSanitizers';
import { generateId } from '../utils/formatters';
import {
  buildPersonalExpenseFromPayload,
  findPersonalExpenseOwnerById,
  mutatePersonalCollection,
  readPersonalCollection,
  subscribePersonalCollection,
} from './personalLocalStore';

function toEpochMs(value: unknown): number {
  return timestampMs(value) ?? Date.now();
}

function forwardSnapshotError(
  error: unknown,
  op: OperationType,
  path: string,
  onError?: (err: Error) => void
): void {
  try {
    handleDatabaseError(error, op, path);
  } catch (err) {
    if (onError && err instanceof Error) {
      onError(err);
    } else {
      throw err;
    }
  }
}

function mapMemberProfiles(
  raw: unknown
): Record<string, FamilyMemberProfile> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, FamilyMemberProfile> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const rec = v as Record<string, unknown>;
      const uname = normalizeUsernameInput(rec.username ?? '');
      out[k] = {
        name: typeof rec.name === 'string' && rec.name ? rec.name : 'Member',
        ...(isValidUsername(uname) ? { username: uname } : {}),
        emoji:
          typeof rec.emoji === 'string' && rec.emoji
            ? rec.emoji
            : 'avatar:family',
      };
    }
  }
  return out;
}

function mapFamily(id: string, data: Record<string, unknown>): FamilyGroup {
  const createdBy = typeof data.createdBy === 'string' ? data.createdBy : '';
  const members = Array.isArray(data.members)
    ? data.members.filter((m): m is string => typeof m === 'string')
    : [];
  const rawAdmins = Array.isArray(data.admins)
    ? data.admins.filter((a): a is string => typeof a === 'string')
    : [];
  const admins =
    rawAdmins.length > 0
      ? rawAdmins
      : createdBy && members.includes(createdBy)
      ? [createdBy]
      : members.length > 0
      ? [members[0]]
      : [];

  return {
    id: typeof data.id === 'string' ? data.id : id,
    name: typeof data.name === 'string' ? data.name : 'Family',
    createdBy,
    admins,
    members,
    memberProfiles: mapMemberProfiles(data.memberProfiles),
    monthlyBudget: typeof data.monthlyBudget === 'number' ? data.monthlyBudget : 0,
    createdAt: toEpochMs(data.createdAt),
  };
}

function mapJoinRequest(id: string, data: Record<string, unknown>): FamilyJoinRequest {
  const uname = normalizeUsernameInput(data.username ?? '');
  return {
    uid: typeof data.uid === 'string' ? data.uid : id,
    familyId: typeof data.familyId === 'string' ? data.familyId : '',
    name: typeof data.name === 'string' && data.name ? data.name : 'User',
    username: isValidUsername(uname) ? uname : '',
    emoji: typeof data.emoji === 'string' && data.emoji ? data.emoji : 'avatar:family',
    photoUrl: sanitizePhotoUrl(data.photoUrl),
    status: 'PENDING',
    createdAt: toEpochMs(data.createdAt),
  };
}

function mapExpense(id: string, data: Record<string, unknown>): Expense {
  const createdMs = toEpochMs(data.createdAt);
  const spentAt = timestampMs(data.spentAt);
  const spentMs = spentAt !== undefined && spentAt > 0 ? spentAt : createdMs;
  const pm = data.paymentMethod;
  const paymentMethod: PaymentMethod | undefined =
    pm === 'UPI' || pm === 'CASH' || pm === 'CARD' || pm === 'BANK'
      ? pm
      : undefined;
  return {
    id: typeof data.id === 'string' ? data.id : id,
    spaceType:
      data.spaceType === SpaceType.FAMILY ? SpaceType.FAMILY : SpaceType.PERSONAL,
    familyId: typeof data.familyId === 'string' ? data.familyId : '',
    userId: typeof data.userId === 'string' ? data.userId : '',
    userName: typeof data.userName === 'string' ? data.userName : 'Member',
    userEmoji: typeof data.userEmoji === 'string' ? data.userEmoji : 'avatar:family',
    categoryId: typeof data.categoryId === 'string' ? data.categoryId : '',
    categoryName: typeof data.categoryName === 'string' ? data.categoryName : '',
    categoryEmoji:
      typeof data.categoryEmoji === 'string' ? data.categoryEmoji : 'icon:tag',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    note: typeof data.note === 'string' ? data.note : '',
    month: typeof data.month === 'number' ? data.month : 1,
    year: typeof data.year === 'number' ? data.year : new Date().getFullYear(),
    date: spentMs,
    ...(paymentMethod ? { paymentMethod } : {}),
  };
}

export type RequestJoinOutcome =
  | { status: 'requested'; familyName: string; familyId: string }
  | { status: 'already_requested'; familyName: string; familyId: string }
  | { status: 'already_member'; family: FamilyGroup }
  | { status: 'not_found' }
  | { status: 'full' };

export interface NewExpenseInput {
  spaceType: SpaceType;
  familyId: string;
  userId: string;
  userName: string;
  userEmoji: string;
  categoryId: string;
  categoryName: string;
  categoryEmoji: string;
  amount: number;
  note: string;
  month: number;
  year: number;
  spentAt?: number;
  paymentMethod?: PaymentMethod;
}

export function buildExpenseWritePayload(
  input: NewExpenseInput,
  amountLabel = 'Expense amount'
): { id: string; payload: Record<string, unknown> } {
  const safeFamilyId =
    input.spaceType === SpaceType.FAMILY ? input.familyId.trim() : '';
  if (input.spaceType === SpaceType.FAMILY && !isValidRecordId(safeFamilyId)) {
    throw new Error('Join or create a family space before adding a family expense.');
  }

  const id = generateId();
  const nowYear = new Date().getFullYear();
  const safeAmount = assertValidAmount(input.amount, {
    min: 0.01,
    max: MAX_EXPENSE_AMOUNT,
    label: amountLabel,
  });
  const safeMonth = clampInt(input.month, 1, 12, 1);
  const safeYear = clampInt(input.year, MIN_YEAR, MAX_YEAR, nowYear);
  const safeCategoryId = sanitizeRecordId(input.categoryId, 'other');

  const payload: Record<string, unknown> = {
    id,
    spaceType: input.spaceType === SpaceType.FAMILY ? SpaceType.FAMILY : SpaceType.PERSONAL,
    familyId: safeFamilyId,
    userId: input.userId,
    userName: clampStr(input.userName, 100) || 'Member',
    userEmoji: clampStr(input.userEmoji, 16) || 'avatar:family',
    categoryId: safeCategoryId,
    categoryName: clampStr(input.categoryName, 30) || 'Other',
    categoryEmoji: clampStr(input.categoryEmoji, 16) || 'icon:tag',
    amount: safeAmount,
    note: clampStr(input.note, 100),
    month: safeMonth,
    year: safeYear,
    createdAt: serverTimestamp(),
  };
  if (typeof input.spentAt === 'number' && Number.isFinite(input.spentAt) && input.spentAt > 0) {
    payload.spentAt = sanitizeEpochMs(input.spentAt);
  }
  if (
    input.paymentMethod === 'UPI' ||
    input.paymentMethod === 'CASH' ||
    input.paymentMethod === 'CARD' ||
    input.paymentMethod === 'BANK'
  ) {
    payload.paymentMethod = input.paymentMethod;
  }
  return { id, payload };
}

export const budgetRepository = {
  // ─── FAMILY GROUP & RBAC ───────────────────────────────────────────────────

  async createFamily(
    creatorUid: string,
    familyName: string,
    budget: number,
    creatorProfile?: FamilyMemberProfile
  ): Promise<FamilyGroup> {
    const safeName = clampStr(familyName, 30);
    if (!safeName) {
      throw new Error('Please enter a family group name.');
    }
    const familyId = generateId();
    const safeBudget = assertValidAmount(budget, {
      min: 1,
      max: 10_000_000,
      label: 'Family monthly budget',
    });
    const memberProfiles: Record<string, FamilyMemberProfile> = creatorProfile
      ? { [creatorUid]: normalizeMemberProfile(creatorProfile) }
      : {};
    const batch = writeBatch();
    const familyRef = doc('families', familyId);
    const userRef = doc('users', creatorUid);

    batch.set(familyRef, {
      id: familyId,
      name: safeName,
      createdBy: creatorUid,
      admins: [creatorUid],
      members: [creatorUid],
      memberProfiles,
      monthlyBudget: safeBudget,
      createdAt: serverTimestamp(),
    });
    batch.update(userRef, { familyId, pendingFamilyId: '' });

    try {
      await batch.commit();
      return {
        id: familyId,
        name: safeName,
        createdBy: creatorUid,
        admins: [creatorUid],
        members: [creatorUid],
        memberProfiles,
        monthlyBudget: safeBudget,
        createdAt: Date.now(),
      };
    } catch (error) {
      handleDatabaseError(error, OperationType.WRITE, `families/${familyId}`);
    }
  },

  async requestJoinFamily(input: {
    uid: string;
    familyId: string;
    name: string;
    username: string;
    emoji: string;
    photoUrl: string;
  }): Promise<RequestJoinOutcome> {
    const trimmed = input.familyId.trim();
    if (!isValidRecordId(trimmed)) return { status: 'not_found' };

    const familyRef = doc('families', trimmed);
    const userRef = doc('users', input.uid);
    const reqRef = doc('families', trimmed, 'joinRequests', input.uid);

    try {
      const famSnap = await getDoc(familyRef);
      if (!famSnap.exists()) return { status: 'not_found' };

      const family = mapFamily(trimmed, famSnap.data());

      // If user is already approved/added by admin, re-link directly
      if (family.members.includes(input.uid)) {
        await updateDoc(userRef, { familyId: trimmed, pendingFamilyId: '' });
        return { status: 'already_member', family };
      }

      if (family.members.length >= 20) {
        return { status: 'full' };
      }

      const existingReq = await getDoc(reqRef).catch(() => null);
      if (existingReq?.exists()) {
        await updateDoc(userRef, { pendingFamilyId: trimmed });
        return { status: 'already_requested', familyName: family.name, familyId: trimmed };
      }

      const cleanUsername = normalizeUsernameInput(input.username);
      const batch = writeBatch();
      batch.set(reqRef, {
        uid: input.uid,
        familyId: trimmed,
        name: clampStr(input.name, 100) || 'Member',
        username: isValidUsername(cleanUsername) ? cleanUsername : '',
        emoji: clampStr(input.emoji, 16) || 'avatar:family',
        photoUrl: sanitizePhotoUrl(input.photoUrl),
        status: 'PENDING',
        createdAt: serverTimestamp(),
      });
      batch.update(userRef, { pendingFamilyId: trimmed });
      await batch.commit();

      return { status: 'requested', familyName: family.name, familyId: trimmed };
    } catch (error) {
      handleDatabaseError(error, OperationType.WRITE, `families/${trimmed}/joinRequests/${input.uid}`);
    }
  },

  async checkPendingJoinRequest(
    familyId: string,
    uid: string
  ): Promise<{ exists: boolean; familyName: string }> {
    const trimmed = familyId.trim();
    if (!isValidRecordId(trimmed) || !isValidRecordId(uid)) {
      return { exists: false, familyName: '' };
    }
    try {
      const [famSnap, reqSnap] = await Promise.all([
        getDoc(doc('families', trimmed)),
        getDoc(doc('families', trimmed, 'joinRequests', uid)),
      ]);
      return {
        exists: famSnap.exists() && reqSnap.exists(),
        familyName: famSnap.exists() ? String(famSnap.data()?.name || 'Family') : '',
      };
    } catch {
      return { exists: false, familyName: '' };
    }
  },

  async cancelJoinRequest(familyId: string, uid: string): Promise<void> {
    const trimmed = familyId.trim();
    if (!isValidRecordId(trimmed) || !isValidRecordId(uid)) return;
    try {
      const batch = writeBatch();
      batch.delete(doc('families', trimmed, 'joinRequests', uid));
      batch.update(doc('users', uid), { pendingFamilyId: '' });
      await batch.commit();
    } catch (error) {
      handleDatabaseError(error, OperationType.DELETE, `families/${trimmed}/joinRequests/${uid}`);
    }
  },

  subscribeJoinRequests(
    familyId: string,
    onData: (requests: FamilyJoinRequest[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!isValidRecordId(familyId)) {
      onData([]);
      return () => {};
    }
    const path = `families/${familyId}/joinRequests`;
    const q = query(collection('families', familyId, 'joinRequests'), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapJoinRequest(d.id, d.data()))
          .sort((a, b) => b.createdAt - a.createdAt);
        onData(list);
      },
      (error) => {
        forwardSnapshotError(error, OperationType.LIST, path, onError);
      }
    );
  },

  async approveJoinRequest(familyId: string, req: FamilyJoinRequest): Promise<void> {
    if (!isValidRecordId(familyId) || !isValidRecordId(req.uid)) return;
    const famRef = doc('families', familyId);
    const reqRef = doc('families', familyId, 'joinRequests', req.uid);
    try {
      await runTransaction(async (tx) => {
        const famSnap = await tx.get(famRef);
        if (!famSnap.exists()) throw new Error('Family group not found.');
        const fam = mapFamily(familyId, famSnap.data());
        if (fam.members.length >= 20 && !fam.members.includes(req.uid)) {
          throw new Error('Family group has reached the 20-member limit.');
        }

        if (!fam.members.includes(req.uid)) {
          const hasProfileEntry = Boolean(fam.memberProfiles?.[req.uid]);
          if (hasProfileEntry) {
            tx.update(famRef, { members: arrayUnion(req.uid) });
          } else {
            tx.update(famRef, {
              members: arrayUnion(req.uid),
              [`memberProfiles.${req.uid}`]: normalizeMemberProfile({
                name: req.name,
                username: req.username,
                emoji: req.emoji,
              }),
            });
          }
        }
        tx.delete(reqRef);
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message.includes('Family group not found') ||
          error.message.includes('20-member limit'))
      ) {
        throw error;
      }
      handleDatabaseError(error, OperationType.UPDATE, `families/${familyId}`);
    }
  },

  async rejectJoinRequest(familyId: string, requestUid: string): Promise<void> {
    if (!isValidRecordId(familyId) || !isValidRecordId(requestUid)) return;
    const path = `families/${familyId}/joinRequests/${requestUid}`;
    try {
      await deleteDoc(doc('families', familyId, 'joinRequests', requestUid));
    } catch (error) {
      handleDatabaseError(error, OperationType.DELETE, path);
    }
  },

  async addMemberDirectly(familyId: string, target: PublicProfile): Promise<'added' | 'already_member' | 'full'> {
    if (!isValidRecordId(familyId) || !isValidRecordId(target.uid)) {
      throw new Error('Invalid family or member ID.');
    }
    const famRef = doc('families', familyId);
    const reqRef = doc('families', familyId, 'joinRequests', target.uid);
    try {
      return await runTransaction(async (tx) => {
        const famSnap = await tx.get(famRef);
        if (!famSnap.exists()) throw new Error('Family group not found.');
        const fam = mapFamily(familyId, famSnap.data());
        if (fam.members.includes(target.uid)) {
          return 'already_member';
        }
        if (fam.members.length >= 20) {
          return 'full';
        }
        const reqSnap = await tx.get(reqRef);
        const hasProfileEntry = Boolean(fam.memberProfiles?.[target.uid]);
        if (hasProfileEntry) {
          tx.update(famRef, { members: arrayUnion(target.uid) });
        } else {
          tx.update(famRef, {
            members: arrayUnion(target.uid),
            [`memberProfiles.${target.uid}`]: normalizeMemberProfile({
              name: target.name,
              username: target.username,
              emoji: target.emoji,
            }),
          });
        }
        if (reqSnap.exists()) {
          tx.delete(reqRef);
        }
        return 'added';
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('Family group not found')) {
        throw error;
      }
      handleDatabaseError(error, OperationType.UPDATE, `families/${familyId}`);
    }
  },

  async updateFamilyAdmins(familyId: string, nextAdmins: string[]): Promise<void> {
    if (!isValidRecordId(familyId)) return;
    const uniqueAdmins = Array.from(
      new Set(nextAdmins.filter((u) => isValidRecordId(u)))
    ).slice(0, 20);
    if (uniqueAdmins.length === 0) {
      throw new Error('A family must keep at least one admin.');
    }
    const path = `families/${familyId}`;
    try {
      await updateDoc(doc('families', familyId), { admins: uniqueAdmins });
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  async removeMember(familyId: string, targetUid: string): Promise<void> {
    if (!isValidRecordId(familyId) || !isValidRecordId(targetUid)) return;
    const famRef = doc('families', familyId);
    const path = `families/${familyId}`;
    try {
      await runTransaction(async (tx) => {
        const snap = await tx.get(famRef);
        if (!snap.exists()) return;
        const fam = mapFamily(familyId, snap.data());
        if (!fam.members.includes(targetUid)) return;

        const nextMembers = fam.members.filter((m) => m !== targetUid);
        const nextAdmins = fam.admins.filter((a) => a !== targetUid);
        if (nextMembers.length > 0 && nextAdmins.length === 0) {
          throw new Error('Switch or assign another member as Admin before removing the last admin.');
        }

        const rawProfiles = snap.data()?.memberProfiles;
        const hasProfileEntry =
          typeof rawProfiles === 'object' &&
          rawProfiles !== null &&
          !Array.isArray(rawProfiles) &&
          targetUid in (rawProfiles as Record<string, unknown>);

        const patch: UpdateData<DocumentData> = {
          members: nextMembers,
          admins: nextAdmins,
        };
        if (hasProfileEntry) {
          patch[`memberProfiles.${targetUid}`] = deleteField();
        }
        tx.update(famRef, patch);
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('last admin')) {
        throw error;
      }
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  async renameFamily(familyId: string, name: string): Promise<void> {
    if (!isValidRecordId(familyId)) return;
    const path = `families/${familyId}`;
    const safeName = clampStr(name, 30);
    if (!safeName) {
      throw new Error('Family name cannot be empty.');
    }
    try {
      await updateDoc(doc('families', familyId), { name: safeName });
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  async syncMemberProfile(
    familyId: string,
    uid: string,
    profile: FamilyMemberProfile
  ): Promise<void> {
    if (!isValidRecordId(familyId) || !isValidRecordId(uid)) return;
    const path = `families/${familyId}`;
    const normalized = normalizeMemberProfile(profile);
    try {
      await updateDoc(doc('families', familyId), {
        [`memberProfiles.${uid}`]: normalized,
      });
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  async leaveFamily(uid: string, familyId: string): Promise<void> {
    if (!isValidRecordId(uid) || !isValidRecordId(familyId)) return;
    const path = `families/${familyId}`;
    const familyRef = doc('families', familyId);
    const userRef = doc('users', uid);
    try {
      await runTransaction(async (tx) => {
        const snap = await tx.get(familyRef);
        const data = snap.exists() ? snap.data() : null;
        const fam = data ? mapFamily(familyId, data) : null;

        if (fam) {
          const nextMembers = fam.members.filter((m) => m !== uid);
          const nextAdmins = fam.admins.filter((a) => a !== uid);
          if (nextMembers.length > 0 && nextAdmins.length === 0) {
            throw new Error(
              'You are the only Admin. Switch or promote another member to Admin before leaving.'
            );
          }

          const hasProfileEntry =
            typeof data?.memberProfiles === 'object' &&
            data?.memberProfiles !== null &&
            !Array.isArray(data?.memberProfiles) &&
            uid in (data.memberProfiles as Record<string, unknown>);

          const patch: UpdateData<DocumentData> = {
            members: arrayRemove(uid),
            admins: nextAdmins,
          };
          if (hasProfileEntry) {
            patch[`memberProfiles.${uid}`] = deleteField();
          }
          tx.update(familyRef, patch);
        }
        tx.update(userRef, { familyId: '', pendingFamilyId: '' });
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('only Admin')) {
        throw error;
      }
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  subscribeFamily(
    familyId: string,
    onData: (family: FamilyGroup | null) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!isValidRecordId(familyId)) {
      onData(null);
      return () => {};
    }
    const path = `families/${familyId}`;
    return onSnapshot(
      doc('families', familyId),
      (snap) => {
        onData(snap.exists() ? mapFamily(snap.id, snap.data()) : null);
      },
      (error) => {
        forwardSnapshotError(error, OperationType.GET, path, onError);
      }
    );
  },

  subscribeUserFamilies(
    uid: string,
    onData: (family: FamilyGroup | null) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!isValidRecordId(uid)) {
      onData(null);
      return () => {};
    }
    const path = 'families';
    const q = query(
      collection('families'),
      where('members', 'array-contains', uid),
      limit(1)
    );
    return onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          onData(null);
          return;
        }
        const first = snap.docs[0];
        onData(mapFamily(first.id, first.data()));
      },
      (error) => {
        forwardSnapshotError(error, OperationType.LIST, path, onError);
      }
    );
  },

  async updateFamilyBudget(familyId: string, budget: number): Promise<void> {
    if (!isValidRecordId(familyId)) return;
    const path = `families/${familyId}`;
    const safeBudget = assertValidAmount(budget, {
      min: 1,
      max: 10_000_000,
      label: 'Family monthly budget',
    });
    try {
      await updateDoc(doc('families', familyId), {
        monthlyBudget: safeBudget,
      });
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  // ─── PERSONAL BUDGET (USER LOCAL STORAGE) ────────────────────────────────

  async setPersonalBudget(
    uid: string,
    month: number,
    year: number,
    amount: number
  ): Promise<void> {
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    const id = `${uid}_${safeMonth}_${safeYear}`;
    const safeAmount = assertValidAmount(amount, {
      min: 1,
      max: 10_000_000,
      label: 'Monthly budget',
    });

    mutatePersonalCollection(uid, 'budgets', (current) => {
      const nextEntry = {
        id,
        ownerId: uid,
        month: safeMonth,
        year: safeYear,
        amount: safeAmount,
      };
      const exists = current.some((b) => b.id === id);
      return exists
        ? current.map((b) => (b.id === id ? nextEntry : b))
        : [...current, nextEntry];
    });
  },

  subscribePersonalBudget(
    uid: string,
    month: number,
    year: number,
    onData: (amount: number) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    const id = `${uid}_${safeMonth}_${safeYear}`;
    return subscribePersonalCollection(
      uid,
      'budgets',
      (items) => {
        const match = items.find(
          (b) => b.id === id || (b.month === safeMonth && b.year === safeYear)
        );
        onData(typeof match?.amount === 'number' ? match.amount : 0);
      },
      onError
    );
  },

  // ─── CATEGORIES (USER LOCAL STORAGE) ─────────────────────────────────────

  subscribeUserCategories(
    uid: string,
    onData: (categories: Category[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    return subscribePersonalCollection(
      uid,
      'categories',
      (custom) => {
        onData([...DEFAULT_CATEGORIES, ...custom]);
      },
      onError
    );
  },

  async addCustomCategory(
    uid: string,
    name: string,
    emoji: string
  ): Promise<Category> {
    const safeName = clampStr(name, 20);
    if (!safeName) {
      throw new Error('Category name is required.');
    }
    const id = generateId();
    const cat: Category = {
      id,
      name: safeName,
      emoji: clampStr(emoji, 16) || 'icon:tag',
      colorHex: '#78C552',
      isDefault: false,
    };
    mutatePersonalCollection(uid, 'categories', (current) => [...current, cat]);
    return cat;
  },

  async deleteCustomCategory(uid: string, categoryId: string): Promise<void> {
    if (!isValidRecordId(categoryId)) return;
    mutatePersonalCollection(uid, 'categories', (current) =>
      current.filter((c) => c.id !== categoryId)
    );
  },

  // ─── EXPENSES (PERSONAL -> LOCAL STORAGE, FAMILY -> SUPABASE) ──────────────

  async addExpense(input: NewExpenseInput): Promise<void> {
    const { id, payload } = buildExpenseWritePayload(input);
    if (input.spaceType === SpaceType.PERSONAL) {
      const expense = buildPersonalExpenseFromPayload(id, payload);
      mutatePersonalCollection(input.userId, 'expenses', (current) => [
        expense,
        ...current,
      ]);
      return;
    }
    const path = `expenses/${id}`;
    try {
      await setDoc(doc('expenses', id), payload);
    } catch (error) {
      handleDatabaseError(error, OperationType.CREATE, path);
    }
  },

  async addExpenseWithSplit(
    uid: string,
    expenseInput: NewExpenseInput,
    splitInput: {
      title: string;
      totalAmount: number;
      paidBy: string;
      participants: SplitParticipant[];
    }
  ): Promise<void> {
    const { id: expenseId, payload: expensePayload } =
      buildExpenseWritePayload(expenseInput);
    const safeTotal = assertValidAmount(splitInput.totalAmount, {
      min: 0.01,
      max: 10_000_000,
      label: 'Split total',
    });
    const safeParticipants = validateAndReconcileSplit(
      safeTotal,
      splitInput.participants,
      'INR'
    );
    const splitId = generateId();
    const splitRecord = {
      id: splitId,
      title: clampStr(splitInput.title, 40) || 'Split Bill',
      totalAmount: safeTotal,
      paidBy: clampStr(splitInput.paidBy, 30) || 'You',
      participants: safeParticipants,
      createdAt: Date.now(),
    };

    if (expenseInput.spaceType === SpaceType.FAMILY) {
      try {
        await setDoc(doc('expenses', expenseId), expensePayload);
      } catch (error) {
        handleDatabaseError(error, OperationType.WRITE, `expenses/${expenseId}`);
      }
      mutatePersonalCollection(uid, 'splits', (current) => [splitRecord, ...current]);
      return;
    }

    const personalExpense = buildPersonalExpenseFromPayload(expenseId, expensePayload);
    mutatePersonalCollection(uid, 'expenses', (current) => [
      personalExpense,
      ...current,
    ]);
    mutatePersonalCollection(uid, 'splits', (current) => [splitRecord, ...current]);
  },

  async addExpensesBatch(items: readonly NewExpenseInput[]): Promise<void> {
    if (items.length === 0) return;
    if (items.length > 50) {
      throw new Error('Cannot save more than 50 split lines in a single batch.');
    }

    const personalByUid = new Map<string, Expense[]>();
    const familyPayloads: { id: string; payload: Record<string, unknown> }[] = [];

    for (const input of items) {
      const { id, payload } = buildExpenseWritePayload(input, 'Split expense amount');
      if (input.spaceType === SpaceType.PERSONAL) {
        const exp = buildPersonalExpenseFromPayload(id, payload);
        const list = personalByUid.get(input.userId) ?? [];
        list.push(exp);
        personalByUid.set(input.userId, list);
      } else {
        familyPayloads.push({ id, payload });
      }
    }

    if (familyPayloads.length > 0) {
      const batch = writeBatch();
      for (const { id, payload } of familyPayloads) {
        batch.set(doc('expenses', id), payload);
      }
      try {
        await batch.commit();
      } catch (error) {
        handleDatabaseError(error, OperationType.WRITE, 'expenses');
      }
    }

    for (const [uid, additions] of personalByUid.entries()) {
      mutatePersonalCollection(uid, 'expenses', (current) => [
        ...additions,
        ...current,
      ]);
    }
  },

  async updateExpense(
    id: string,
    patch: {
      categoryId: string;
      categoryName: string;
      categoryEmoji: string;
      amount: number;
      note: string;
      month: number;
      year: number;
      spentAt: number;
      paymentMethod?: PaymentMethod;
    },
    targetHint?: { spaceType?: SpaceType; uid?: string }
  ): Promise<void> {
    if (!isValidRecordId(id)) return;
    const safeAmount = assertValidAmount(patch.amount, {
      min: 0.01,
      max: MAX_EXPENSE_AMOUNT,
      label: 'Expense amount',
    });
    const safeMonth = clampInt(patch.month, 1, 12, 1);
    const safeYear = clampInt(patch.year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    const validPaymentMethod: PaymentMethod | undefined =
      patch.paymentMethod === 'UPI' ||
      patch.paymentMethod === 'CASH' ||
      patch.paymentMethod === 'CARD' ||
      patch.paymentMethod === 'BANK'
        ? patch.paymentMethod
        : undefined;
    const safeSpentAt = sanitizeEpochMs(patch.spentAt);
    const data = {
      categoryId: sanitizeRecordId(patch.categoryId, 'other'),
      categoryName: clampStr(patch.categoryName, 30) || 'Other',
      categoryEmoji: clampStr(patch.categoryEmoji, 16) || 'icon:tag',
      amount: safeAmount,
      note: clampStr(patch.note, 100),
      month: safeMonth,
      year: safeYear,
      spentAt: safeSpentAt,
      ...(validPaymentMethod ? { paymentMethod: validPaymentMethod } : {}),
    };

    const localUid =
      targetHint?.spaceType === SpaceType.PERSONAL && targetHint.uid
        ? targetHint.uid
        : targetHint?.spaceType === SpaceType.FAMILY
        ? null
        : findPersonalExpenseOwnerById(id)?.uid ?? null;

    if (localUid) {
      mutatePersonalCollection(localUid, 'expenses', (current) =>
        current.map((item) => {
          if (item.id !== id) return item;
          const next: Expense = {
            ...item,
            categoryId: data.categoryId,
            categoryName: data.categoryName,
            categoryEmoji: data.categoryEmoji,
            amount: data.amount,
            note: data.note,
            month: data.month,
            year: data.year,
            date: data.spentAt,
          };
          if (validPaymentMethod) {
            next.paymentMethod = validPaymentMethod;
          }
          return next;
        })
      );
      return;
    }

    const path = `expenses/${id}`;
    try {
      await updateDoc(doc('expenses', id), data);
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  async deleteExpense(
    id: string,
    targetHint?: { spaceType?: SpaceType; uid?: string }
  ): Promise<void> {
    if (!isValidRecordId(id)) return;
    const localUid =
      targetHint?.spaceType === SpaceType.PERSONAL && targetHint.uid
        ? targetHint.uid
        : targetHint?.spaceType === SpaceType.FAMILY
        ? null
        : findPersonalExpenseOwnerById(id)?.uid ?? null;

    if (localUid) {
      mutatePersonalCollection(localUid, 'expenses', (current) =>
        current.filter((item) => item.id !== id)
      );
      return;
    }

    const path = `expenses/${id}`;
    try {
      await deleteDoc(doc('expenses', id));
    } catch (error) {
      handleDatabaseError(error, OperationType.DELETE, path);
    }
  },

  async fetchExpensesForMonth(
    spaceType: SpaceType,
    ownerOrFamilyId: string,
    month: number,
    year: number
  ): Promise<Expense[]> {
    if (!isValidRecordId(ownerOrFamilyId)) return [];
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());

    if (spaceType === SpaceType.PERSONAL) {
      return readPersonalCollection(ownerOrFamilyId, 'expenses')
        .filter((e) => e.month === safeMonth && e.year === safeYear)
        .sort((a, b) => b.date - a.date);
    }

    const path = 'expenses';
    const q = query(
      collection(path),
      where('familyId', '==', ownerOrFamilyId),
      listV2({ spaceType, month: safeMonth, year: safeYear }),
      limit(1000)
    );
    try {
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => mapExpense(d.id, d.data()))
        .sort((a, b) => b.date - a.date);
    } catch (error) {
      handleDatabaseError(error, OperationType.LIST, path);
    }
  },

  async fetchPersonalBudget(
    uid: string,
    month: number,
    year: number
  ): Promise<number> {
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    const id = `${uid}_${safeMonth}_${safeYear}`;
    const items = readPersonalCollection(uid, 'budgets');
    const found = items.find(
      (b) => b.id === id || (b.month === safeMonth && b.year === safeYear)
    );
    return typeof found?.amount === 'number' ? found.amount : 0;
  },

  async fetchAllExpenses(
    spaceType: SpaceType,
    ownerOrFamilyId: string
  ): Promise<Expense[]> {
    if (!isValidRecordId(ownerOrFamilyId)) return [];

    if (spaceType === SpaceType.PERSONAL) {
      return readPersonalCollection(ownerOrFamilyId, 'expenses').sort(
        (a, b) => b.date - a.date
      );
    }

    const path = 'expenses';
    const filter = where('familyId', '==', ownerOrFamilyId);
    const PAGE_SIZE = 1000;
    const collected: Expense[] = [];
    let afterId: string | undefined;
    try {
      for (let page = 0; page < 50; page++) {
        const q = query(
          collection(path),
          filter,
          listV2({ spaceType, ...(afterId ? { afterId } : {}) }),
          limit(PAGE_SIZE)
        );
        const snap = await getDocs(q);
        for (const d of snap.docs) {
          collected.push(mapExpense(d.id, d.data()));
        }
        if (snap.docs.length < PAGE_SIZE) break;
        afterId = snap.docs[snap.docs.length - 1].id;
      }
      return collected.sort((a, b) => b.date - a.date);
    } catch (error) {
      handleDatabaseError(error, OperationType.LIST, path);
    }
  },

  async fetchExpensesForRange(
    spaceType: SpaceType,
    ownerOrFamilyId: string,
    fromMs: number,
    toMs: number
  ): Promise<Expense[]> {
    const all = await this.fetchAllExpenses(spaceType, ownerOrFamilyId);
    return all.filter((e) => e.date >= fromMs && e.date <= toMs);
  },

  subscribePersonalExpenses(
    uid: string,
    month: number,
    year: number,
    onData: (expenses: Expense[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!isValidRecordId(uid)) {
      onData([]);
      return () => {};
    }
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    return subscribePersonalCollection(
      uid,
      'expenses',
      (all) => {
        const list = all
          .filter((e) => e.month === safeMonth && e.year === safeYear)
          .sort((a, b) => b.date - a.date);
        onData(list);
      },
      onError
    );
  },

  subscribeFamilyExpenses(
    familyId: string,
    month: number,
    year: number,
    onData: (expenses: Expense[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!isValidRecordId(familyId)) {
      onData([]);
      return () => {};
    }
    const path = 'expenses';
    const safeMonth = clampInt(month, 1, 12, 1);
    const safeYear = clampInt(year, MIN_YEAR, MAX_YEAR, new Date().getFullYear());
    const q = query(
      collection(path),
      where('familyId', '==', familyId),
      listV2({ spaceType: SpaceType.FAMILY, month: safeMonth, year: safeYear }),
      limit(1000)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => mapExpense(d.id, d.data()))
          .sort((a, b) => b.date - a.date);
        onData(list);
      },
      (error) => {
        forwardSnapshotError(error, OperationType.LIST, path, onError);
      }
    );
  },
};
