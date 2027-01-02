import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BarChart3,
  Bell,
  CheckCheck,
  Clock,
  Download,
  Inbox,
  Shuffle,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import {
  ALL_MOODS,
  formatHourShort,
  formatRelativeTime,
  MOOD_META,
  NotificationMood,
  PACE_RANGES_MS,
  PERSONALITY_META,
} from '../domain/notificationEngine';
import { AppRoute } from '../types/models';
import { getMoodIcon } from '../utils/notificationIcons';

interface NotificationCenterModalProps {
  onNavigate: (route: AppRoute) => void;
}

type InboxTab = 'inbox' | 'saved' | 'stats';

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  onNavigate,
}) => {
  const {
    inboxOpen,
    setInboxOpen,
    history,
    analytics,
    unreadCount,
    prefs,
    learning,
    nextScheduledAt,
    queuedCount,
    markAsRead,
    markAllRead,
    togglePin,
    snoozeNotification,
    shareQuoteCard,
    clearHistory,
    triggerRandomNow,
    maskText,
  } = useNotifications();

  const [tab, setTab] = useState<InboxTab>('inbox');
  const [filter, setFilter] = useState<'ALL' | NotificationMood>('ALL');

  useEffect(() => {
    if (!inboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inboxOpen, setInboxOpen]);

  const filtered = useMemo(() => {
    const base = tab === 'saved' ? history.filter((item) => item.pinned) : history;
    if (filter === 'ALL') return base;
    return base.filter((item) => item.mood === filter);
  }, [history, filter, tab]);

  const nextHint = useMemo(() => {
    if (!prefs.enabled) return 'Paused';
    if (!nextScheduledAt) return PACE_RANGES_MS[prefs.pace].hint;
    const mins = Math.max(1, Math.round((nextScheduledAt - Date.now()) / 60_000));
    const backoff = learning.consecutiveIgnores >= 6 ? ' · 4× quiet' : learning.consecutiveIgnores >= 3 ? ' · 2× quiet' : '';
    return `Next in ~${mins}m${backoff}`;
  }, [prefs.enabled, prefs.pace, nextScheduledAt, learning.consecutiveIgnores]);

  if (!inboxOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={() => setInboxOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Notification Center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel animate-modal-in flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-divider px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-saffron-container text-saffron">
              <Bell size={17} strokeWidth={2.2} />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-text-primary leading-tight">
                Notifications
              </h2>
              <p className="flex items-center gap-1 text-[11px] font-medium text-text-secondary">
                <Clock size={11} aria-hidden="true" />
                <span>{nextHint}</span>
                <span className="opacity-50">·</span>
                <span>{PERSONALITY_META[prefs.personality].label}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {unreadCount > 0 && tab === 'inbox' && (
              <button
                type="button"
                onClick={markAllRead}
                title="Mark all read"
                aria-label="Mark all read"
                className="btn-satisfy flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-text-secondary hover:bg-surface-variant hover:text-text-primary"
              >
                <CheckCheck size={16} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setInboxOpen(false)}
              aria-label="Close notifications"
              className="btn-satisfy flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-text-secondary hover:bg-surface-variant hover:text-text-primary"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Tab Bar: Inbox · Saved Wisdom · Mood Wrapped */}
        <div className="grid grid-cols-3 gap-1 border-b border-divider bg-surface-variant/35 p-1.5">
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`btn-satisfy inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-[background-color,color] ${
              tab === 'inbox'
                ? 'bg-card-bg text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Inbox size={13} />
            <span>Inbox</span>
            {queuedCount > 0 && (
              <span className="rounded-full bg-saffron px-1.5 text-[9px] font-extrabold text-white">
                {queuedCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`btn-satisfy inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-[background-color,color] ${
              tab === 'saved'
                ? 'bg-card-bg text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Star size={13} fill={tab === 'saved' ? 'currentColor' : 'none'} className={tab === 'saved' ? 'text-saffron' : ''} />
            <span>Saved ({analytics.savedWisdomCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('stats')}
            className={`btn-satisfy inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-[background-color,color] ${
              tab === 'stats'
                ? 'bg-card-bg text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <BarChart3 size={13} />
            <span>Stats</span>
          </button>
        </div>

        {/* Mood Filter Chips (Inbox & Saved tabs) */}
        {tab !== 'stats' && (
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-divider px-4 py-2.5">
            <button
              type="button"
              onClick={() => setFilter('ALL')}
              className={`btn-satisfy h-7 shrink-0 cursor-pointer rounded-full px-3 text-[11px] font-bold whitespace-nowrap ${
                filter === 'ALL'
                  ? 'bg-[#141527] text-white dark:bg-saffron'
                  : 'glass-panel-subtle text-text-secondary hover:text-text-primary'
              }`}
            >
              All
            </button>
            {ALL_MOODS.map((mood) => {
              const meta = MOOD_META[mood];
              const active = filter === mood;
              return (
                <button
                  key={mood}
                  type="button"
                  onClick={() => setFilter(mood)}
                  className={`btn-satisfy h-7 shrink-0 cursor-pointer rounded-full px-3 text-[11px] font-bold whitespace-nowrap ${
                    active
                      ? 'text-white'
                      : 'glass-panel-subtle text-text-secondary hover:text-text-primary'
                  }`}
                  style={active ? { backgroundColor: meta.accent } : undefined}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Content Body */}
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-3">
          {tab === 'stats' ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="glass-panel-subtle rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
                    Total Nudges
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-text-primary tabular-nums">
                    {analytics.totalReceived}
                  </p>
                </div>
                <div className="glass-panel-subtle rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
                    Tap Rate
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-deep-green tabular-nums">
                    {analytics.tapRatePct}%
                  </p>
                </div>
                <div className="glass-panel-subtle rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
                    Peak Active Hour
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-text-primary tabular-nums">
                    {analytics.peakHour !== null ? formatHourShort(analytics.peakHour) : 'Learning…'}
                  </p>
                </div>
                <div className="glass-panel-subtle rounded-2xl p-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-text-secondary">
                    Favorite Mood
                  </p>
                  <p
                    className="mt-1 text-lg font-extrabold"
                    style={{
                      color: analytics.mostTappedMood
                        ? MOOD_META[analytics.mostTappedMood].accent
                        : 'var(--text-primary)',
                    }}
                  >
                    {analytics.mostTappedMood
                      ? MOOD_META[analytics.mostTappedMood].shortLabel
                      : '—'}
                  </p>
                </div>
              </div>

              <div className="glass-panel-subtle flex flex-col gap-2.5 rounded-2xl p-3.5">
                <p className="text-xs font-bold text-text-primary">
                  Adaptive Mood Breakdown
                </p>
                {analytics.moodBreakdown.map((row) => {
                  const meta = MOOD_META[row.mood];
                  return (
                    <div key={row.mood} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span style={{ color: meta.accent }}>{meta.shortLabel}</span>
                        <span className="text-text-secondary tabular-nums">
                          {row.tapped}/{row.shown} tapped ({row.ratePct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-divider/60">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(row.shown > 0 ? 6 : 0, row.ratePct))}%`,
                            backgroundColor: meta.accent,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="glass-panel-subtle flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-[11px] font-medium text-text-secondary">
                <span>Burst alerts tucked quietly</span>
                <span className="font-bold text-text-primary tabular-nums">
                  {analytics.suppressedBurstCount}
                </span>
              </div>
              <div className="glass-panel-subtle flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-[11px] font-medium text-text-secondary">
                <span>Anti-repeat recent pool</span>
                <span className="font-bold text-text-primary tabular-nums">
                  {analytics.recentPoolSize} unique IDs
                </span>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-variant text-text-secondary">
                {tab === 'saved' ? <Star size={20} /> : <Bell size={20} />}
              </span>
              <p className="mt-3 text-sm font-bold text-text-primary">
                {tab === 'saved' ? 'No saved wisdom yet' : 'No nudges here yet'}
              </p>
              <p className="mt-1 max-w-[240px] text-xs text-text-secondary">
                {tab === 'saved'
                  ? 'Tap the star icon on any favorite nudge to bookmark and share it here.'
                  : 'Tap below to receive an instant mood nudge right now.'}
              </p>
              {tab !== 'saved' && (
                <button
                  type="button"
                  onClick={() => triggerRandomNow(filter === 'ALL' ? undefined : filter)}
                  className="btn-satisfy mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-saffron px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-saffron-dark"
                >
                  <Shuffle size={13} />
                  <span>Send random nudge</span>
                </button>
              )}
            </div>
          ) : (
            filtered.map((item) => {
              const meta = MOOD_META[item.mood];
              const Icon = getMoodIcon(item.mood);
              const isSnoozed = Boolean(item.snoozedUntil && item.snoozedUntil > Date.now());
              return (
                <div
                  key={item.id}
                  onClick={() => markAsRead(item.id, true)}
                  className={`glass-panel-subtle animate-row-enter flex items-start gap-3 rounded-2xl p-3 transition-colors ${
                    item.read ? 'opacity-85' : 'ring-1 ring-saffron/25'
                  }`}
                >
                  <span
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: meta.bgLight, color: meta.accent }}
                    aria-hidden="true"
                  >
                    <Icon size={16} strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wide uppercase"
                        style={{ color: meta.accent }}
                      >
                        {meta.shortLabel}
                        {isSnoozed && (
                          <span className="rounded bg-family-blue/15 px-1 text-[9px] text-family-blue">
                            Snoozed
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] font-medium tabular-nums text-text-secondary">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-bold text-text-primary">
                      {maskText(item.title)}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-text-secondary">
                      {maskText(item.body)}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {item.actionLabel && item.actionRoute && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            markAsRead(item.id, true);
                            setInboxOpen(false);
                            onNavigate(item.actionRoute!);
                          }}
                          className="btn-satisfy inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold text-white"
                          style={{ backgroundColor: meta.accent }}
                        >
                          <span>{item.actionLabel}</span>
                          <ArrowRight size={10} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePin(item.id);
                        }}
                        aria-label={item.pinned ? 'Unpin' : 'Save wisdom'}
                        className={`btn-satisfy inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg bg-surface-variant/70 ${
                          item.pinned ? 'text-saffron' : 'text-text-secondary hover:text-saffron'
                        }`}
                      >
                        <Star size={11} fill={item.pinned ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          snoozeNotification(item.id, 60);
                        }}
                        aria-label="Snooze 1 hour"
                        title="Snooze 1h"
                        className="btn-satisfy inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg bg-surface-variant/70 text-text-secondary hover:text-text-primary"
                      >
                        <Clock size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void shareQuoteCard(item);
                        }}
                        aria-label="Download shareable quote card"
                        title="Download PNG Quote Card"
                        className="btn-satisfy inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg bg-surface-variant/70 text-text-secondary hover:text-text-primary"
                      >
                        <Download size={11} />
                      </button>
                    </div>
                  </div>
                  {!item.read && (
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-saffron"
                    />
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 border-t border-divider px-4 py-3">
          <button
            type="button"
            onClick={() => triggerRandomNow(filter === 'ALL' ? undefined : filter)}
            className="btn-satisfy inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-saffron px-3.5 text-xs font-bold text-white hover:bg-saffron-dark"
          >
            <Shuffle size={13} />
            <span>Send Random Nudge</span>
          </button>
          {history.length > 0 && (
            <button
              type="button"
              onClick={clearHistory}
              aria-label="Clear notification history"
              title="Clear unpinned history"
              className="btn-satisfy flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-surface-variant text-text-secondary hover:bg-danger-bg hover:text-danger"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
