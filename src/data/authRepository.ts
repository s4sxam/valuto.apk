import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import { PublicProfile, UserProfile } from '../types/models';
import {
  clampStr,
  isValidFirestoreId,
  isValidUsername,
  normalizeUsernameInput,
  sanitizePhotoUrl,
} from '../utils/firestoreSanitizers';
import { isNativeApp } from '../utils/nativeApp';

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
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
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

export type GoogleSignInOutcome =
  | { status: 'success'; user: User }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

// Deduplicate concurrent ensureUserProfile calls triggered by signInWithPopup + onAuthStateChanged
const inFlightProfileEnsures = new Map<string, Promise<UserProfile>>();

export const authRepository = {
  async signInWithGoogle(): Promise<GoogleSignInOutcome> {
    let stage: 'native-google' | 'firebase-auth' | 'profile-sync' = isNativeApp()
      ? 'native-google'
      : 'firebase-auth';
    try {
      let user: User;
      if (isNativeApp()) {
        const nativeResult = await FirebaseAuthentication.signInWithGoogle();
        const idToken = nativeResult.credential?.idToken;
        if (!idToken) {
          return {
            status: 'error',
            message:
              'Google Sign-In did not return a token. Ensure com.vaulto.budget and the APK SHA-1 fingerprint are registered in Firebase Console.',
          };
        }
        stage = 'firebase-auth';
        const credential = GoogleAuthProvider.credential(idToken);
        const result = await signInWithCredential(auth, credential);
        user = result.user;
      } else {
        const result = await signInWithPopup(auth, googleProvider);
        user = result.user;
      }
      stage = 'profile-sync';
      await this.ensureUserProfile(user);
      return { status: 'success', user };
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      const rawMessage =
        error instanceof Error ? error.message : String(error ?? '');
      const isReauthFailure = /Account reauth failed|\[16\]/i.test(rawMessage);
      const isUserCancel =
        !isReauthFailure &&
        (code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request' ||
          code === 'SIGN_IN_CANCELED' ||
          /Cancelled by user|activity is cancelled by the user|The user canceled the sign-in flow/i.test(
            rawMessage
          ) ||
          (!isNativeApp() && /cancel(l)?ed/i.test(rawMessage)));
      if (isUserCancel) {
        return { status: 'cancelled' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          status: 'error',
          message: 'Pop-up was blocked by your browser. Please allow pop-ups and try again.',
        };
      }
      if (code === 'auth/unauthorized-domain') {
        return {
          status: 'error',
          message: 'This domain is not authorized for Google Sign-In in Firebase Console.',
        };
      }
      if (
        isNativeApp() &&
        stage === 'native-google' &&
        (code === 'CREDENTIAL_NOT_AVAILABLE' ||
          isReauthFailure ||
          /NoCredentialException|No credentials available|10:|DEVELOPER_ERROR|12500|28434|28444|Cannot find a matching credential|caller is not authorized|misconfigured/i.test(
            rawMessage
          ))
      ) {
        const detail = [code, rawMessage].filter(Boolean).join(': ').slice(0, 140);
        return {
          status: 'error',
          message: `Android Google Sign-In needs Firebase setup: add package com.vaulto.budget with this APK's SHA-1 fingerprint and google-services.json. (${detail || 'config error'})`,
        };
      }
      if (code === 'auth/network-request-failed') {
        return {
          status: 'error',
          message: 'Could not reach Google/Firebase Auth servers. Please check your connection and try again.',
        };
      }
      if (error instanceof Error && error.message.includes('verify your email')) {
        return {
          status: 'error',
          message: error.message,
        };
      }
      console.error(`Google Sign-In failed at ${stage}:`, error);
      if (isNativeApp()) {
        const detail = [code, rawMessage].filter(Boolean).join(': ').slice(0, 140);
        return {
          status: 'error',
          message: `Sign-in failed (${stage})${detail ? `: ${detail}` : '. Please try again.'}`,
        };
      }
      return {
        status: 'error',
        message: 'Sign-in failed. Please try again.',
      };
    }
  },

  async ensureUserProfile(user: User): Promise<UserProfile> {
    const existingPromise = inFlightProfileEnsures.get(user.uid);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async (): Promise<UserProfile> => {
      const path = `users/${user.uid}`;
      const ref = doc(db, 'users', user.uid);
      const displayName = clampStr(user.displayName || 'Family Member', 100) || 'Family Member';
      const email = clampStr(user.email || '', 200);
      const googlePhotoUrl = sanitizePhotoUrl(user.photoURL || '');

      try {
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          if (!user.emailVerified) {
            throw new Error(
              'Please verify your email address with Google before creating a Vaulto profile.'
            );
          }
          const emoji = pickAvatarKey(displayName);
          await setDoc(ref, {
            uid: user.uid,
            name: displayName,
            username: '',
            email,
            photoUrl: googlePhotoUrl,
            familyId: '',
            pendingFamilyId: '',
            emoji,
            profileCompleted: false,
            createdAt: serverTimestamp(),
          });
          return {
            uid: user.uid,
            name: displayName,
            username: '',
            email,
            photoUrl: googlePhotoUrl,
            familyId: '',
            pendingFamilyId: '',
            emoji,
            profileCompleted: false,
            createdAt: Date.now(),
          };
        }

        const existing = mapUserProfile(user.uid, snap.data());
        // Preserve custom name, username, avatar, photoUrl, and familyId across re-logins!
        // Only sync email if Google email changed.
        if (user.emailVerified && email && existing.email !== email) {
          await updateDoc(ref, { email });
          return { ...existing, email };
        }
        return existing;
      } catch (error) {
        if (error instanceof Error && error.message.includes('verify your email')) {
          throw error;
        }
        handleFirestoreError(error, OperationType.WRITE, path);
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
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) return null;
      return mapUserProfile(uid, snap.data());
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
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
      const snap = await getDoc(doc(db, 'usernames', normalized));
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
      handleFirestoreError(error, OperationType.GET, path);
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

    const newUsernameRef = doc(db, 'usernames', cleanUsername);
    const oldUsernameRef =
      isValidUsername(prevUsername) && prevUsername !== cleanUsername
        ? doc(db, 'usernames', prevUsername)
        : null;
    const publicRef = doc(db, 'publicProfiles', input.uid);
    const userRef = doc(db, 'users', input.uid);

    try {
      await runTransaction(db, async (tx) => {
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
      handleFirestoreError(error, OperationType.WRITE, `users/${input.uid}`);
    }
  },

  async syncFamilyLink(
    uid: string,
    patch: { familyId?: string; pendingFamilyId?: string }
  ): Promise<void> {
    if (!isValidFirestoreId(uid)) return;
    const payload: Record<string, string> = {};
    if (patch.familyId !== undefined) payload.familyId = patch.familyId;
    if (patch.pendingFamilyId !== undefined) payload.pendingFamilyId = patch.pendingFamilyId;
    if (Object.keys(payload).length === 0) return;

    const path = `users/${uid}`;
    try {
      await updateDoc(doc(db, 'users', uid), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async lookupUserByIdentifier(identifier: string): Promise<PublicProfile | null> {
    const raw = identifier.trim();
    if (!raw) return null;
    const cleanUsername = normalizeUsernameInput(raw);

    if (isValidUsername(cleanUsername)) {
      try {
        const unameSnap = await getDoc(doc(db, 'usernames', cleanUsername));
        if (unameSnap.exists()) {
          const unameData = unameSnap.data();
          const targetUid = typeof unameData.uid === 'string' ? unameData.uid : '';
          if (isValidFirestoreId(targetUid)) {
            const pubSnap = await getDoc(doc(db, 'publicProfiles', targetUid));
            if (pubSnap.exists()) {
              return mapPublicProfile(targetUid, pubSnap.data());
            }
            return mapPublicProfile(targetUid, unameData);
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `usernames/${cleanUsername}`);
      }
    }

    if (isValidFirestoreId(raw)) {
      try {
        const pubSnap = await getDoc(doc(db, 'publicProfiles', raw));
        if (pubSnap.exists()) {
          return mapPublicProfile(raw, pubSnap.data());
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `publicProfiles/${raw}`);
      }
    }

    return null;
  },

  async getPublicProfiles(uids: string[]): Promise<Record<string, PublicProfile>> {
    const validUids = Array.from(new Set(uids.filter((u) => isValidFirestoreId(u)))).slice(0, 20);
    if (validUids.length === 0) return {};

    const results = await Promise.allSettled(
      validUids.map(async (uid) => {
        const snap = await getDoc(doc(db, 'publicProfiles', uid));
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
      await updateDoc(doc(db, 'users', uid), { emoji: safeEmoji });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async signOut(): Promise<void> {
    if (isNativeApp()) {
      try {
        await FirebaseAuthentication.signOut();
      } catch {
        // ignore native sign-out error and still clear web auth state
      }
    }
    await firebaseSignOut(auth);
  },
};
