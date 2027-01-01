import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import type { User } from '@supabase/supabase-js';
import { isNativeApp } from '../utils/nativeApp';
import { googleSignInEnabled, requireSupabase, supabase } from './client';

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}

export type GoogleSignInOutcome =
  | { status: 'pending' }
  | { status: 'success' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export const NATIVE_CALLBACK = 'com.vaulto.budget://auth/callback';
const ATTEMPT_KEY = 'valuto-google-auth-started';
const ATTEMPT_MAX_AGE = 15 * 60_000;
const callbackErrors = new Set<(message: string) => void>();
const CALLBACK_ERROR = 'Google sign-in could not finish. Please try again.';
let initialized: Promise<void> | undefined;
let latestCallbackError: string | undefined;
let callbackInProgress: Promise<void> | undefined;

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function toAuthUser(user: User): AuthUser {
  const metadata = user.user_metadata;
  return {
    uid: user.id,
    displayName: stringValue(metadata.full_name) ?? stringValue(metadata.name),
    email: user.email ?? null,
    photoURL: stringValue(metadata.avatar_url) ?? stringValue(metadata.picture),
    emailVerified: Boolean(user.email_confirmed_at),
  };
}

function errorMessage(message: string) {
  latestCallbackError = message;
  callbackErrors.forEach(listener => listener(message));
}

function redirectUrl() {
  return isNativeApp() ? NATIVE_CALLBACK : new URL('/?valuto_auth=1', window.location.origin).href;
}

function acceptCallback(rawUrl: string): Promise<void> {
  let url: URL;
  try { url = new URL(rawUrl); } catch { return Promise.resolve(); }
  const native = isNativeApp();
  const redirect = new URL(redirectUrl());
  if (url.protocol !== redirect.protocol || url.host !== redirect.host || url.pathname !== redirect.pathname ||
      (!native && url.searchParams.get('valuto_auth') !== '1')) return Promise.resolve();
  if (callbackInProgress) return callbackInProgress;

  callbackInProgress = (async () => {
    const params = new URLSearchParams(url.hash.slice(1));
    const errorCode = url.searchParams.get('error_code') ?? params.get('error_code');
    const errorType = url.searchParams.get('error') ?? params.get('error');
    const code = url.searchParams.get('code');
    const age = Date.now() - Number(localStorage.getItem(ATTEMPT_KEY));
    localStorage.removeItem(ATTEMPT_KEY);
    if (!native) {
      window.history.replaceState(window.history.state, '', url.pathname);
    }
    if (age < 0 || age > ATTEMPT_MAX_AGE) {
      if (code || errorType || errorCode) {
        const { data } = await requireSupabase().auth.getSession();
        if (!data.session) errorMessage('This Google sign-in attempt expired. Please try again.');
      }
      return;
    }
    if (errorCode || errorType) {
      if (errorType !== 'access_denied' && errorCode !== 'access_denied') errorMessage(CALLBACK_ERROR);
      return;
    }
    if (!code) {
      errorMessage(CALLBACK_ERROR);
      return;
    }
    const { error } = await requireSupabase().auth.exchangeCodeForSession(code);
    if (error) errorMessage(CALLBACK_ERROR);
  })().catch(() => errorMessage(CALLBACK_ERROR)).finally(() => { callbackInProgress = undefined; });
  return callbackInProgress;
}

function initializeAuth() {
  initialized ??= (async () => {
    if (!isNativeApp()) {
      await acceptCallback(window.location.href);
      return;
    }
    await CapacitorApp.addListener('appUrlOpen', ({ url }) => { void acceptCallback(url); });
    const launch = await CapacitorApp.getLaunchUrl();
    if (launch?.url) await acceptCallback(launch.url);
  })().catch(() => errorMessage(CALLBACK_ERROR));
  return initialized;
}

export function watchAuth(
  onUser: (user: AuthUser | null) => void,
  onError: (message: string) => void,
): () => void {
  let active = true;
  let lastUser: string | null | undefined;
  let unsubscribe: (() => void) | undefined;
  callbackErrors.add(onError);
  void initializeAuth().then(() => {
    if (!active) return;
    if (!supabase) {
      onUser(null);
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      // Run API calls made by the consumer after the SDK releases its auth lock.
      setTimeout(() => {
        if (!active || lastUser === (user?.id ?? null)) return;
        lastUser = user?.id ?? null;
        onUser(user ? toAuthUser(user) : null);
        if (!user && latestCallbackError) onError(latestCallbackError);
      }, 0);
    });
    unsubscribe = () => data.subscription.unsubscribe();
  });
  return () => {
    active = false;
    callbackErrors.delete(onError);
    unsubscribe?.();
  };
}

export async function beginGoogleSignIn(): Promise<GoogleSignInOutcome> {
  if (!supabase) return {
    status: 'error', message: 'Valuto sign-in is unavailable because the Supabase configuration is missing.',
  };
  latestCallbackError = undefined;
  try {
    await initializeAuth();
    if (!await googleSignInEnabled()) return {
      status: 'error', message: 'Google sign-in is still being set up for Valuto. Please try again later.',
    };
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectUrl(), skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    });
    if (error || !data.url) return { status: 'error', message: CALLBACK_ERROR };
    localStorage.setItem(ATTEMPT_KEY, String(Date.now()));
    if (isNativeApp()) await Browser.open({ url: data.url });
    else window.location.assign(data.url);
    return { status: 'pending' };
  } catch {
    return { status: 'error', message: CALLBACK_ERROR };
  }
}

export async function endSession(): Promise<void> {
  localStorage.removeItem(ATTEMPT_KEY);
  latestCallbackError = undefined;
  const { error } = await requireSupabase().auth.signOut({ scope: 'local' });
  if (error) throw error;
}
