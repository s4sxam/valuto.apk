import { beginGoogleSignIn, endSession, type AuthUser } from '../supabase/auth';
export type { GoogleSignInOutcome } from '../supabase/auth';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  timestampMs,
  updateDoc,
} from '../supabase/documents';
import { handleDatabaseError, OperationType } from '../supabase/errors';
import { PublicProfile, UserProfile } from '../types/models';
import {
  clampStr,
  isValidRecordId,
  isValidUsername,
  normalizeUsernameInput,
  sanitizePhotoUrl,
} from '../utils/dataSanitizers';

const PROFILE_AVATARS = [
  'avatar:father',
  'avatar:mother',
  'avatar:brother',
  'avatar:sister',
  'avatar:son',
  'avatar:daughter',
];

function pickAvatarKey(name: string): string {
  return PROFILE_AVATARS[name.length % PROFILE_AVATARS.length];
}

function toEpochMs(value: unknown): number {
  return timestampMs(value) ?? Date.now();
}

export function mapUserProfile(uid: string, data: Record<string, unknown>): UserProfile {
  const username = normalizeUsernameInput(data.username ?? '');
  return {
    uid: typeof data.uid === 'string' ? data.uid : uid,
    name: typeof data.name === 'string' && data.name ? data.name : 'Family Member',
    username: isValidUsername(username) ? username : '',
    email: typeof data.email === 'string' ? data.email : '',
    photoUrl: sanitizePhotoUrl(data.photoUrl),
    familyId: typeof data.familyId === 'string' ? data.familyId : '',
    pendingFamilyId: typeof data.pendingFamilyId === 'string' ? data.pendingFamilyId : '',
    emoji: typeof data.emoji === 'string' && data.emoji ? data.emoji : 'avatar:father',
    profileCompleted: Boolean(data.profileCompleted) && isValidUsername(username),
    createdAt: toEpochMs(data.createdAt),
  };
}

function mapPublicProfile(uid: string, data: Record<string, unknown>): PublicProfile {
  const username = normalizeUsernameInput(data.username ?? '');
  return {
    uid: typeof data.uid === 'string' ? data.uid : uid,
    name: typeof data.name === 'string' && data.name ? data.name : 'Member',
    username: isValidUsername(username) ? username : '',
    emoji: typeof data.emoji === 'string' && data.emoji ? data.emoji : 'avatar:family',
    photoUrl: sanitizePhotoUrl(data.photoUrl),
    updatedAt: toEpochMs(data.updatedAt ?? data.createdAt),
  };
}

const inFlightProfileEnsures = new Map<string, Promise<UserProfile>>();

export const authRepository = {
  signInWithGoogle: beginGoogleSignIn,

  async ensureUserProfile(user: AuthUser): Promise<UserProfile> {
    const existingPromise = inFlightProfileEnsures.get(user.uid);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async (): Promise<UserProfile> => {
      const path = `users/${user.uid}`;
      const ref = doc('users', user.uid);
      const displayName = clampStr(user.displayName || 'Family Member', 100) || 'Family Member';
      const email = clampStr(user.email || '', 200);
      const googlePhotoUrl = sanitizePhotoUrl(user.photoURL || '');

      try {
        await runTransaction(async (transaction) => {
          const current = await transaction.get(ref);
          if (current.exists()) {
            if (user.emailVerified && email && current.data().email !== email) {
              transaction.update(ref, { email });
            }
            return;
          }
          if (!user.emailVerified) {
            throw new Error('Please verify your email address with Google before creating a Valuto profile.');
          }
          transaction.set(ref, {
            uid: user.uid,
            name: displayName,
            username: '',
            email,
            photoUrl: googlePhotoUrl,
            familyId: '',
            pendingFamilyId: '',
            emoji: pickAvatarKey(displayName),
            profileCompleted: false,
            createdAt: serverTimestamp(),
          });
        });
        const saved = await getDoc(ref);
        if (!saved.exists()) throw new Error('Valuto could not load your profile. Please try again.');
        return mapUserProfile(user.uid, saved.data());
      } catch (error) {
        if (error instanceof Error && error.message.includes('verify your email')) {
          throw error;
        }
        handleDatabaseError(error, OperationType.WRITE, path);
      }
    })();

    inFlightProfileEnsures.set(user.uid, promise);
    try {
      return await promise;
    } finally {
      inFlightProfileEnsures.delete(user.uid);
    }
  },

  async getUserProfile(uid: string): Promise<UserProfile | null> {
    const path = `users/${uid}`;
    try {
      const snap = await getDoc(doc('users', uid));
      if (!snap.exists()) return null;
      return mapUserProfile(uid, snap.data());
    } catch (error) {
      handleDatabaseError(error, OperationType.GET, path);
    }
  },

  async checkUsernameAvailable(
    rawUsername: string,
    currentUid?: string
  ): Promise<{ valid: boolean; normalized: string; available: boolean }> {
    const normalized = normalizeUsernameInput(rawUsername);
    if (!isValidUsername(normalized)) {
      return { valid: false, normalized, available: false };
    }
    const path = `usernames/${normalized}`;
    try {
      const snap = await getDoc(doc('usernames', normalized));
      if (!snap.exists()) {
        return { valid: true, normalized, available: true };
      }
      const ownerUid = snap.data()?.uid;
      return {
        valid: true,
        normalized,
        available: Boolean(currentUid && ownerUid === currentUid),
      };
    } catch (error) {
      handleDatabaseError(error, OperationType.GET, path);
    }
  },

  async saveUserProfileSetup(input: {
    uid: string;
    name: string;
    username: string;
    emoji: string;
    photoUrl: string;
    previousUsername?: string;
  }): Promise<{
    name: string;
    username: string;
    emoji: string;
    photoUrl: string;
    profileCompleted: true;
  }> {
    const safeName = clampStr(input.name, 100);
    if (!safeName) {
      throw new Error('Please enter your display name.');
    }
    const cleanUsername = normalizeUsernameInput(input.username);
    if (!isValidUsername(cleanUsername)) {
      throw new Error(
        'Username must be 3–20 characters using lowercase letters, numbers, or underscores.'
      );
    }
    const prevUsername = normalizeUsernameInput(input.previousUsername ?? '');
    const safeEmoji = clampStr(input.emoji, 16) || 'avatar:father';
    const safePhoto = sanitizePhotoUrl(input.photoUrl);

    const newUsernameRef = doc('usernames', cleanUsername);
    const oldUsernameRef =
      isValidUsername(prevUsername) && prevUsername !== cleanUsername
        ? doc('usernames', prevUsername)
        : null;
    const publicRef = doc('publicProfiles', input.uid);
    const userRef = doc('users', input.uid);

    try {
      await runTransaction(async (tx) => {
        const newSnap = await tx.get(newUsernameRef);
        const oldSnap = oldUsernameRef ? await tx.get(oldUsernameRef) : null;
        const publicSnap = await tx.get(publicRef);

        if (newSnap.exists() && newSnap.data()?.uid !== input.uid) {
          throw new Error('USERNAME_TAKEN');
        }

        if (oldUsernameRef && oldSnap?.exists() && oldSnap.data()?.uid === input.uid) {
          tx.delete(oldUsernameRef);
        }

        if (!newSnap.exists()) {
          tx.set(newUsernameRef, {
            username: cleanUsername,
            uid: input.uid,
            name: safeName,
            emoji: safeEmoji,
            photoUrl: safePhoto,
            createdAt: serverTimestamp(),
          });
        }

        if (publicSnap.exists()) {
          tx.update(publicRef, {
            name: safeName,
            username: cleanUsername,
            emoji: safeEmoji,
            photoUrl: safePhoto,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(publicRef, {
            uid: input.uid,
            name: safeName,
            username: cleanUsername,
            emoji: safeEmoji,
            photoUrl: safePhoto,
            updatedAt: serverTimestamp(),
          });
        }

        tx.update(userRef, {
          name: safeName,
          username: cleanUsername,
          emoji: safeEmoji,
          photoUrl: safePhoto,
          profileCompleted: true,
        });
      });

      return {
        name: safeName,
        username: cleanUsername,
        emoji: safeEmoji,
        photoUrl: safePhoto,
        profileCompleted: true,
      };
    } catch (error) {
      if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
        throw new Error('That username is already taken. Please pick a different one.');
      }
      handleDatabaseError(error, OperationType.WRITE, `users/${input.uid}`);
    }
  },

  async syncFamilyLink(
    uid: string,
    patch: { familyId?: string; pendingFamilyId?: string }
  ): Promise<void> {
    if (!isValidRecordId(uid)) return;
    const payload: Record<string, string> = {};
    if (patch.familyId !== undefined) payload.familyId = patch.familyId;
    if (patch.pendingFamilyId !== undefined) payload.pendingFamilyId = patch.pendingFamilyId;
    if (Object.keys(payload).length === 0) return;

    const path = `users/${uid}`;
    try {
      await updateDoc(doc('users', uid), payload);
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  async lookupUserByIdentifier(identifier: string): Promise<PublicProfile | null> {
    const raw = identifier.trim();
    if (!raw) return null;
    const cleanUsername = normalizeUsernameInput(raw);

    if (isValidUsername(cleanUsername)) {
      try {
        const unameSnap = await getDoc(doc('usernames', cleanUsername));
        if (unameSnap.exists()) {
          const unameData = unameSnap.data();
          const targetUid = typeof unameData.uid === 'string' ? unameData.uid : '';
          if (isValidRecordId(targetUid)) {
            const pubSnap = await getDoc(doc('publicProfiles', targetUid));
            if (pubSnap.exists()) {
              return mapPublicProfile(targetUid, pubSnap.data());
            }
            return mapPublicProfile(targetUid, unameData);
          }
        }
      } catch (error) {
        handleDatabaseError(error, OperationType.GET, `usernames/${cleanUsername}`);
      }
    }

    if (isValidRecordId(raw)) {
      try {
        const pubSnap = await getDoc(doc('publicProfiles', raw));
        if (pubSnap.exists()) {
          return mapPublicProfile(raw, pubSnap.data());
        }
      } catch (error) {
        handleDatabaseError(error, OperationType.GET, `publicProfiles/${raw}`);
      }
    }

    return null;
  },

  async getPublicProfiles(uids: string[]): Promise<Record<string, PublicProfile>> {
    const validUids = Array.from(new Set(uids.filter((u) => isValidRecordId(u)))).slice(0, 20);
    if (validUids.length === 0) return {};

    const results = await Promise.allSettled(
      validUids.map(async (uid) => {
        const snap = await getDoc(doc('publicProfiles', uid));
        return snap.exists() ? mapPublicProfile(uid, snap.data()) : null;
      })
    );

    const out: Record<string, PublicProfile> = {};
    for (const res of results) {
      if (res.status === 'fulfilled' && res.value) {
        out[res.value.uid] = res.value;
      }
    }
    return out;
  },

  async updateEmoji(uid: string, emoji: string): Promise<void> {
    const path = `users/${uid}`;
    const safeEmoji = clampStr(emoji, 16) || 'avatar:father';
    try {
      await updateDoc(doc('users', uid), { emoji: safeEmoji });
    } catch (error) {
      handleDatabaseError(error, OperationType.UPDATE, path);
    }
  },

  signOut: endSession,
};
