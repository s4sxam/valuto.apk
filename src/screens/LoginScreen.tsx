import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Lock,
  Smartphone,
  Users,
} from 'lucide-react';
import calmPlanningImg from '../assets/images/vaulto_calm_planning_1798800443763.jpg';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { GoogleLogo, VaultoLogo } from '../components/VaultoLogo';
import { FirstUserShowcase } from '../components/landing/FirstUserShowcase';
import {
  AdminApprovalDemo,
  RealtimeSyncDemo,
  SecurityArchitectureDiagram,
  UsernameSetupDemo,
} from '../components/landing/LandingMotionDemos';
import { LiveHeroStage } from '../components/landing/LiveHeroStage';
import { useVaulto } from '../context/VaultoContext';
import { GoogleSignInOutcome } from '../data/authRepository';
import { useInView, useScrollProgress } from '../hooks/useScrollReveal';

interface LoginScreenProps {
  onSignIn: () => Promise<GoogleSignInOutcome>;
}

const RevealBlock: React.FC<{
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}> = ({ children, className = '', delayMs = 0 }) => {
  const [ref, visible] = useInView<HTMLDivElement>(0.12);
  return (
    <div
      ref={ref}
      className={`reveal-base ${visible ? 'is-visible' : ''} ${className}`}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
    >
      {children}
    </div>
  );
};

const PERSONAL_PLAN_FEATURES = [
  'Owner-only private ledger invisible to everyone else',
  'Income, savings rate, and safe daily spend pacing',
  'Empty Spend Test folders with count-up totals',
  'Monthly & Yearly Wrapped animated story decks',
  'SIP, FD, EMI, Tax, and Debt calculators built in',
  'Bill reminders, PIN lock, and privacy blur mode',
];

const FAMILY_PLAN_FEATURES = [
  'Everything included in Personal Space',
  'Shared monthly household ceiling & category caps',
  'Admin-approved member invites by @username or ID',
  'Member-wise spend breakdown & settle-up tracker',
  'Real-time expense sync across phones & laptops',
  'Exportable CSV/JSON backups & printable statements',
];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onSignIn }) => {
  const { darkMode, toggleDarkMode } = useVaulto();
  const scrollProgress = useScrollProgress();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deskImgFailed, setDeskImgFailed] = useState(false);

  const handleSignIn = async () => {
    setIsLoading(true);
    setError(null);
    const outcome = await onSignIn();
    setIsLoading(false);
    if (outcome.status === 'error') {
      setError(outcome.message);
    }
  };

  const scrollToSection = (id: string) => {
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="bg-glass-mesh relative min-h-screen overflow-x-hidden text-text-primary">
      {/* Hairline Scroll Progress Bar */}
      <div
        aria-hidden="true"
        className="fixed top-0 right-0 left-0 z-50 h-[3px] origin-left bg-gradient-to-r from-saffron via-family-blue to-deep-green transition-transform duration-75"
        style={{ transform: `scaleX(${scrollProgress})` }}
      />

      {/* Sticky 3-Zone Top Bar */}
      <header className="glass-bar sticky top-0 z-40 border-b">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-8 px-5 py-3 sm:px-8">
          {/* Zone 1: Single Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap"
          >
            <VaultoLogo size={30} />
            <span className="text-lg font-extrabold tracking-tight text-text-primary">
              Vaulto
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav
            aria-label="Landing sections"
            className="hidden items-center gap-6 text-sm font-semibold text-text-secondary md:flex"
          >
            <button
              type="button"
              onClick={() => scrollToSection('highlights')}
              className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-text-primary"
            >
              Highlights
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('plans')}
              className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-text-primary"
            >
              Plans
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-text-primary"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('privacy')}
              className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-text-primary"
            >
              Privacy
            </button>
          </nav>

          {/* Zone 3: Theme Switch + Single Primary Action */}
          <div className="flex shrink-0 items-center gap-3">
            <ThemeSwitch
              size="sm"
              darkMode={darkMode}
              onToggle={toggleDarkMode}
            />
            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={isLoading}
              className="h-9 shrink-0 cursor-pointer rounded-xl bg-[#141527] px-4 text-xs font-bold text-white whitespace-nowrap transition-all hover:bg-saffron active:scale-95 disabled:opacity-70 dark:bg-saffron dark:hover:bg-saffron-light"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ── HERO: High-Impact First Impression + Interactive Stage ────────── */}
        <section className="relative mx-auto flex w-full max-w-6xl flex-col justify-center px-5 pt-10 pb-12 sm:px-8 lg:min-h-[calc(100vh-148px)] lg:pt-12 lg:pb-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Proposition */}
            <div className="animate-rise-in flex flex-col items-start lg:col-span-6">
              <p className="text-xs font-bold tracking-wide text-saffron">
                Family &amp; Personal Finance Ledger
              </p>

              <h1
                className="mt-3 font-extrabold tracking-tight text-balance text-text-primary leading-[1.06]"
                style={{ fontSize: 'clamp(2.35rem, 4.4vw, 3.7rem)' }}
              >
                Every household rupee, finally in one calm place.
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-text-secondary sm:text-lg">
                Track shared family spending together in real time while keeping your personal salary, savings, and private purchases strictly invisible to everyone else.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  disabled={isLoading}
                  className="inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-2xl border border-divider bg-card-bg px-6 text-sm font-bold text-text-primary shadow-[0_12px_30px_-10px_rgba(20,21,39,0.2)] transition-all hover:-translate-y-0.5 hover:border-saffron/45 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-saffron disabled:opacity-70"
                >
                  {isLoading ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin text-saffron" />
                  ) : (
                    <GoogleLogo size={18} />
                  )}
                  <span>Continue with Google</span>
                </button>

                <button
                  type="button"
                  onClick={() => scrollToSection('plans')}
                  className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-2xl px-4 text-sm font-bold text-text-secondary transition-colors hover:bg-surface-variant hover:text-text-primary"
                >
                  <span>View plans</span>
                  <ArrowDown size={15} className="animate-scroll-bob" />
                </button>
              </div>

              {error && (
                <div
                  key={error}
                  role="alert"
                  className="animate-error-shake mt-4 rounded-xl border border-danger/25 bg-danger-bg px-4 py-2.5 text-xs font-semibold text-danger"
                >
                  {error}
                </div>
              )}

              <p className="mt-6 text-xs font-medium text-text-secondary">
                Free Forever <span aria-hidden="true">·</span> No Bank Passwords <span aria-hidden="true">·</span> Web &amp; Android Ready
              </p>
            </div>

            {/* Right Interactive Live Device Stage */}
            <div className="animate-rise-in stagger-2 lg:col-span-6">
              <LiveHeroStage />
            </div>
          </div>

          {/* Full-Width 4-Column Proof Strip */}
          <div className="mt-12 grid grid-cols-2 gap-4 border-t border-divider/80 pt-7 sm:grid-cols-4 sm:gap-6">
            {[
              { value: '₹0', label: 'Free personal & family use' },
              { value: '2', label: 'Isolated ledger spaces' },
              { value: '25+', label: 'Trackers, folders & calculators' },
              { value: 'Live', label: 'Real-time household sync' },
            ].map((stat) => (
              <div key={stat.label}>
                <p className="text-2xl font-extrabold tracking-tight tabular-nums text-text-primary sm:text-3xl">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs font-medium text-text-secondary">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── SECTION 01: First-User Attraction Showcase ──────────────────── */}
        <section
          id="highlights"
          className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-14 sm:px-8 lg:py-20"
        >
          <RevealBlock className="mb-8 max-w-2xl">
            <p className="text-xs font-bold tracking-wide text-family-blue">
              First Look
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-balance text-text-primary sm:text-4xl">
              Try what makes Vaulto feel calm from day one.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Slide a monthly budget, preview animated Monthly and Yearly Wrapped stories, or tap through a count-up Spend Test folder right here before signing in.
            </p>
          </RevealBlock>

          <RevealBlock delayMs={80}>
            <FirstUserShowcase />
          </RevealBlock>
        </section>

        {/* ── SECTION 02: Plans (Personal vs Family — Both ₹0 Free) ────────── */}
        <section
          id="plans"
          className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-14 sm:px-8 lg:py-20"
        >
          <RevealBlock className="mb-10 max-w-2xl">
            <p className="text-xs font-bold tracking-wide text-saffron">
              Plans
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-balance text-text-primary sm:text-4xl">
              Every plan is free forever. Pick how you start.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Use Vaulto solo, invite your entire household, or run both spaces side by side under one Google account with zero ads and zero subscription paywalls.
            </p>
          </RevealBlock>

          <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
            {/* Personal Plan Card */}
            <RevealBlock className="glass-panel flex flex-col justify-between rounded-[28px] p-6 sm:p-7 lg:col-span-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-personal-purple">Personal Space</p>
                  <Lock size={16} className="text-personal-purple" aria-hidden="true" />
                </div>
                <div className="mt-3 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-4xl font-extrabold tracking-tight text-text-primary">
                    ₹0
                  </span>
                  <span className="text-xs font-semibold text-text-secondary">
                    / forever
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                  For solo tracking, pocket money, private wishlists, and personal savings targets.
                </p>

                <ul className="mt-6 flex flex-col gap-3 border-t border-divider pt-5">
                  {PERSONAL_PLAN_FEATURES.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-xs leading-snug text-text-primary"
                    >
                      <Check
                        size={14}
                        strokeWidth={2.6}
                        className="mt-0.5 shrink-0 text-personal-purple"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={isLoading}
                className="tactile-press mt-7 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-2xl border border-divider bg-card-bg text-xs font-bold text-text-primary hover:border-personal-purple/50 disabled:opacity-70"
              >
                Start Personal Space
              </button>
            </RevealBlock>

            {/* Family Plan Card (Primary Highlight) */}
            <RevealBlock
              delayMs={90}
              className="flex flex-col justify-between rounded-[28px] bg-[#141527] p-6 text-white shadow-[0_24px_60px_-20px_rgba(20,21,39,0.45)] sm:p-7 lg:col-span-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-saffron-light">
                    Family Household · Recommended
                  </p>
                  <Users size={16} className="text-saffron-light" aria-hidden="true" />
                </div>
                <div className="mt-3 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-4xl font-extrabold tracking-tight text-white">
                    ₹0
                  </span>
                  <span className="text-xs font-semibold text-white/65">
                    / forever
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-white/75">
                  Built for partners, parents, and flatmates sharing monthly bills and groceries.
                </p>

                <ul className="mt-6 flex flex-col gap-3 border-t border-white/14 pt-5">
                  {FAMILY_PLAN_FEATURES.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-xs leading-snug text-white/90"
                    >
                      <Check
                        size={14}
                        strokeWidth={2.6}
                        className="mt-0.5 shrink-0 text-[#6ee7b7]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={isLoading}
                className="tactile-press mt-7 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-2xl bg-saffron text-xs font-bold text-white hover:bg-saffron-light disabled:opacity-70"
              >
                Start Family Household
              </button>
            </RevealBlock>

            {/* Editorial Planning Card / Guarantee */}
            <RevealBlock
              delayMs={180}
              className="glass-panel flex flex-col overflow-hidden rounded-[28px] lg:col-span-4"
            >
              <div className="relative h-52 overflow-hidden sm:h-56">
                {!deskImgFailed ? (
                  <img
                    src={calmPlanningImg}
                    alt="Minimalist travertine desk with notebook and brass pen for calm monthly budgeting"
                    referrerPolicy="no-referrer"
                    onError={() => setDeskImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-full w-full items-center justify-center bg-surface-variant text-text-secondary"
                  >
                    <Smartphone size={44} strokeWidth={1.4} />
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <p className="text-xs font-bold text-deep-green">Zero Surprises</p>
                  <h3 className="mt-1.5 text-lg font-extrabold text-text-primary">
                    One account, web &amp; Android ready.
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                    Start in your browser right now or install Vaulto on your phone. Your household data stays securely synced to your own Google login with full export anytime.
                  </p>
                </div>

                <p className="mt-5 border-t border-divider pt-4 text-[11px] font-medium text-text-secondary">
                  No credit card <span aria-hidden="true">·</span> No ads <span aria-hidden="true">·</span> Export anytime
                </p>
              </div>
            </RevealBlock>
          </div>
        </section>

        {/* ── SECTION 03: Your 3-Step Starting Plan ────────────────────────── */}
        <section
          id="how-it-works"
          className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-14 sm:px-8 lg:py-20"
        >
          <RevealBlock className="max-w-2xl">
            <p className="text-xs font-bold tracking-wide text-saffron">
              How It Works
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-balance text-text-primary sm:text-4xl">
              From sign-in to a synced household in under two minutes.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Every member gets a unique handle, every family stays behind an Admin gate, and updates stream live across devices.
            </p>
          </RevealBlock>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <RevealBlock className="glass-panel flex flex-col justify-between gap-5 rounded-[26px] p-6">
              <div>
                <span className="text-xs font-extrabold tabular-nums text-saffron">
                  01. Claim Your Identity
                </span>
                <h3 className="mt-2 text-lg font-extrabold text-text-primary">
                  Pick your name, avatar &amp; @username
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                  Claim a unique handle and upload a photo or pick an avatar. No complicated forms or bank links required.
                </p>
              </div>
              <UsernameSetupDemo />
            </RevealBlock>

            <RevealBlock
              delayMs={100}
              className="glass-panel flex flex-col justify-between gap-5 rounded-[26px] p-6"
            >
              <div>
                <span className="text-xs font-extrabold tabular-nums text-family-blue">
                  02. Add Your Household
                </span>
                <h3 className="mt-2 text-lg font-extrabold text-text-primary">
                  Approve members with an Admin gate
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                  Start solo or invite family by @username or User ID. Admins approve requests and manage roles anytime.
                </p>
              </div>
              <AdminApprovalDemo />
            </RevealBlock>

            <RevealBlock
              delayMs={200}
              className="glass-panel flex flex-col justify-between gap-5 rounded-[26px] p-6"
            >
              <div>
                <span className="text-xs font-extrabold tabular-nums text-deep-green">
                  03. Track Live Together
                </span>
                <h3 className="mt-2 text-lg font-extrabold text-text-primary">
                  Log in seconds &amp; watch totals update
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-text-secondary">
                  Tag UPI, Card, Cash, or Bank payments. Revisit Monthly and Yearly Wrapped stories whenever you want.
                </p>
              </div>
              <RealtimeSyncDemo />
            </RevealBlock>
          </div>
        </section>

        {/* ── SECTION 04: Privacy & Security Architecture ──────────────────── */}
        <section
          id="privacy"
          className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-14 sm:px-8 lg:py-20"
        >
          <RevealBlock className="mb-8 max-w-2xl">
            <p className="text-xs font-bold tracking-wide text-deep-green">
              Privacy &amp; Security
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-balance text-text-primary sm:text-4xl">
              Strict privacy boundaries, zero bank scraping.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
              Vaulto never asks for bank passwords, card numbers, or SMS access. Every read and write is guarded by database security rules.
            </p>
          </RevealBlock>

          <RevealBlock delayMs={80}>
            <SecurityArchitectureDiagram />
          </RevealBlock>
        </section>

        {/* ── CLOSING CTA ──────────────────────────────────────────────────── */}
        <section
          id="get-started"
          className="mx-auto w-full max-w-4xl scroll-mt-20 px-5 pt-6 pb-20 sm:px-8 lg:pb-24"
        >
          <RevealBlock className="glass-panel relative overflow-hidden rounded-[32px] p-8 text-center shadow-[0_24px_70px_-18px_rgba(20,21,39,0.16)] sm:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-28 left-1/2 h-64 w-[28rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,107,0,0.18)_0%,transparent_68%)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-80 rounded-full bg-[radial-gradient(circle,rgba(58,134,255,0.16)_0%,transparent_68%)]"
            />

            <div className="relative z-10 mx-auto flex max-w-xl flex-col items-center">
              <VaultoLogo size={44} />

              <h2 className="mt-5 text-3xl font-extrabold tracking-tight text-balance text-text-primary sm:text-4xl">
                Start your calm budget in one tap.
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-text-secondary sm:text-base">
                Sign in with Google, choose Personal or Family Space, and keep every rupee organized across web and Android.
              </p>

              {error && (
                <div
                  key={error}
                  role="alert"
                  className="animate-error-shake mt-5 w-full max-w-sm rounded-xl border border-danger/20 bg-danger-bg px-4 py-2.5 text-xs font-semibold text-danger"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={isLoading}
                className="mt-7 inline-flex h-13 w-full max-w-xs cursor-pointer items-center justify-center gap-3 rounded-2xl border border-divider bg-white px-6 text-sm font-bold text-[#141527] shadow-[0_12px_30px_-8px_rgba(20,21,39,0.2)] transition-all hover:-translate-y-0.5 hover:border-saffron/50 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron disabled:opacity-70"
              >
                {isLoading ? (
                  <Loader2
                    className="h-5 w-5 animate-spin text-saffron"
                    aria-label="Signing in"
                  />
                ) : (
                  <>
                    <GoogleLogo size={19} />
                    <span>Continue with Google</span>
                  </>
                )}
              </button>

              <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-text-secondary">
                <Lock size={12} aria-hidden="true" />
                <span>
                  Firebase Authentication <span aria-hidden="true">·</span> Export JSON &amp; CSV anytime
                </span>
              </p>
            </div>
          </RevealBlock>
        </section>
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-divider/70">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-xs text-text-secondary sm:px-8">
          <div className="flex items-center gap-2">
            <VaultoLogo size={20} />
            <span className="font-bold text-text-primary">Vaulto</span>
            <span aria-hidden="true">·</span>
            <span>Family &amp; Personal Budget Ledger</span>
            <span aria-hidden="true">·</span>
            <span>Web &amp; Android APK Ready</span>
          </div>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-text-secondary transition-colors hover:text-text-primary"
          >
            <span>Back to top</span>
            <ArrowUp size={12} />
          </button>
        </div>
      </footer>
    </div>
  );
};
