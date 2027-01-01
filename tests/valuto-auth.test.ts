import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  native: false,
  enabled: vi.fn(),
  signInWithOAuth: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  browserOpen: vi.fn(),
  launchUrl: vi.fn(),
  addListener: vi.fn(),
  assign: vi.fn(),
  replaceState: vi.fn(),
}));

vi.mock('../src/supabase/client', () => {
  const client = { auth: {
    signInWithOAuth: mock.signInWithOAuth,
    exchangeCodeForSession: mock.exchangeCodeForSession,
    getSession: mock.getSession,
    onAuthStateChange: mock.onAuthStateChange,
  } };
  return { supabase: client, requireSupabase: () => client, googleSignInEnabled: mock.enabled };
});
vi.mock('../src/utils/nativeApp', () => ({ isNativeApp: () => mock.native }));
vi.mock('@capacitor/browser', () => ({ Browser: { open: mock.browserOpen } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: mock.addListener, getLaunchUrl: mock.launchUrl } }));

const authUrl = 'https://auth.example.invalid/auth/v1/authorize';
const origin = 'https://valuto.example.invalid';
let storage: Map<string, string>;

function mockLocation(href: string) {
  vi.stubGlobal('window', {
    location: { origin, href, assign: mock.assign },
    history: { state: null, replaceState: mock.replaceState },
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mock.native = false;
  mock.enabled.mockResolvedValue(true);
  mock.signInWithOAuth.mockResolvedValue({ data: { url: authUrl }, error: null });
  mock.exchangeCodeForSession.mockResolvedValue({ error: null });
  mock.getSession.mockResolvedValue({ data: { session: null } });
  mock.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  mock.launchUrl.mockResolvedValue(undefined);
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  mockLocation(`${origin}/`);
});

afterEach(() => vi.unstubAllGlobals());

test('starts web Google sign-in with a registered callback and checks provider availability', async () => {
  const { beginGoogleSignIn } = await import('../src/supabase/auth');
  mock.enabled.mockResolvedValueOnce(false);
  expect((await beginGoogleSignIn()).status).toBe('error');
  expect(mock.assign).not.toHaveBeenCalled();
  expect(await beginGoogleSignIn()).toEqual({ status: 'pending' });
  expect(mock.assign).toHaveBeenCalledWith(authUrl);
  expect(mock.signInWithOAuth).toHaveBeenCalledWith({
    provider: 'google', options: {
      redirectTo: `${origin}/?valuto_auth=1`, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' },
    },
  });
});

test('completes the first web callback before publishing the session', async () => {
  mockLocation(`${origin}/?valuto_auth=1&code=first-web-code`);
  storage.set('valuto-google-auth-started', String(Date.now()));
  const { watchAuth } = await import('../src/supabase/auth');
  mock.onAuthStateChange.mockImplementation((callback) => {
    callback('INITIAL_SESSION', { user: {
      id: 'new-user', email_confirmed_at: '2027-01-01', email: 'account@example.invalid',
      user_metadata: { full_name: 'New User', avatar_url: 'https://example.invalid/user.png' },
    } });
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  const onUser = vi.fn();
  const onError = vi.fn();
  const stop = watchAuth(onUser, onError);
  await vi.waitFor(() => expect(onUser).toHaveBeenCalledWith({
    uid: 'new-user', displayName: 'New User', email: 'account@example.invalid',
    photoURL: 'https://example.invalid/user.png', emailVerified: true,
  }));
  expect(mock.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('first-web-code');
  expect(mock.replaceState).toHaveBeenCalledWith(null, '', '/');
  expect(mock.exchangeCodeForSession.mock.invocationCallOrder[0]).toBeLessThan(mock.onAuthStateChange.mock.invocationCallOrder[0]);
  expect(onError).not.toHaveBeenCalled();
  stop();
});

test('handles an Android callback on cold start without exchanging the code twice', async () => {
  mock.native = true;
  storage.set('valuto-google-auth-started', String(Date.now()));
  const { watchAuth, NATIVE_CALLBACK } = await import('../src/supabase/auth');
  const url = `${NATIVE_CALLBACK}?code=first-native-code`;
  mock.launchUrl.mockImplementation(() => {
    const [, callback] = mock.addListener.mock.lastCall!;
    callback({ url });
    return Promise.resolve({ url });
  });
  const onError = vi.fn();
  const stop = watchAuth(vi.fn(), onError);
  await vi.waitFor(() => expect(mock.onAuthStateChange).toHaveBeenCalledOnce());
  expect(mock.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('first-native-code');
  expect(onError).not.toHaveBeenCalled();
  stop();
});

test('opens native sign-in in the system browser and ignores unrelated deep links', async () => {
  mock.native = true;
  const { beginGoogleSignIn, NATIVE_CALLBACK } = await import('../src/supabase/auth');
  expect(await beginGoogleSignIn()).toEqual({ status: 'pending' });
  expect(mock.browserOpen).toHaveBeenCalledWith({ url: authUrl });
  expect(mock.signInWithOAuth.mock.lastCall?.[0].options.redirectTo).toBe(NATIVE_CALLBACK);
  const [, callback] = mock.addListener.mock.lastCall!;
  callback({ url: 'com.vaulto.budget://other/callback?code=unrelated' });
  expect(mock.exchangeCodeForSession).not.toHaveBeenCalled();
});
