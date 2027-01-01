import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FolderPlus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { addAmounts, sumAmounts } from '../domain/money';
import { formatDate, formatRupees, generateId, sanitizeNumericInput } from '../utils/formatters';
import { AnimatedNumber } from './AnimatedNumber';
import { LiquidButton } from './LiquidButton';

export interface SpendTestEntry {
  id: string;
  label: string;
  amount: number;
  createdAt: number;
}

export interface SpendTestFolder {
  id: string;
  name: string;
  targetAmount: number; // 0 = no target limit set (open spend-up tracking)
  entries: SpendTestEntry[];
  createdAt: number;
}

interface SpendTestTrackerProps {
  uid: string | null;
  suggestedTarget?: number;
  onShowToast: (
    text: string,
    tone?: 'success' | 'info' | 'warning'
  ) => void;
}

function getStorageKey(uid: string | null): string {
  return `vaulto_spend_folders_${uid || 'guest'}`;
}

function readFolders(uid: string | null): SpendTestFolder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is SpendTestFolder =>
        f &&
        typeof f.id === 'string' &&
        typeof f.name === 'string' &&
        typeof f.targetAmount === 'number' &&
        Array.isArray(f.entries)
    );
  } catch {
    return [];
  }
}

function writeFolders(uid: string | null, folders: SpendTestFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(folders));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/**
 * Spend Test Folder tracker:
 * Starts empty so the user only logs what they spend.
 * Strictly counts UP total spent and never displays a negative/minus balance against the set target.
 */
export const SpendTestTracker: React.FC<SpendTestTrackerProps> = ({
  uid,
  suggestedTarget = 0,
  onShowToast,
}) => {
  const [folders, setFolders] = useState<SpendTestFolder[]>(() => readFolders(uid));
  const [activeId, setActiveId] = useState<string>(() => readFolders(uid)[0]?.id ?? '');

  // Reload when uid switches
  useEffect(() => {
    const loaded = readFolders(uid);
    setFolders(loaded);
    setActiveId(loaded[0]?.id ?? '');
  }, [uid]);

  // Persist changes
  useEffect(() => {
    writeFolders(uid, folders);
  }, [uid, folders]);

  // New folder modal/inline form
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderTarget, setNewFolderTarget] = useState('');
  const [folderError, setFolderError] = useState<{ text: string; key: number } | null>(null);

  // Target edit state
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetDraft, setTargetDraft] = useState('');
  const [targetError, setTargetError] = useState<{ text: string; key: number } | null>(null);

  // Log spend entry form
  const [entryLabel, setEntryLabel] = useState('');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryError, setEntryError] = useState<{ text: string; key: number } | null>(null);

  // Inline confirm actions
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === activeId) ?? folders[0] ?? null,
    [folders, activeId]
  );

  const totalSpent = useMemo(
    () => (activeFolder ? sumAmounts(activeFolder.entries.map((e) => e.amount)) : 0),
    [activeFolder]
  );

  const targetAmount = activeFolder?.targetAmount ?? 0;
  const pctUsed =
    targetAmount > 0 ? Math.min((totalSpent / targetAmount) * 100, 100) : 0;
  const rawPct =
    targetAmount > 0 ? Math.round((totalSpent / targetAmount) * 100) : 0;
  const overTargetAmount =
    targetAmount > 0 && totalSpent > targetAmount
      ? totalSpent - targetAmount
      : 0;

  const avgEntry = useMemo(() => {
    if (!activeFolder || activeFolder.entries.length === 0) return 0;
    return Math.round(totalSpent / activeFolder.entries.length);
  }, [activeFolder, totalSpent]);

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) {
      setFolderError({ text: 'Enter a name for your spend folder.', key: Date.now() });
      return;
    }
    const parsedTarget = newFolderTarget.trim() ? Number(newFolderTarget) : 0;
    if (
      newFolderTarget.trim() &&
      (!Number.isFinite(parsedTarget) || parsedTarget <= 0)
    ) {
      setFolderError({
        text: 'Target amount must be greater than ₹0 (or leave it blank).',
        key: Date.now(),
      });
      return;
    }

    const folder: SpendTestFolder = {
      id: generateId(),
      name: name.slice(0, 40),
      targetAmount: Math.min(Math.round(parsedTarget || 0), 10_000_000),
      entries: [],
      createdAt: Date.now(),
    };
    setFolders((prev) => [folder, ...prev]);
    setActiveId(folder.id);
    setNewFolderName('');
    setNewFolderTarget('');
    setFolderError(null);
    setShowNewFolder(false);
    setConfirmDelete(false);
    setConfirmReset(false);
    onShowToast(
      folder.targetAmount > 0
        ? `Created “${folder.name}” folder (${formatRupees(folder.targetAmount)} target)`
        : `Created empty “${folder.name}” spend folder`
    );
  };

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFolder) return;
    const trimmed = targetDraft.trim();
    const num = trimmed ? Number(trimmed) : 0;
    if (trimmed && (!Number.isFinite(num) || num <= 0)) {
      setTargetError({
        text: 'Enter a valid amount above ₹0, or clear it to remove the target.',
        key: Date.now(),
      });
      return;
    }
    const cleanTarget = Math.min(Math.round(num || 0), 10_000_000);
    setFolders((prev) =>
      prev.map((f) =>
        f.id === activeFolder.id ? { ...f, targetAmount: cleanTarget } : f
      )
    );
    setEditingTarget(false);
    setTargetError(null);
    onShowToast(
      cleanTarget > 0
        ? `Target updated to ${formatRupees(cleanTarget)}`
        : 'Target cleared — tracking total spent freely'
    );
  };

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFolder) return;
    const amount = Number(entryAmount);
    if (!entryAmount.trim() || !Number.isFinite(amount) || amount <= 0) {
      setEntryError({
        text: 'Please enter a valid spend amount greater than ₹0.',
        key: Date.now(),
      });
      return;
    }
    if (amount > 10_000_000) {
      setEntryError({
        text: 'Amount cannot exceed ₹1,00,00,000.',
        key: Date.now(),
      });
      return;
    }
    const label = entryLabel.trim() || `Spend #${activeFolder.entries.length + 1}`;
    const entry: SpendTestEntry = {
      id: generateId(),
      label: label.slice(0, 60),
      amount: Math.round(amount * 100) / 100,
      createdAt: Date.now(),
    };
    const nextTotal = addAmounts(totalSpent, entry.amount);
    setFolders((prev) =>
      prev.map((f) =>
        f.id === activeFolder.id ? { ...f, entries: [entry, ...f.entries] } : f
      )
    );
    setEntryLabel('');
    setEntryAmount('');
    setEntryError(null);
    onShowToast(`Added ${formatRupees(entry.amount)} · Total spent ${formatRupees(nextTotal)}`);
  };

  const handleDeleteEntry = (entryId: string) => {
    if (!activeFolder) return;
    setFolders((prev) =>
      prev.map((f) =>
        f.id === activeFolder.id
          ? { ...f, entries: f.entries.filter((en) => en.id !== entryId) }
          : f
      )
    );
    onShowToast('Removed entry', 'info');
  };

  const handleResetFolder = () => {
    if (!activeFolder) return;
    setFolders((prev) =>
      prev.map((f) => (f.id === activeFolder.id ? { ...f, entries: [] } : f))
    );
    setConfirmReset(false);
    onShowToast(`Cleared all entries in “${activeFolder.name}”`, 'info');
  };

  const handleDeleteFolder = () => {
    if (!activeFolder) return;
    const removedName = activeFolder.name;
    const next = folders.filter((f) => f.id !== activeFolder.id);
    setFolders(next);
    setActiveId(next[0]?.id ?? '');
    setConfirmDelete(false);
    onShowToast(`Deleted “${removedName}” folder`, 'info');
  };

  const openNewFolderForm = (prefillTarget?: number) => {
    setShowNewFolder(true);
    setFolderError(null);
    setNewFolderTarget(prefillTarget && prefillTarget > 0 ? String(Math.round(prefillTarget)) : '');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Folder Selector & Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
          {folders.map((folder) => {
            const isActive = folder.id === activeFolder?.id;
            const fSpent = sumAmounts(folder.entries.map((en) => en.amount));
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  setActiveId(folder.id);
                  setEditingTarget(false);
                  setConfirmReset(false);
                  setConfirmDelete(false);
                  setEntryError(null);
                }}
                className={`tactile-press inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-[#141527] text-white shadow-sm dark:bg-saffron'
                    : 'glass-panel-subtle text-text-secondary hover:text-text-primary'
                }`}
              >
                <span className="max-w-[130px] truncate">{folder.name}</span>
                <span
                  className={`privacy-amt tabular-nums text-[11px] ${
                    isActive ? 'text-white/80' : 'text-saffron-dark dark:text-saffron-light'
                  }`}
                >
                  {formatRupees(fSpent)}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() =>
            showNewFolder ? setShowNewFolder(false) : openNewFolderForm(suggestedTarget)
          }
          className="tactile-press inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-saffron px-3 text-xs font-bold text-white shadow-sm hover:bg-saffron-dark"
        >
          {showNewFolder ? <X size={14} /> : <FolderPlus size={14} />}
          <span>{showNewFolder ? 'Close' : 'New Folder'}</span>
        </button>
      </div>

      {/* Create New Empty Folder Panel */}
      {showNewFolder && (
        <form
          onSubmit={handleCreateFolder}
          className="glass-panel animate-modal-in flex flex-col gap-3 rounded-[22px] p-4"
        >
          <div>
            <h3 className="text-sm font-bold text-text-primary">
              Create Empty Spend Folder
            </h3>
            <p className="text-xs text-text-secondary">
              Starts at ₹0 spent. Track only what you spend — no minus balance, just clear totals.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-text-secondary">
                Folder Name
              </span>
              <input
                type="text"
                autoFocus
                maxLength={40}
                placeholder="e.g. Weekend Trip, Shopping Test"
                value={newFolderName}
                onChange={(e) => {
                  setNewFolderName(e.target.value);
                  if (folderError) setFolderError(null);
                }}
                className="glass-input h-10 rounded-xl px-3 text-sm font-semibold text-text-primary outline-none focus:border-saffron"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-text-secondary">
                Target Amount (₹, optional)
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Optional cap"
                value={newFolderTarget}
                onChange={(e) => {
                  setNewFolderTarget(
                    sanitizeNumericInput(e.target.value, { maxDigits: 8 })
                  );
                  if (folderError) setFolderError(null);
                }}
                className="glass-input h-10 rounded-xl px-3 text-sm font-bold tabular-nums text-text-primary outline-none focus:border-saffron"
              />
            </label>
          </div>
          {folderError && (
            <p
              key={folderError.key}
              role="alert"
              className="animate-error-shake text-xs font-semibold text-danger"
            >
              {folderError.text}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewFolder(false)}
              className="tactile-press h-9 cursor-pointer rounded-xl bg-surface-variant px-3 text-xs font-semibold text-text-secondary"
            >
              Cancel
            </button>
            <LiquidButton type="submit" variant="primary" className="h-9 rounded-xl px-4 text-xs">
              <FolderPlus size={13} />
              <span>Create Folder</span>
            </LiquidButton>
          </div>
        </form>
      )}

      {/* Empty State — No Folders Yet */}
      {!activeFolder && !showNewFolder && (
        <section className="glass-panel animate-rise-in flex flex-col items-center justify-center rounded-[24px] px-6 py-12 text-center">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-saffron-container text-saffron"
            aria-hidden="true"
          >
            <FolderPlus size={24} strokeWidth={2} />
          </span>
          <h3 className="mt-3 text-base font-bold text-text-primary">
            Start a Spend Test Folder
          </h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-text-secondary">
            Create an empty folder with an optional target amount. Add expenses as you go to see exactly how much you&apos;ve spent — never subtracted into negative numbers.
          </p>
          <LiquidButton
            variant="saffron"
            onClick={() => openNewFolderForm(suggestedTarget)}
            className="mt-5 h-11 rounded-2xl px-5 text-xs"
          >
            <FolderPlus size={15} />
            <span>Create Empty Folder</span>
          </LiquidButton>
        </section>
      )}

      {/* Active Folder Card + Entry Logger */}
      {activeFolder && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          {/* Left: Total Spent Card (NO MINUS!) */}
          <section className="glass-dark relative flex flex-col gap-4 overflow-hidden rounded-[26px] p-5 text-white md:col-span-5">
            <div className="bg-card-grid pointer-events-none absolute inset-0 opacity-45" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-14 h-44 w-44 rounded-full bg-saffron/25 blur-3xl"
            />
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-white/65">
                  Spend Test Folder
                </p>
                <h3 className="mt-0.5 truncate text-lg font-extrabold tracking-tight">
                  {activeFolder.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTargetDraft(targetAmount > 0 ? String(Math.round(targetAmount)) : '');
                  setTargetError(null);
                  setEditingTarget((prev) => !prev);
                }}
                className="tactile-press inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-white/14 px-2.5 text-[11px] font-semibold text-white ring-1 ring-white/20 hover:bg-white/22"
              >
                <Pencil size={11} />
                <span>{targetAmount > 0 ? 'Edit Target' : 'Set Target'}</span>
              </button>
            </div>

            {editingTarget && (
              <form
                onSubmit={handleSaveTarget}
                className="animate-modal-in relative z-10 flex flex-col gap-2 rounded-2xl bg-black/25 p-2.5 ring-1 ring-white/20"
              >
                <div className="flex items-center gap-2">
                  <span className="pl-1 text-sm font-bold text-white/75">₹</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    placeholder="Blank = no target"
                    value={targetDraft}
                    onChange={(e) => {
                      setTargetDraft(
                        sanitizeNumericInput(e.target.value, { maxDigits: 8 })
                      );
                      if (targetError) setTargetError(null);
                    }}
                    className="h-9 min-w-0 flex-1 rounded-xl bg-white/15 px-3 text-sm font-bold tabular-nums text-white placeholder:text-white/50 outline-none focus:bg-white/22"
                  />
                  <button
                    type="submit"
                    aria-label="Save target"
                    className="tactile-press flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white text-[#141527]"
                  >
                    <Check size={15} strokeWidth={2.6} />
                  </button>
                </div>
                {targetError && (
                  <p
                    key={targetError.key}
                    role="alert"
                    className="animate-error-shake px-1 text-[11px] font-semibold text-[#fda4af]"
                  >
                    {targetError.text}
                  </p>
                )}
              </form>
            )}

            <div className="relative z-10 my-1">
              <p className="text-xs font-medium text-white/70">Total Spent</p>
              <p className="privacy-amt mt-0.5 text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl">
                <AnimatedNumber value={totalSpent} />
              </p>
              <p className="mt-1 text-xs text-white/75 tabular-nums">
                {targetAmount > 0 ? (
                  overTargetAmount > 0 ? (
                    <>
                      Target was {formatRupees(targetAmount)} ·{' '}
                      <span className="font-bold text-[#fda4af]">
                        {formatRupees(overTargetAmount)} above target
                      </span>
                    </>
                  ) : (
                    <>
                      Target set: {formatRupees(targetAmount)} · {rawPct}% used
                    </>
                  )
                ) : (
                  'Counting up every rupee spent — no target cap set'
                )}
              </p>
            </div>

            {targetAmount > 0 && (
              <div className="relative z-10">
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className={`h-full rounded-full transition-[width] duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      overTargetAmount > 0
                        ? 'bar-fill-over bg-[#fb7185]'
                        : pctUsed >= 85
                        ? 'bar-fill-glow bg-saffron-light'
                        : 'bg-[#6ee7b7]'
                    }`}
                    style={{ width: `${pctUsed}%` }}
                  />
                </div>
              </div>
            )}

            <div className="relative z-10 grid grid-cols-2 gap-2 border-t border-white/12 pt-3 text-xs tabular-nums">
              <div>
                <p className="text-white/60">Entries</p>
                <p className="mt-0.5 text-sm font-bold text-white">
                  {activeFolder.entries.length}
                </p>
              </div>
              <div>
                <p className="text-white/60">Avg per item</p>
                <p className="privacy-amt mt-0.5 text-sm font-bold text-white">
                  {formatRupees(avgEntry)}
                </p>
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-1">
              {!confirmReset ? (
                <button
                  type="button"
                  disabled={activeFolder.entries.length === 0}
                  onClick={() => {
                    setConfirmReset(true);
                    setConfirmDelete(false);
                  }}
                  className="tactile-press inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-2.5 text-[11px] font-semibold text-white/85 hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              ) : (
                <div className="animate-modal-in flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="h-7 cursor-pointer rounded-lg bg-white/15 px-2 text-[11px] font-semibold text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleResetFolder}
                    className="h-7 cursor-pointer rounded-lg bg-saffron px-2.5 text-[11px] font-bold text-white"
                  >
                    Clear All
                  </button>
                </div>
              )}

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(true);
                    setConfirmReset(false);
                  }}
                  className="tactile-press inline-flex h-8 cursor-pointer items-center gap-1 rounded-xl bg-white/10 px-2.5 text-[11px] font-semibold text-[#fda4af] hover:bg-danger/30 hover:text-white"
                >
                  <Trash2 size={12} />
                  <span>Delete Folder</span>
                </button>
              ) : (
                <div className="animate-modal-in flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-7 cursor-pointer rounded-lg bg-white/15 px-2 text-[11px] font-semibold text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteFolder}
                    className="h-7 cursor-pointer rounded-lg bg-danger px-2.5 text-[11px] font-bold text-white"
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Right: Add Spend + List */}
          <section className="glass-panel flex flex-col gap-4 rounded-[24px] p-5 md:col-span-7">
            <div>
              <h3 className="text-base font-bold text-text-primary">
                Add Spend to Folder
              </h3>
              <p className="text-xs text-text-secondary">
                Log each purchase here to track total spending separately from your main ledger.
              </p>
            </div>

            <form onSubmit={handleAddEntry} className="flex flex-col gap-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px_auto]">
                <input
                  type="text"
                  maxLength={60}
                  placeholder="What did you spend on?"
                  value={entryLabel}
                  onChange={(e) => setEntryLabel(e.target.value)}
                  className="glass-input h-11 rounded-xl px-3.5 text-sm font-medium text-text-primary outline-none focus:border-saffron"
                />
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-bold text-text-secondary">
                    ₹
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Amount"
                    value={entryAmount}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === '' || /^\d{0,7}(\.\d{0,2})?$/.test(v)) {
                        setEntryAmount(v);
                        if (entryError) setEntryError(null);
                      }
                    }}
                    className={`glass-input h-11 w-full rounded-xl pr-3 pl-7 text-sm font-extrabold tabular-nums text-text-primary outline-none ${
                      entryError ? 'border-danger' : 'focus:border-saffron'
                    }`}
                  />
                </div>
                <LiquidButton
                  type="submit"
                  variant="saffron"
                  className="h-11 rounded-xl px-4 text-xs"
                >
                  <Plus size={15} />
                  <span>Add</span>
                </LiquidButton>
              </div>
              {entryError && (
                <p
                  key={entryError.key}
                  role="alert"
                  className="animate-error-shake text-xs font-semibold text-danger"
                >
                  {entryError.text}
                </p>
              )}
            </form>

            {activeFolder.entries.length === 0 ? (
              <div className="glass-panel-subtle flex flex-col items-center justify-center rounded-2xl py-10 text-center">
                <p className="text-sm font-bold text-text-primary">
                  Folder is empty
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  Add your first spend above to start counting up.
                </p>
              </div>
            ) : (
              <div className="flex max-h-[300px] flex-col gap-2 overflow-y-auto pr-0.5">
                {activeFolder.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="glass-panel-subtle animate-rise-in flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text-primary">
                        {entry.label}
                      </p>
                      <p className="text-[11px] text-text-secondary tabular-nums">
                        {formatDate(entry.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="privacy-amt text-sm font-extrabold tabular-nums text-text-primary">
                        {formatRupees(entry.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteEntry(entry.id)}
                        aria-label={`Remove ${entry.label}`}
                        className="tactile-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-text-secondary/60 hover:bg-danger-bg hover:text-danger"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
