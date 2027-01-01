import React, { useState } from 'react';
import {
  CalendarClock,
  FolderPlus,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import familyMomentImg from '../../assets/images/vaulto_family_moment_1798800445061.jpg';
import { formatRupees } from '../../utils/formatters';

type ShowcaseTab = 'pace' | 'wrapped' | 'folder';

const TABS: { id: ShowcaseTab; label: string }[] = [
  { id: 'pace', label: 'Daily Pace' },
  { id: 'wrapped', label: 'Wrapped Stories' },
  { id: 'folder', label: 'Spend Folder' },
];

const QUICK_SPENDS = [
  { label: 'Chai', amount: 120 },
  { label: 'Groceries', amount: 640 },
  { label: 'Cab', amount: 380 },
];

export const FirstUserShowcase: React.FC = () => {
  const [tab, setTab] = useState<ShowcaseTab>('pace');
  const [imgFailed, setImgFailed] = useState(false);

  // Interactive Safe Daily Spend simulator state
  const [monthlyBudget, setMonthlyBudget] = useState(45000);
  const spentSoFar = Math.round(monthlyBudget * 0.42);
  const remaining = Math.max(0, monthlyBudget - spentSoFar);
  const daysLeft = 14;
  const safePerDay = Math.round(remaining / daysLeft);

  // Interactive Wrapped mini-deck state
  const [wrappedMode, setWrappedMode] = useState<'monthly' | 'yearly'>('yearly');

  // Interactive Spend Test Folder state (counts UP only, never negative)
  const [folderItems, setFolderItems] = useState<
    { id: number; label: string; amount: number }[]
  >([
    { id: 1, label: 'Morning coffee', amount: 240 },
    { id: 2, label: 'Metro pass', amount: 500 },
  ]);
  const folderTotal = folderItems.reduce((sum, item) => sum + item.amount, 0);
  const folderTarget = 2000;
  const folderFillPct = Math.min(100, Math.round((folderTotal / folderTarget) * 100));

  const addDemoSpend = (label: string, amount: number) => {
    setFolderItems((prev) => [
      { id: Date.now() + prev.length, label, amount },
      ...prev.slice(0, 4),
    ]);
  };

  return (
    <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
      {/* Left: Warm Lifestyle Editorial Photography Card */}
      <div className="relative flex min-h-[300px] overflow-hidden rounded-[28px] lg:col-span-6 lg:min-h-[420px]">
        {!imgFailed ? (
          <img
            src={familyMomentImg}
            alt="Family smiling around a sunlit dining table while planning household expenses together"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center transition-transform duration-700 ease-out hover:scale-[1.03]"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2B3355] via-[#1B2240] to-[#111528] text-white/40"
          >
            <Users size={64} strokeWidth={1.3} />
          </div>
        )}

        {/* Measured readability scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/32 to-transparent"
        />

        <div className="relative z-10 mt-auto p-6 text-white sm:p-8">
          <p className="text-xs font-semibold text-saffron-light">
            Designed for Real Homes
          </p>
          <h3 className="mt-1.5 max-w-md text-2xl font-extrabold leading-snug tracking-tight text-balance">
            Money conversations feel lighter when everyone sees the same calm picture.
          </h3>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-white/80 sm:text-sm">
            Shared groceries and utility bills stay organized in Family Space while personal coffee runs, gifts, and salary stay strictly private.
          </p>
        </div>
      </div>

      {/* Right: Try-It-Live Interactive Preview Panel */}
      <div className="glass-panel flex flex-col justify-between rounded-[28px] p-6 sm:p-7 lg:col-span-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-saffron">Try Before You Sign In</p>
              <h3 className="mt-0.5 text-xl font-extrabold tracking-tight text-text-primary">
                Interactive Feature Preview
              </h3>
            </div>

            <div
              role="tablist"
              aria-label="Feature preview switcher"
              className="flex items-center gap-1 rounded-xl bg-surface-variant p-1"
            >
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`whitespace-nowrap shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                    tab === t.id
                      ? 'bg-card-bg text-text-primary shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Active Tab Stage */}
          <div className="mt-6 min-h-[225px]">
            {tab === 'pace' && (
              <div key="pace" className="animate-fade-in flex flex-col gap-5">
                <div className="flex items-start justify-between gap-4 border-b border-divider pb-5">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                      <CalendarClock size={14} className="text-deep-green" aria-hidden="true" />
                      <span>Safe Daily Spend · {daysLeft} days left</span>
                    </p>
                    <p className="mt-1.5 text-4xl font-extrabold tracking-tight tabular-nums text-text-primary">
                      {formatRupees(safePerDay)}
                      <span className="ml-1 text-sm font-semibold text-text-secondary">
                        / day
                      </span>
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-[11px] font-medium text-text-secondary">Remaining</p>
                    <p className="mt-0.5 text-lg font-extrabold text-deep-green">
                      {formatRupees(remaining)}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold tabular-nums">
                    <label htmlFor="landing-budget-slider" className="text-text-secondary">
                      Slide a sample monthly budget
                    </label>
                    <span className="font-extrabold text-text-primary">
                      {formatRupees(monthlyBudget)}
                    </span>
                  </div>
                  <input
                    id="landing-budget-slider"
                    type="range"
                    min={15000}
                    max={150000}
                    step={5000}
                    value={monthlyBudget}
                    onChange={(e) => setMonthlyBudget(Number(e.target.value))}
                    className="vaulto-slider w-full"
                  />
                  <div className="mt-2 flex items-center justify-between text-[11px] text-text-secondary tabular-nums">
                    <span>₹15,000</span>
                    <span>Spent so far: {formatRupees(spentSoFar)} (42%)</span>
                    <span>₹1,50,000</span>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-text-secondary">
                  Vaulto recalculates your safe daily allowance automatically every time you or a family member logs an expense.
                </p>
              </div>
            )}

            {tab === 'wrapped' && (
              <div
                key="wrapped"
                className="animate-fade-in overflow-hidden rounded-2xl bg-[#141527] p-5 text-white"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-saffron-light">
                    <Sparkles size={13} aria-hidden="true" />
                    <span>{wrappedMode === 'yearly' ? '2026 Yearly Wrapped' : 'Monthly Wrapped'}</span>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5">
                    {(['monthly', 'yearly'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWrappedMode(m)}
                        className={`whitespace-nowrap shrink-0 cursor-pointer rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                          wrappedMode === m
                            ? 'bg-white text-[#141527]'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {m === 'monthly' ? 'Monthly' : 'Yearly'}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="mt-4 text-xs text-white/65">
                  {wrappedMode === 'yearly' ? 'Full-year household snapshot' : 'Top spending rhythm'}
                </p>
                <p className="mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums">
                  {wrappedMode === 'yearly' ? '₹4,82,600' : '₹38,420'}
                </p>

                <div className="mt-4 flex flex-col gap-2.5 text-xs tabular-nums">
                  {[
                    {
                      name: 'Groceries & Dining',
                      pct: wrappedMode === 'yearly' ? 38 : 42,
                      color: 'from-[#FF6B00] to-[#FF9B4A]',
                    },
                    {
                      name: 'Home & Utilities',
                      pct: wrappedMode === 'yearly' ? 29 : 26,
                      color: 'from-[#3A86FF] to-[#6AAEFF]',
                    },
                    {
                      name: 'Travel & Leisure',
                      pct: wrappedMode === 'yearly' ? 18 : 16,
                      color: 'from-[#1B8A4E] to-[#6EE7B7]',
                    },
                  ].map((item, idx) => (
                    <div key={item.name} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-white/90">{item.name}</span>
                        <span className="text-white/75">{item.pct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                        <div
                          key={`${wrappedMode}-${item.name}`}
                          className={`animate-wrapped-bar-x h-full rounded-full bg-gradient-to-r ${item.color}`}
                          style={{
                            width: `${item.pct}%`,
                            animationDelay: `${idx * 90}ms`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'folder' && (
              <div key="folder" className="animate-fade-in flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4 border-b border-divider pb-4">
                  <div>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                      <FolderPlus size={14} className="text-saffron" aria-hidden="true" />
                      <span>Weekend Trip · Count-Up Folder</span>
                    </p>
                    <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums text-text-primary">
                      {formatRupees(folderTotal)}
                      <span className="ml-1.5 text-xs font-semibold text-text-secondary">
                        spent
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-text-secondary tabular-nums">
                      {folderTotal > folderTarget
                        ? `${formatRupees(folderTotal - folderTarget)} above optional ${formatRupees(folderTarget)} target`
                        : `Optional target: ${formatRupees(folderTarget)} · Never shows negative`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFolderItems([])}
                    aria-label="Reset sample folder"
                    className="tactile-press inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-divider bg-card-bg text-text-secondary hover:text-text-primary"
                  >
                    <RotateCcw size={13} />
                  </button>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-variant">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      folderTotal > folderTarget ? 'bg-saffron' : 'bg-deep-green'
                    }`}
                    style={{ width: `${folderFillPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {QUICK_SPENDS.map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => addDemoSpend(q.label, q.amount)}
                      className="tactile-press inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-divider bg-card-bg px-3 text-xs font-bold text-text-primary hover:border-saffron/50"
                    >
                      <Plus size={12} className="text-saffron" />
                      <span>
                        {q.label} {formatRupees(q.amount)}
                      </span>
                    </button>
                  ))}
                </div>

                {folderItems.length > 0 && (
                  <p className="truncate text-[11px] text-text-secondary tabular-nums">
                    Latest: {folderItems.slice(0, 3).map((i) => `${i.label} (${formatRupees(i.amount)})`).join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <p className="mt-5 border-t border-divider pt-4 text-xs text-text-secondary">
          Live interactive sample <span aria-hidden="true">·</span> Real data stays private to your Google account
        </p>
      </div>
    </div>
  );
};
