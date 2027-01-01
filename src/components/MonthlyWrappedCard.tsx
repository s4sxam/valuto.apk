import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flame,
  Loader2,
  Pause,
  Play,
  Printer,
  Share2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useVaulto } from '../context/VaultoContext';
import { budgetRepository } from '../data/budgetRepository';
import { financeRepository } from '../data/financeRepository';
import {
  buildWrappedShareText,
  buildYearlyWrappedShareText,
  computeMonthlyWrapped,
  computeTopCategories,
  computeYearlyWrapped,
} from '../domain/insights';
import { Expense, Income, SpaceType } from '../types/models';
import { formatRupees } from '../utils/formatters';
import { AnimatedNumber } from './AnimatedNumber';
import { AnimatedSegmentedTabs } from './AnimatedSegmentedTabs';
import { SparkleBurst } from './SparkleBurst';

interface MonthlyWrappedCardProps {
  expenses: Expense[];
  budget: number;
  totalIncome: number;
  month: number;
  year: number;
  monthLabel: string;
  spaceLabel: string;
}

type WrappedMode = 'monthly' | 'yearly';

const SLIDE_COUNT = 5;
const AUTO_ADVANCE_MS = 5200;
const BAR_GRADIENTS = [
  'from-[#FF6B00] to-[#FF9A4D]',
  'from-[#3A86FF] to-[#74B3FF]',
  'from-[#8B2FC9] to-[#C084FC]',
];

export const MonthlyWrappedCard: React.FC<MonthlyWrappedCardProps> = ({
  expenses,
  budget,
  totalIncome,
  month,
  year,
  monthLabel,
  spaceLabel,
}) => {
  const { activeSpace, family, firebaseUser } = useVaulto();
  const [mode, setMode] = useState<WrappedMode>('monthly');
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [playing, setPlaying] = useState(true);
  const [copied, setCopied] = useState(false);
  const [sparkleTick, setSparkleTick] = useState(1);

  // Yearly data fetch (only loaded when Yearly tab is opened)
  const [yearExpenses, setYearExpenses] = useState<Expense[] | null>(null);
  const [yearIncomes, setYearIncomes] = useState<Income[] | null>(null);
  const [loadingYear, setLoadingYear] = useState(false);
  const [yearError, setYearError] = useState<string | null>(null);

  const ownerOrFamilyId =
    activeSpace === SpaceType.FAMILY ? family?.id : firebaseUser?.uid;
  const uid = firebaseUser?.uid;

  useEffect(() => {
    if (mode !== 'yearly' || !ownerOrFamilyId || !uid) return;
    let cancelled = false;
    setLoadingYear(true);
    setYearError(null);
    Promise.all([
      budgetRepository.fetchAllExpenses(activeSpace, ownerOrFamilyId),
      financeRepository.fetchAllIncomes(uid),
    ])
      .then(([exps, incs]) => {
        if (cancelled) return;
        setYearExpenses(exps);
        setYearIncomes(incs);
      })
      .catch(() => {
        if (!cancelled) {
          setYearError('Could not load full-year records. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingYear(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, activeSpace, ownerOrFamilyId, uid, year]);

  // Reset slide & replay sparkle when changing mode or period
  useEffect(() => {
    setSlide(0);
    setDirection('next');
    setSparkleTick((t) => t + 1);
  }, [mode, month, year, activeSpace]);

  // Auto-advance story slides (respects reduced motion)
  useEffect(() => {
    if (!playing) return;
    if (mode === 'yearly' && (loadingYear || yearError || !yearExpenses)) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setDirection('next');
      setSlide((prev) => (prev + 1) % SLIDE_COUNT);
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [playing, slide, mode, loadingYear, yearError, yearExpenses]);

  const monthlyWrapped = useMemo(
    () =>
      computeMonthlyWrapped({
        expenses,
        budget,
        totalIncome,
        month,
        year,
      }),
    [expenses, budget, totalIncome, month, year]
  );

  const monthlyTopCats = useMemo(
    () => computeTopCategories(expenses, 3),
    [expenses]
  );

  const yearlyTotalIncome = useMemo(() => {
    if (!yearIncomes) return 0;
    return yearIncomes
      .filter((i) => i.year === year)
      .reduce((sum, i) => sum + i.amount, 0);
  }, [yearIncomes, year]);

  const yearlyWrapped = useMemo(() => {
    if (!yearExpenses) return null;
    return computeYearlyWrapped({
      expenses: yearExpenses,
      totalIncome: yearlyTotalIncome,
      year,
    });
  }, [yearExpenses, yearlyTotalIncome, year]);

  const shareText = useMemo(() => {
    if (mode === 'yearly' && yearlyWrapped) {
      return buildYearlyWrappedShareText(yearlyWrapped, spaceLabel, formatRupees);
    }
    return buildWrappedShareText(
      monthlyWrapped,
      `${spaceLabel} · ${monthLabel}`,
      formatRupees
    );
  }, [mode, yearlyWrapped, monthlyWrapped, spaceLabel, monthLabel]);

  const goToSlide = useCallback(
    (target: number) => {
      const clamped = ((target % SLIDE_COUNT) + SLIDE_COUNT) % SLIDE_COUNT;
      setDirection(clamped >= slide ? 'next' : 'prev');
      setSlide(clamped);
      if (clamped === 0) setSparkleTick((t) => t + 1);
    },
    [slide]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const isYearly = mode === 'yearly';
  const hasMonthlyData = expenses.length > 0;
  const hasYearlyData = Boolean(yearlyWrapped && yearlyWrapped.transactionCount > 0);
  const slideAnimClass =
    direction === 'next' ? 'animate-wrapped-next' : 'animate-wrapped-prev';

  const maxMonthlyBar = yearlyWrapped
    ? Math.max(...yearlyWrapped.monthlySeries.map((m) => m.amount), 1)
    : 1;

  const ringValue = isYearly
    ? yearlyWrapped?.savingsRatePct ?? 0
    : monthlyWrapped.savingsRatePct ?? monthlyWrapped.budgetSavedPct ?? 0;
  const ringLabel = isYearly
    ? yearlyWrapped?.savingsRatePct !== null
      ? 'Yearly Savings Rate'
      : 'No Income Logged'
    : monthlyWrapped.savingsRatePct !== null
    ? 'Savings Rate'
    : monthlyWrapped.budgetSavedPct !== null
    ? 'Budget Saved'
    : 'Tracked Cleanly';
  const clampedRing = Math.max(0, Math.min(ringValue, 100));
  const ringCircumference = 2 * Math.PI * 36;
  const ringOffset = ringCircumference * (1 - clampedRing / 100);

  return (
    <section
      aria-label={isYearly ? `${year} Yearly Wrapped` : `${monthLabel} Monthly Wrapped`}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          goToSlide(slide + 1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goToSlide(slide - 1);
        } else if (e.key === ' ') {
          e.preventDefault();
          setPlaying((p) => !p);
        }
      }}
      className="glass-dark relative overflow-hidden rounded-[26px] p-5 text-white outline-none focus-visible:ring-2 focus-visible:ring-saffron sm:p-6"
    >
      {/* Animated ambient aurora blobs */}
      <div className="bg-card-grid pointer-events-none absolute inset-0 opacity-45" />
      <div
        aria-hidden="true"
        className={`animate-float-orb pointer-events-none absolute -top-24 -right-16 h-60 w-60 rounded-full blur-3xl transition-colors duration-700 ${
          isYearly ? 'bg-family-blue/30' : 'bg-saffron/28'
        }`}
      />
      <div
        aria-hidden="true"
        className="animate-float-orb pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-personal-purple/30 blur-3xl"
        style={{ animationDelay: '-4.5s' }}
      />

      <div className="relative z-10 flex flex-col gap-4">
        {/* Top bar: mode switch + story controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-saffron-light">
              <Sparkles size={13} />
              <span>
                {isYearly ? `Yearly Wrapped · ${year}` : `Monthly Wrapped · ${monthLabel}`}
              </span>
            </p>
            <h2 className="mt-0.5 text-lg font-extrabold tracking-tight sm:text-xl">
              {spaceLabel} Story
            </h2>
          </div>

          <div className="no-print flex items-center gap-2">
            <AnimatedSegmentedTabs
              ariaLabel="Wrapped timeframe"
              size="sm"
              variant="subtle"
              activeId={mode}
              onChange={(next) => setMode(next)}
              items={[
                { id: 'monthly', label: 'Monthly' },
                { id: 'yearly', label: 'Yearly' },
              ]}
              className="min-w-[152px] !border-white/15 !bg-white/10"
            />
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause story auto-advance' : 'Play story auto-advance'}
              title={playing ? 'Pause' : 'Play'}
              className="tactile-press flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white/12 text-white ring-1 ring-white/15 hover:bg-white/20"
            >
              {playing ? <Pause size={14} /> : <Play size={14} className="translate-x-[1px]" />}
            </button>
          </div>
        </div>

        {/* Segmented story progress bars */}
        {(isYearly ? hasYearlyData : hasMonthlyData) && (
          <div
            className="no-print grid grid-cols-5 gap-1.5"
            role="tablist"
            aria-label="Wrapped slides"
          >
            {Array.from({ length: SLIDE_COUNT }).map((_, idx) => {
              const done = idx < slide;
              const active = idx === slide;
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Slide ${idx + 1} of ${SLIDE_COUNT}`}
                  onClick={() => goToSlide(idx)}
                  className="group relative h-3 cursor-pointer py-1"
                >
                  <span className="block h-1 w-full overflow-hidden rounded-full bg-white/20">
                    {done && <span className="block h-full w-full bg-white/90" />}
                    {active && (
                      <span
                        key={`${mode}-${slide}-${playing ? 'play' : 'pause'}`}
                        className={`block h-full w-full bg-gradient-to-r from-[#FF8C3A] to-white ${
                          playing ? 'animate-wrapped-progress' : ''
                        }`}
                        style={
                          playing ? { animationDuration: `${AUTO_ADVANCE_MS}ms` } : undefined
                        }
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Yearly Loading / Error / Empty states */}
        {isYearly && loadingYear ? (
          <div className="flex min-h-[190px] flex-col items-center justify-center gap-2.5 rounded-2xl bg-white/6 py-10">
            <Loader2 className="h-6 w-6 animate-spin text-saffron-light" />
            <p className="text-xs font-medium text-white/75">
              Building your {year} Yearly Wrapped…
            </p>
          </div>
        ) : isYearly && yearError ? (
          <div className="animate-error-shake rounded-2xl border border-[#fda4af]/30 bg-danger/20 px-4 py-6 text-center text-xs font-semibold text-[#fecdd3]">
            {yearError}
          </div>
        ) : isYearly && !hasYearlyData ? (
          <div className="flex min-h-[170px] flex-col items-center justify-center rounded-2xl bg-white/6 px-6 py-10 text-center">
            <p className="text-sm font-bold text-white">No expenses logged in {year} yet</p>
            <p className="mt-1 text-xs text-white/65">
              Once you add expenses in {year}, your full-year story will appear here.
            </p>
          </div>
        ) : !isYearly && !hasMonthlyData ? (
          <div className="flex min-h-[170px] flex-col items-center justify-center rounded-2xl bg-white/6 px-6 py-10 text-center">
            <p className="text-sm font-bold text-white">
              No expenses in {monthLabel} yet
            </p>
            <p className="mt-1 text-xs text-white/65">
              Log an expense to unlock this month&apos;s story, or view your full {year} recap.
            </p>
            <button
              type="button"
              onClick={() => setMode('yearly')}
              className="tactile-press mt-4 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-saffron px-4 text-xs font-bold text-white hover:bg-saffron-dark"
            >
              <Sparkles size={13} />
              <span>View {year} Yearly Wrapped</span>
            </button>
          </div>
        ) : (
          /* Animated Story Slide Viewport */
          <div className="relative min-h-[196px] overflow-hidden rounded-2xl bg-white/7 p-4 ring-1 ring-white/10 sm:p-5">
            {slide === 0 && (
              <div
                key={`s0-${mode}-${sparkleTick}`}
                className={`${slideAnimClass} relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center`}
              >
                <SparkleBurst triggerKey={sparkleTick} />
                <div>
                  <span className="inline-block rounded-lg bg-saffron/25 px-2.5 py-1 text-[11px] font-bold text-saffron-light ring-1 ring-saffron/35">
                    {isYearly
                      ? yearlyWrapped!.persona.label
                      : monthlyWrapped.savingsRatePct !== null &&
                        monthlyWrapped.savingsRatePct >= 20
                      ? 'Smart Saver'
                      : monthlyWrapped.noSpendDays >= 10
                      ? 'Disciplined Month'
                      : 'Active Month'}
                  </span>
                  <p className="mt-2.5 text-xs font-medium text-white/70">
                    {isYearly ? `Total spent across ${year}` : `Total spent in ${monthLabel}`}
                  </p>
                  <p className="privacy-amt mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                    <AnimatedNumber
                      value={isYearly ? yearlyWrapped!.totalSpent : monthlyWrapped.totalSpent}
                    />
                  </p>
                  <p className="mt-1 text-xs text-white/75 tabular-nums">
                    {isYearly
                      ? yearlyWrapped!.persona.tagline
                      : `${monthlyWrapped.transactionCount} entries · Avg ${formatRupees(
                          monthlyWrapped.avgDailySpend
                        )}/day`}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums sm:min-w-[200px]">
                  <div className="rounded-xl bg-white/10 p-3">
                    <p className="text-white/60">Entries</p>
                    <p className="mt-0.5 text-lg font-extrabold text-white">
                      {isYearly
                        ? yearlyWrapped!.transactionCount
                        : monthlyWrapped.transactionCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-3">
                    <p className="text-white/60">{isYearly ? 'Monthly Avg' : 'Daily Avg'}</p>
                    <p className="privacy-amt mt-0.5 text-base font-extrabold text-saffron-light">
                      {formatRupees(
                        isYearly
                          ? yearlyWrapped!.avgMonthlySpend
                          : monthlyWrapped.avgDailySpend
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {slide === 1 && (
              <div key={`s1-${mode}`} className={`${slideAnimClass} flex flex-col gap-3`}>
                <div>
                  <p className="text-xs font-semibold text-saffron-light">
                    Where Your Money Went
                  </p>
                  <h3 className="text-base font-extrabold text-white">
                    Top Categories {isYearly ? `in ${year}` : `in ${monthLabel}`}
                  </h3>
                </div>
                <div className="flex flex-col gap-3">
                  {(isYearly ? yearlyWrapped!.topCategories : monthlyTopCats).map(
                    (cat, idx) => (
                      <div key={cat.name} className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                          <span className="truncate font-bold text-white">
                            {idx + 1}. {cat.name}
                          </span>
                          <span className="privacy-amt shrink-0 font-semibold text-white/85">
                            {formatRupees(cat.amount)} · {cat.sharePct}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                          <div
                            className={`animate-wrapped-bar-x h-full rounded-full bg-gradient-to-r ${
                              BAR_GRADIENTS[idx % BAR_GRADIENTS.length]
                            }`}
                            style={{
                              width: `${Math.max(cat.sharePct, 4)}%`,
                              animationDelay: `${idx * 120}ms`,
                            }}
                          />
                        </div>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            {slide === 2 && (
              <div key={`s2-${mode}`} className={`${slideAnimClass} flex flex-col gap-3`}>
                {isYearly && yearlyWrapped ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-saffron-light">
                          Month-by-Month Rhythm
                        </p>
                        <h3 className="text-base font-extrabold text-white">
                          Your {year} Spending Curve
                        </h3>
                      </div>
                      {yearlyWrapped.peakMonth && (
                        <span className="privacy-amt rounded-lg bg-[#fda4af]/20 px-2 py-1 text-[11px] font-bold text-[#fda4af] tabular-nums">
                          Peak: {yearlyWrapped.peakMonth.label}
                        </span>
                      )}
                    </div>

                    {/* Animated 12-month vertical bars */}
                    <div className="mt-1 flex h-[104px] items-end justify-between gap-1 pt-2">
                      {yearlyWrapped.monthlySeries.map((pt, idx) => {
                        const pct =
                          pt.amount > 0
                            ? Math.max((pt.amount / maxMonthlyBar) * 100, 8)
                            : 4;
                        const isPeak = yearlyWrapped.peakMonth?.month === pt.month;
                        const isQuiet =
                          yearlyWrapped.quietestMonth?.month === pt.month &&
                          pt.amount > 0 &&
                          yearlyWrapped.activeMonths > 1;
                        return (
                          <div
                            key={pt.label}
                            title={`${pt.label} ${year}: ${formatRupees(pt.amount)}`}
                            className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                          >
                            <div className="flex h-full w-full items-end">
                              <div
                                className={`animate-wrapped-bar-y w-full rounded-t-md ${
                                  isPeak
                                    ? 'bg-gradient-to-t from-[#FF6B00] to-[#FDA4AF]'
                                    : isQuiet
                                    ? 'bg-[#6ee7b7]'
                                    : pt.amount > 0
                                    ? 'bg-white/60'
                                    : 'bg-white/15'
                                }`}
                                style={{
                                  height: `${pct}%`,
                                  animationDelay: `${idx * 45}ms`,
                                }}
                              />
                            </div>
                            <span className="text-[9px] font-semibold text-white/65">
                              {pt.label[0]}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                      <div className="rounded-xl bg-white/10 px-3 py-2">
                        <p className="text-[10px] text-white/60">Peak Month</p>
                        <p className="privacy-amt font-bold text-[#fda4af]">
                          {yearlyWrapped.peakMonth
                            ? `${yearlyWrapped.peakMonth.label} · ${formatRupees(
                                yearlyWrapped.peakMonth.amount
                              )}`
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white/10 px-3 py-2">
                        <p className="text-[10px] text-white/60">Lightest Month</p>
                        <p className="privacy-amt font-bold text-[#6ee7b7]">
                          {yearlyWrapped.quietestMonth
                            ? `${yearlyWrapped.quietestMonth.label} · ${formatRupees(
                                yearlyWrapped.quietestMonth.amount
                              )}`
                            : '—'}
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col gap-3.5">
                    <div>
                      <p className="inline-flex items-center gap-1 text-xs font-semibold text-saffron-light">
                        <Calendar size={12} />
                        <span>Peak Spend Moment</span>
                      </p>
                      <h3 className="text-base font-extrabold text-white">
                        Biggest Day in {monthLabel}
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl bg-white/10 p-4">
                        <p className="text-[11px] font-medium text-white/65">
                          Highest single day
                        </p>
                        <p className="privacy-amt mt-1 text-2xl font-extrabold tabular-nums text-[#fda4af]">
                          {monthlyWrapped.biggestDay
                            ? formatRupees(monthlyWrapped.biggestDay.amount)
                            : '—'}
                        </p>
                        <p className="mt-1 text-xs text-white/70 tabular-nums">
                          {monthlyWrapped.biggestDay
                            ? `Day ${monthlyWrapped.biggestDay.day} · ${monthlyWrapped.biggestDay.count} entries`
                            : 'No expenses logged'}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/10 p-4">
                        <p className="text-[11px] font-medium text-white/65">
                          Under-allowance days
                        </p>
                        <p className="mt-1 text-2xl font-extrabold tabular-nums text-[#6ee7b7]">
                          {monthlyWrapped.underAllowanceDays}
                        </p>
                        <p className="mt-1 text-xs text-white/70 tabular-nums">
                          Plus {monthlyWrapped.noSpendDays} zero-spend{' '}
                          {monthlyWrapped.noSpendDays === 1 ? 'day' : 'days'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {slide === 3 && (
              <div key={`s3-${mode}`} className={`${slideAnimClass} flex flex-col gap-3.5`}>
                <div>
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-saffron-light">
                    <Flame size={12} />
                    <span>Streaks &amp; Payment Habits</span>
                  </p>
                  <h3 className="text-base font-extrabold text-white">
                    Your Discipline Scoreboard
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="rounded-2xl bg-white/10 p-4">
                    <p className="text-[11px] text-white/65">Best Streak</p>
                    <p className="mt-1 text-2xl font-extrabold text-saffron-light">
                      {isYearly
                        ? `${yearlyWrapped!.bestNoSpendStreak} days`
                        : `${monthlyWrapped.bestStreak} days`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/65">
                      {isYearly ? 'Longest zero-spend run' : 'Under daily pace'}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-white/10 p-4">
                    <p className="text-[11px] text-white/65">No-Spend Days</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#6ee7b7]">
                      {isYearly
                        ? yearlyWrapped!.noSpendDays
                        : monthlyWrapped.noSpendDays}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/65">
                      {isYearly ? `In ${year}` : `In ${monthLabel}`}
                    </p>
                  </div>
                </div>

                {(isYearly
                  ? yearlyWrapped?.topPaymentMethod
                  : monthlyWrapped.topPaymentMethod) && (
                  <div className="rounded-2xl bg-white/10 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/70">Favorite payment method</span>
                      <span className="font-extrabold text-white">
                        {isYearly
                          ? yearlyWrapped!.topPaymentMethod!.method
                          : monthlyWrapped.topPaymentMethod!.method}{' '}
                        (
                        {isYearly
                          ? yearlyWrapped!.topPaymentMethod!.sharePct
                          : monthlyWrapped.topPaymentMethod!.sharePct}
                        %)
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className="animate-wrapped-bar-x h-full rounded-full bg-gradient-to-r from-[#3A86FF] to-[#6ee7b7]"
                        style={{
                          width: `${
                            isYearly
                              ? yearlyWrapped!.topPaymentMethod!.sharePct
                              : monthlyWrapped.topPaymentMethod!.sharePct
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {slide === 4 && (
              <div
                key={`s4-${mode}`}
                className={`${slideAnimClass} flex flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left`}
              >
                <div className="flex items-center gap-4">
                  <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                    <svg className="h-24 w-24 -rotate-90" viewBox="0 0 88 88">
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        stroke="rgba(255,255,255,0.16)"
                        strokeWidth="8"
                        fill="none"
                      />
                      <circle
                        cx="44"
                        cy="44"
                        r="36"
                        stroke={ringValue >= 0 ? '#6ee7b7' : '#fda4af'}
                        strokeWidth="8"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                        className="transition-[stroke-dashoffset] duration-700 ease-out"
                      />
                    </svg>
                    <span className="absolute text-lg font-extrabold tabular-nums text-white">
                      {ringValue}%
                    </span>
                  </div>
                  <div>
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-saffron-light">
                      <TrendingUp size={12} />
                      <span>{ringLabel}</span>
                    </p>
                    <h3 className="mt-0.5 text-lg font-extrabold text-white">
                      Share Your {isYearly ? year : monthLabel} Recap
                    </h3>
                    <p className="mt-1 text-xs text-white/70">
                      Copy a clean summary or send it on WhatsApp in one tap.
                    </p>
                  </div>
                </div>

                <div className="no-print flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="tactile-press inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-white/14 px-3 text-xs font-semibold text-white ring-1 ring-white/20 hover:bg-white/24"
                  >
                    {copied ? <Check size={14} className="text-[#6ee7b7]" /> : <Copy size={14} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tactile-press inline-flex h-9 items-center gap-1.5 rounded-xl bg-deep-green px-3 text-xs font-bold text-white hover:bg-[#15703e]"
                  >
                    <Share2 size={14} />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    aria-label="Print summary"
                    className="tactile-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/14 text-white ring-1 ring-white/20 hover:bg-white/24"
                  >
                    <Printer size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer slide navigation controls */}
        {(isYearly ? hasYearlyData : hasMonthlyData) && (
          <div className="no-print flex items-center justify-between gap-2 text-xs text-white/75">
            <button
              type="button"
              onClick={() => goToSlide(slide - 1)}
              className="tactile-press inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-2.5 font-semibold text-white hover:bg-white/20"
            >
              <ChevronLeft size={14} />
              <span>Prev</span>
            </button>
            <span className="tabular-nums font-semibold text-white/65">
              {slide + 1} / {SLIDE_COUNT}
            </span>
            <button
              type="button"
              onClick={() => goToSlide(slide + 1)}
              className="tactile-press inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-2.5 font-semibold text-white hover:bg-white/20"
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
