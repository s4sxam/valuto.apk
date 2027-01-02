import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { BottomDock } from './components/BottomDock';
import { ClickRipple } from './components/ClickRipple';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingNotifications } from './components/FloatingNotifications';
import { GlassToast } from './components/GlassToast';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { ScreenSkeletonFallback, VaultoSplashLoader } from './components/LoadingScreen';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { PinLockOverlay } from './components/PinLockOverlay';
import { NotificationProvider, useNotifications } from './context/NotificationContext';
import { VaultoProvider, useVaulto } from './context/VaultoContext';
import { LoginScreen } from './screens/LoginScreen';
import { AppRoute, Expense, ExpenseTemplate, PaymentMethod, SpaceType } from './types/models';
import { UpdatePrompt } from './updater/UpdatePrompt';
import {
  hideNativeSplash,
  registerNativeBackHandler,
  syncNativeStatusBar,
} from './utils/nativeApp';
import { getAutoLockDelayMs, readPinLockConfig } from './utils/pinLock';
import { countActionableReminders } from './utils/reminderStatus';

async function importWithRetry<T>(importer: () => Promise<T>): Promise<T> {
  try {
    return await importer();
  } catch {
    await new Promise((r) => window.setTimeout(r, 250));
    return importer();
  }
}

const AddExpenseScreen = lazy(() =>
  importWithRetry(() => import('./screens/AddExpenseScreen')).then((m) => ({
    default: m.AddExpenseScreen,
  }))
);
const AnalyticsScreen = lazy(() =>
  importWithRetry(() => import('./screens/AnalyticsScreen')).then((m) => ({
    default: m.AnalyticsScreen,
  }))
);
const FamilyScreen = lazy(() =>
  importWithRetry(() => import('./screens/FamilyScreen')).then((m) => ({
    default: m.FamilyScreen,
  }))
);
const FamilySetupScreen = lazy(() =>
  importWithRetry(() => import('./screens/FamilySetupScreen')).then((m) => ({
    default: m.FamilySetupScreen,
  }))
);
const HomeScreen = lazy(() =>
  importWithRetry(() => import('./screens/HomeScreen')).then((m) => ({
    default: m.HomeScreen,
  }))
);
const PlannerScreen = lazy(() =>
  importWithRetry(() => import('./screens/PlannerScreen')).then((m) => ({
    default: m.PlannerScreen,
  }))
);
const ProfileSetupScreen = lazy(() =>
  importWithRetry(() => import('./screens/ProfileSetupScreen')).then((m) => ({
    default: m.ProfileSetupScreen,
  }))
);
const SettingsScreen = lazy(() =>
  importWithRetry(() => import('./screens/SettingsScreen')).then((m) => ({
    default: m.SettingsScreen,
  }))
);
const ToolsScreen = lazy(() =>
  importWithRetry(() => import('./screens/ToolsScreen')).then((m) => ({
    default: m.ToolsScreen,
  }))
);

const ROUTE_TO_HASH: Record<AppRoute, string> = {
  login: '#/login',
  profile_setup: '#/profile-setup',
  family_setup: '#/family-setup',
  home: '#/home',
  family: '#/family',
  planner: '#/planner',
  add_expense: '#/add',
  analytics: '#/analytics',
  tools: '#/tools',
  settings: '#/settings',
};

const HASH_TO_ROUTE = new Map<string, AppRoute>(
  Object.entries(ROUTE_TO_HASH).map(([r, h]) => [h, r as AppRoute])
);

const AUTH_SCOPED_APP_ROUTES: ReadonlySet<AppRoute> = new Set([
  'home',
  'family',
  'planner',
  'add_expense',
  'analytics',
  'tools',
  'settings',
]);

function readInitialHashRoute(): AppRoute | null {
  if (typeof window === 'undefined') return null;
  return HASH_TO_ROUTE.get(window.location.hash) ?? null;
}

const ScreenFallback: React.FC = () => <ScreenSkeletonFallback />;

const VaultoRouter: React.FC = () => {
  const {
    authUser,
    profile,
    family,
    reminders,
    authLoading,
    familyLoading,
    familySkipped,
    toast,
    dismissToast,
    signInWithGoogle,
    skipFamily,
    setSpace,
    activeSpace,
    month,
    year,
    setMonth,
    togglePrivacyMode,
    darkMode,
  } = useVaulto();

  const [route, setRoute] = useState<AppRoute>('login');
  const [expenseReturnRoute, setExpenseReturnRoute] = useState<AppRoute>('home');
  const [settingsReturnRoute, setSettingsReturnRoute] = useState<AppRoute>('home');
  const [draftExpense, setDraftExpense] = useState<{
    amount: string;
    note: string;
    categoryId?: string;
    paymentMethod?: PaymentMethod;
    dateStr?: string;
  }>({ amount: '', note: '' });
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [pinLocked, setPinLocked] = useState<boolean>(() => readPinLockConfig() !== null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const hiddenAtRef = React.useRef<number | null>(null);
  const restoreSpaceRef = React.useRef<SpaceType | null>(null);

  const restorePreviousSpace = useCallback(() => {
    if (restoreSpaceRef.current !== null) {
      setSpace(restoreSpaceRef.current);
      restoreSpaceRef.current = null;
    }
  }, [setSpace]);

  const openAddExpense = useCallback(
    (options: {
      returnRoute: AppRoute;
      targetSpace?: SpaceType;
      draft?: {
        amount: string;
        note: string;
        categoryId?: string;
        paymentMethod?: PaymentMethod;
        dateStr?: string;
      };
      expense?: Expense | null;
    }) => {
      const nextSpace = options.targetSpace;
      if (nextSpace && nextSpace !== activeSpace) {
        if (restoreSpaceRef.current === null) {
          restoreSpaceRef.current = activeSpace;
        }
        setSpace(nextSpace);
      } else if (restoreSpaceRef.current === null) {
        restoreSpaceRef.current = activeSpace;
      }
      setDraftExpense(options.draft ?? { amount: '', note: '' });
      setEditingExpense(options.expense ?? null);
      setExpenseReturnRoute(options.returnRoute);
      if (typeof window !== 'undefined' && window.location.hash !== ROUTE_TO_HASH.add_expense) {
        window.history.pushState(null, '', ROUTE_TO_HASH.add_expense);
      }
      setRoute('add_expense');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeSpace, setSpace]
  );

  useEffect(() => {
    const onVisibility = () => {
      const cfg = readPinLockConfig();
      if (!cfg) return;
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      const delay = getAutoLockDelayMs(cfg.autoLock);
      if (delay !== null && hiddenAtRef.current !== null) {
        if (Date.now() - hiddenAtRef.current >= delay) {
          setPinLocked(true);
        }
      }
      hiddenAtRef.current = null;
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Sync native Android status bar with light/dark mode and dismiss native splash
  useEffect(() => {
    void syncNativeStatusBar(darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (!authLoading) {
      void hideNativeSplash();
    }
  }, [authLoading]);

  const { setFlowSuppressed } = useNotifications();
  useEffect(() => {
    const busy = pinLocked || route === 'add_expense' || showCommandPalette || showShortcuts;
    setFlowSuppressed('app_flow', busy);
  }, [pinLocked, route, showCommandPalette, showShortcuts, setFlowSuppressed]);

  const dueCount = useMemo(
    () => countActionableReminders(reminders),
    [reminders]
  );

  // Sync authoritative auth/onboarding state -> route (respecting valid deep-link hashes)
  useEffect(() => {
    if (authLoading || familyLoading) return;
    if (!authUser || !profile) {
      setRoute('login');
      return;
    }
    if (!profile.profileCompleted) {
      setRoute('profile_setup');
      return;
    }
    if (family || familySkipped || profile.familyId) {
      setRoute((prev) => {
        if (prev === 'login' || prev === 'profile_setup' || prev === 'family_setup') {
          const hashTarget = readInitialHashRoute();
          return hashTarget && AUTH_SCOPED_APP_ROUTES.has(hashTarget) ? hashTarget : 'home';
        }
        return prev;
      });
      return;
    }
    setRoute((prev) =>
      prev === 'login' || prev === 'profile_setup' ? 'family_setup' : prev
    );
  }, [authLoading, familyLoading, authUser, profile, family, familySkipped]);

  // Push route changes into location hash for Back/Forward navigation
  useEffect(() => {
    if (authLoading || familyLoading || typeof window === 'undefined') return;
    const desired = ROUTE_TO_HASH[route];
    if (window.location.hash !== desired) {
      window.history.replaceState(null, '', desired);
    }
  }, [route, authLoading, familyLoading]);

  // Listen to browser Back/Forward hash changes safely within authorized routes
  useEffect(() => {
    const onHashChange = () => {
      if (!authUser || !profile?.profileCompleted) return;
      const target = readInitialHashRoute();
      if (target && AUTH_SCOPED_APP_ROUTES.has(target)) {
        if (route === 'add_expense' && target !== 'add_expense') {
          restorePreviousSpace();
        }
        setRoute(target);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [authUser, profile?.profileCompleted, route, restorePreviousSpace]);

  const navigate = useCallback(
    (target: AppRoute) => {
      if (target === 'add_expense') {
        const returnRoute: AppRoute =
          route === 'family' || route === 'tools' || route === 'planner' || route === 'analytics'
            ? route
            : 'home';
        const targetSpace =
          route === 'family' && family ? SpaceType.FAMILY : activeSpace;
        openAddExpense({ returnRoute, targetSpace });
        return;
      }
      if (route === 'add_expense') {
        restorePreviousSpace();
      }
      if (target === 'settings' && route !== 'settings' && route !== 'add_expense') {
        setSettingsReturnRoute(route);
      }
      if (typeof window !== 'undefined' && window.location.hash !== ROUTE_TO_HASH[target]) {
        window.history.pushState(null, '', ROUTE_TO_HASH[target]);
      }
      setRoute(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [route, family, activeSpace, openAddExpense, restorePreviousSpace]
  );

  // Handle Android hardware back button inside the Capacitor APK shell
  useEffect(() => {
    return registerNativeBackHandler(() => {
      if (showCommandPalette) {
        setShowCommandPalette(false);
        return true;
      }
      if (showShortcuts) {
        setShowShortcuts(false);
        return true;
      }
      if (pinLocked) {
        return false;
      }
      if (route === 'add_expense') {
        setDraftExpense({ amount: '', note: '' });
        setEditingExpense(null);
        restorePreviousSpace();
        navigate(expenseReturnRoute);
        return true;
      }
      if (route === 'settings') {
        navigate(settingsReturnRoute);
        return true;
      }
      if (
        route === 'family' ||
        route === 'planner' ||
        route === 'analytics' ||
        route === 'tools'
      ) {
        navigate('home');
        return true;
      }
      return false;
    });
  }, [
    showCommandPalette,
    showShortcuts,
    pinLocked,
    route,
    expenseReturnRoute,
    settingsReturnRoute,
    navigate,
    restorePreviousSpace,
  ]);

  // Global keyboard shortcuts (desktop productivity)
  useEffect(() => {
    const canUseShortcuts = Boolean(
      authUser && profile?.profileCompleted && !pinLocked
    );
    if (!canUseShortcuts) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
        return;
      }
      if (showCommandPalette || showShortcuts) return;

      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inField || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts(true);
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePrivacyMode();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSpace(activeSpace === SpaceType.PERSONAL ? SpaceType.FAMILY : SpaceType.PERSONAL);
      } else if (e.key.toLowerCase() === 'n' && route !== 'home' && route !== 'add_expense') {
        e.preventDefault();
        navigate('add_expense');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = new Date(year, month - 2, 1);
        setMonth(prev.getMonth() + 1, prev.getFullYear());
      } else if (e.key === 'ArrowRight') {
        const now = new Date();
        const isCurrent = month === now.getMonth() + 1 && year === now.getFullYear();
        if (!isCurrent) {
          e.preventDefault();
          const next = new Date(year, month, 1);
          setMonth(next.getMonth() + 1, next.getFullYear());
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    authUser,
    profile?.profileCompleted,
    pinLocked,
    showCommandPalette,
    showShortcuts,
    activeSpace,
    month,
    year,
    route,
    navigate,
    setMonth,
    setSpace,
    togglePrivacyMode,
  ]);

  if (authLoading) {
    return <VaultoSplashLoader phase="auth" />;
  }

  if (authUser && familyLoading) {
    return (
      <div className="bg-glass-mesh relative min-h-screen overflow-x-clip">
        <ScreenSkeletonFallback />
      </div>
    );
  }

  const showDock =
    route === 'home' ||
    route === 'family' ||
    route === 'planner' ||
    route === 'tools' ||
    route === 'analytics';

  const renderScreen = () => {
    switch (route) {
      case 'login':
        return <LoginScreen onSignIn={signInWithGoogle} />;

      case 'profile_setup':
        return (
          <ProfileSetupScreen
            onComplete={() =>
              navigate(family || familySkipped || profile?.familyId ? 'home' : 'family_setup')
            }
          />
        );

      case 'family_setup':
        return (
          <FamilySetupScreen
            onSkip={() => {
              skipFamily();
              navigate('home');
            }}
            onComplete={() => navigate('home')}
          />
        );

      case 'home':
        return (
          <HomeScreen
            onAddExpense={() => navigate('add_expense')}
            onUseTemplate={(tpl: ExpenseTemplate) => {
              openAddExpense({
                returnRoute: 'home',
                draft: {
                  amount: String(tpl.amount),
                  note: tpl.note,
                  categoryId: tpl.categoryId,
                  paymentMethod: tpl.paymentMethod,
                },
              });
            }}
            onEditExpense={(expense) => {
              openAddExpense({
                returnRoute: 'home',
                targetSpace: expense.spaceType,
                expense,
              });
            }}
            onAnalytics={() => navigate('analytics')}
            onSettings={() => navigate('settings')}
            onTools={() => navigate('tools')}
            onPlanner={() => navigate('planner')}
            onFamily={() => navigate('family')}
            onOpenCommandSearch={() => setShowCommandPalette(true)}
          />
        );

      case 'family':
        return (
          <FamilyScreen
            onAddFamilyExpense={() => {
              openAddExpense({
                returnRoute: 'family',
                targetSpace: SpaceType.FAMILY,
              });
            }}
            onEditExpense={(expense) => {
              openAddExpense({
                returnRoute: 'family',
                targetSpace: expense.spaceType,
                expense,
              });
            }}
            onOpenFamilySetup={() => navigate('family_setup')}
            onSettings={() => navigate('settings')}
          />
        );

      case 'planner':
        return <PlannerScreen />;

      case 'add_expense':
        return (
          <AddExpenseScreen
            initialAmount={draftExpense.amount}
            initialNote={draftExpense.note}
            initialCategoryId={draftExpense.categoryId}
            initialPaymentMethod={draftExpense.paymentMethod}
            initialDateStr={draftExpense.dateStr}
            editingExpense={editingExpense}
            onBack={() => {
              setDraftExpense({ amount: '', note: '' });
              setEditingExpense(null);
              restorePreviousSpace();
              navigate(expenseReturnRoute);
            }}
          />
        );

      case 'analytics':
        return (
          <AnalyticsScreen
            onBack={() => navigate('home')}
            onAddExpenseOnDate={(dateStr) => {
              openAddExpense({
                returnRoute: 'analytics',
                draft: { amount: '', note: '', dateStr },
              });
            }}
          />
        );

      case 'tools':
        return (
          <ToolsScreen
            onOpenPlanner={() => navigate('planner')}
            onLogSplitShare={(amount, note) => {
              openAddExpense({
                returnRoute: 'tools',
                draft: { amount, note },
              });
            }}
          />
        );

      case 'settings':
        return (
          <SettingsScreen
            onBack={() => navigate(settingsReturnRoute)}
            onOpenFamilySetup={() => navigate('family_setup')}
            onLockNow={() => setPinLocked(true)}
          />
        );
    }
  };

  return (
    <div className="bg-glass-mesh relative min-h-screen overflow-x-clip">
      {/* Lightweight GPU-composited ambient radial glows behind glass surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 -left-24 h-96 w-96 transform-gpu rounded-full bg-[radial-gradient(circle,rgba(255,107,0,0.14)_0%,transparent_68%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-1/3 -right-28 h-[28rem] w-[28rem] transform-gpu rounded-full bg-[radial-gradient(circle,rgba(58,134,255,0.12)_0%,transparent_68%)]"
      />

      <div key={route} className="animate-page-in relative z-10 transform-gpu">
        <Suspense fallback={<ScreenFallback />}>{renderScreen()}</Suspense>
      </div>

      <ClickRipple />

      {showDock && (
        <BottomDock
          activeRoute={route}
          onNavigate={navigate}
          dueCount={dueCount}
        />
      )}

      <GlassToast toast={toast} onDismiss={dismissToast} />
      {authUser && profile?.profileCompleted && !pinLocked && (
        <>
          <FloatingNotifications onNavigate={navigate} />
          <NotificationCenterModal onNavigate={navigate} />
        </>
      )}
      {showCommandPalette && authUser && profile?.profileCompleted && !pinLocked && (
        <CommandPaletteModal
          onClose={() => setShowCommandPalette(false)}
          onNavigate={navigate}
          onEditExpense={(expense) => {
            openAddExpense({
              returnRoute:
                route === 'analytics' || route === 'family' || route === 'planner' || route === 'tools'
                  ? route
                  : 'home',
              targetSpace: expense.spaceType,
              expense,
            });
          }}
          onOpenShortcuts={() => setShowShortcuts(true)}
        />
      )}
      {showShortcuts && !pinLocked && (
        <KeyboardShortcutsModal onClose={() => setShowShortcuts(false)} />
      )}
      {pinLocked && authUser && profile?.profileCompleted && (
        <PinLockOverlay
          userName={profile?.name}
          onUnlock={() => setPinLocked(false)}
        />
      )}
    </div>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <VaultoProvider>
        <NotificationProvider>
          <VaultoRouter />
        </NotificationProvider>
      </VaultoProvider>
      <UpdatePrompt />
    </ErrorBoundary>
  );
}

export default App;
