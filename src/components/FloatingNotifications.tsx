import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BellOff,
  BellRing,
  Clock,
  Flame,
  Sparkles,
  Star,
  Trophy,
  Wind,
  X,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import {
  MOOD_META,
  NotificationMood,
  ValutoNotification,
} from '../domain/notificationEngine';
import { AppRoute } from '../types/models';

const AUTO_DISMISS_MS = 7500;

export function getMoodIcon(mood: NotificationMood) {
  switch (mood) {
    case 'motivation':
      return Flame;
    case 'calm':
      return Wind;
    case 'playful':
      return Sparkles;
    case 'reminder':
      return BellRing;
    case 'celebration':
      return Trophy;
  }
}

interface FloatingCardProps {
  item: ValutoNotification;
  stackIndex: number;
  expanded: boolean;
  onDismiss: (id: string, userDismissed?: boolean) => void;
  onAction: (item: ValutoNotification) => void;
  onSnooze: (id: string, minutes: number) => void;
  onPin: (id: string) => void;
  onMuteMood: (mood: NotificationMood) => void;
  onQuickAction: (item: ValutoNotification, action: NonNullable<ValutoNotification['quickActions']>[number]) => void;
  maskText: (text: string) => string;
}

const FloatingCard: React.FC<FloatingCardProps> = ({
  item,
  stackIndex,
  expanded,
  onDismiss,
  onAction,
  onSnooze,
  onPin,
  onMuteMood,
  onQuickAction,
  maskText,
}) => {
  const [paused, setPaused] = useState(false);
  const [offsetX, setOffsetX] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [showSnoozeMenu, setShowSnoozeMenu] = useState(false);
  const startXRef = useRef<number | null>(null);
  const longPressRef = useRef<number | null>(null);
  const remainingRef = useRef(AUTO_DISMISS_MS);
  const startedAtRef = useRef(Date.now());
  const timerRef = useRef<number | null>(null);

  const meta = MOOD_META[item.mood];
  const Icon = getMoodIcon(item.mood);
  const isCritical = item.priority === 'critical';

  const closeCard = (userDismissed = false) => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => onDismiss(item.id, userDismissed), 220);
  };

  useEffect(() => {
    if (paused || exiting || showSnoozeMenu || stackIndex > 0) return;
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      closeCard(false);
    }, remainingRef.current);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      remainingRef.current = Math.max(
        400,
        remainingRef.current - (Date.now() - startedAtRef.current)
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, exiting, showSnoozeMenu, stackIndex]);

  const clearLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
    setPaused(true);
    clearLongPress();
    longPressRef.current = window.setTimeout(() => {
      onMuteMood(item.mood);
      closeCard(false);
    }, 800);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null) return;
    const dx = e.touches[0].clientX - startXRef.current;
    if (Math.abs(dx) > 10) clearLongPress();
    setOffsetX(dx);
  };

  const handleTouchEnd = () => {
    clearLongPress();
    if (startXRef.current === null) return;
    startXRef.current = null;
    if (offsetX < -78) {
      // Swipe left = dismiss
      setOffsetX(-320);
      closeCard(true);
    } else if (offsetX > 78) {
      // Swipe right = snooze 1 hour
      setOffsetX(320);
      setExiting(true);
      window.setTimeout(() => onSnooze(item.id, 60), 200);
    } else {
      setOffsetX(0);
      setPaused(false);
    }
  };

  // Compute 3D deck stacking transform when collapsed
  const deckScale = expanded || stackIndex === 0 ? 1 : Math.max(0.88, 1 - stackIndex * 0.055);
  const deckTranslateY = expanded ? 0 : stackIndex * 10;
  const deckOpacity = exiting ? 0 : expanded || stackIndex === 0 ? 1 : Math.max(0.55, 1 - stackIndex * 0.22);

  const moodAnimClass =
    item.mood === 'celebration'
      ? 'animate-notif-win'
      : item.mood === 'playful'
      ? 'animate-notif-playful'
      : 'animate-notif-in';

  const tonightMinutes = Math.max(
    30,
    (21 - new Date().getHours()) * 60 + (0 - new Date().getMinutes())
  );
  const tomorrowMorningMinutes = Math.max(
    180,
    (24 - new Date().getHours() + 9) * 60
  );

  // Circular SVG countdown ring geometry
  const ringR = 10;
  const ringC = 2 * Math.PI * ringR;

  return (
    <div
      role="status"
      aria-live={isCritical ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        setShowSnoozeMenu(false);
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform:
          offsetX !== 0
            ? `translate3d(${offsetX}px, ${deckTranslateY}px, 0) scale(${deckScale})`
            : !expanded && stackIndex > 0
            ? `translate3d(0, ${deckTranslateY}px, 0) scale(${deckScale})`
            : undefined,
        opacity: deckOpacity,
        zIndex: 40 - stackIndex,
        boxShadow: `0 14px 36px -14px ${meta.accent}55, 0 2px 10px -2px rgba(15,18,38,0.12)`,
        borderColor: `${meta.accent}35`,
      }}
      className={`glass-dock ${moodAnimClass} pointer-events-auto relative overflow-hidden rounded-[22px] border p-3.5 transition-[transform,opacity] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        exiting ? 'scale-95' : ''
      } ${!expanded && stackIndex > 0 ? 'absolute inset-x-0 top-0' : 'relative'}`}
    >
      {/* Swipe directional hint overlays */}
      {offsetX > 28 && (
        <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-family-blue px-2 py-0.5 text-[10px] font-bold text-white">
          Snooze 1h →
        </span>
      )}
      {offsetX < -28 && (
        <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-danger px-2 py-0.5 text-[10px] font-bold text-white">
          ← Dismiss
        </span>
      )}

      {/* Mood accent vertical bar (reminder pulses cleanly) */}
      <span
        aria-hidden="true"
        className={`absolute top-3 bottom-3 left-0 w-1 rounded-r-full ${
          item.mood === 'reminder' || isCritical ? 'animate-notif-reminder' : ''
        }`}
        style={{ backgroundColor: meta.accent }}
      />

      {/* Calm gentle breathing halo */}
      {item.mood === 'calm' && (
        <span
          aria-hidden="true"
          className="animate-notif-calm pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full"
          style={{
            background: `radial-gradient(circle, ${meta.accent}24 0%, transparent 70%)`,
          }}
        />
      )}

      {/* Celebration subtle sparkle dots */}
      {item.mood === 'celebration' && (
        <span aria-hidden="true" className="pointer-events-none absolute top-2 right-12 flex gap-1">
          <span className="h-1.5 w-1.5 rounded-full opacity-80" style={{ backgroundColor: meta.accent }} />
          <span className="mt-1.5 h-1 w-1 rounded-full bg-saffron opacity-80" />
        </span>
      )}

      <div className="flex items-start gap-3 pl-1.5">
        <span
          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: meta.bgLight, color: meta.accent }}
          aria-hidden="true"
        >
          <Icon size={17} strokeWidth={2.2} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide uppercase"
              style={{ color: meta.accent }}
            >
              {meta.shortLabel}
              {isCritical && (
                <span className="rounded bg-danger/15 px-1 py-0 text-[9px] font-extrabold text-danger">
                  Priority
                </span>
              )}
            </span>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onPin(item.id)}
                aria-label={item.pinned ? 'Unpin quote' : 'Save wisdom'}
                title={item.pinned ? 'Saved' : 'Save to Wisdom'}
                className={`btn-satisfy flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg hover:bg-surface-variant ${
                  item.pinned ? 'text-saffron' : 'text-text-secondary/65 hover:text-saffron'
                }`}
              >
                <Star size={12} fill={item.pinned ? 'currentColor' : 'none'} />
              </button>

              <button
                type="button"
                onClick={() => setShowSnoozeMenu((s) => !s)}
                aria-label="Snooze notification"
                title="Snooze"
                className="btn-satisfy flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-text-secondary/65 hover:bg-surface-variant hover:text-text-primary"
              >
                <Clock size={12} />
              </button>

              <button
                type="button"
                onClick={() => onMuteMood(item.mood)}
                aria-label={`Mute ${meta.shortLabel} mood`}
                title={`Mute ${meta.shortLabel}`}
                className="btn-satisfy flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-text-secondary/65 hover:bg-surface-variant hover:text-text-primary"
              >
                <BellOff size={12} />
              </button>

              {/* Circular SVG countdown ring wrapping dismiss X */}
              <button
                type="button"
                onClick={() => closeCard(true)}
                aria-label="Dismiss notification"
                className="btn-satisfy relative flex h-6.5 w-6.5 cursor-pointer items-center justify-center rounded-full text-text-secondary/75 hover:bg-surface-variant hover:text-text-primary"
              >
                <svg
                  className="pointer-events-none absolute inset-0 -rotate-90"
                  viewBox="0 0 26 26"
                  aria-hidden="true"
                >
                  <circle
                    cx="13"
                    cy="13"
                    r={ringR}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.14"
                    strokeWidth="2"
                  />
                  {stackIndex === 0 && (
                    <circle
                      cx="13"
                      cy="13"
                      r={ringR}
                      fill="none"
                      stroke={meta.accent}
                      strokeWidth="2"
                      strokeDasharray={ringC}
                      strokeDashoffset={paused || showSnoozeMenu ? ringC * 0.25 : 0}
                      strokeLinecap="round"
                      style={{
                        transition: `stroke-dashoffset ${paused ? '200ms' : `${AUTO_DISMISS_MS}ms`} linear`,
                      }}
                    />
                  )}
                </svg>
                <X size={11} />
              </button>
            </div>
          </div>

          <p className="mt-0.5 text-[13px] font-bold leading-snug text-text-primary">
            {maskText(item.title)}
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">
            {maskText(item.body)}
          </p>

          {/* Inline snooze options */}
          {showSnoozeMenu && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onSnooze(item.id, 60)}
                className="btn-satisfy cursor-pointer rounded-lg bg-surface-variant px-2 py-1 text-[10px] font-bold text-text-primary hover:bg-saffron-container"
              >
                1 hour
              </button>
              <button
                type="button"
                onClick={() => onSnooze(item.id, tonightMinutes)}
                className="btn-satisfy cursor-pointer rounded-lg bg-surface-variant px-2 py-1 text-[10px] font-bold text-text-primary hover:bg-saffron-container"
              >
                Tonight
              </button>
              <button
                type="button"
                onClick={() => onSnooze(item.id, tomorrowMorningMinutes)}
                className="btn-satisfy cursor-pointer rounded-lg bg-surface-variant px-2 py-1 text-[10px] font-bold text-text-primary hover:bg-saffron-container"
              >
                Tomorrow 9 AM
              </button>
            </div>
          )}

          {/* Action CTA + One-Tap Quick Actions */}
          {(item.actionLabel || (item.quickActions && item.quickActions.length > 0)) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {item.actionLabel && item.actionRoute && (
                <button
                  type="button"
                  onClick={() => onAction(item)}
                  className="btn-satisfy inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold text-white"
                  style={{ backgroundColor: meta.accent }}
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight size={12} strokeWidth={2.4} />
                </button>
              )}
              {item.quickActions?.map((qa, idx) => (
                <button
                  key={`${qa.kind}_${idx}`}
                  type="button"
                  onClick={() => onQuickAction(item, qa)}
                  className="btn-satisfy inline-flex cursor-pointer items-center gap-1 rounded-xl border border-divider bg-surface-variant/75 px-2.5 py-1.5 text-[11px] font-bold text-text-primary hover:bg-surface-variant"
                >
                  <span>{qa.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Smooth GPU scaleX timer progress strip */}
      {stackIndex === 0 && (
        <span
          aria-hidden="true"
          className="animate-toast-progress pointer-events-none absolute right-0 bottom-0 left-0 h-[2.5px] opacity-80"
          style={{
            backgroundColor: meta.accent,
            animationDuration: `${AUTO_DISMISS_MS}ms`,
            animationPlayState: paused || exiting || showSnoozeMenu ? 'paused' : 'running',
          }}
        />
      )}
    </div>
  );
};

interface FloatingNotificationsProps {
  onNavigate: (route: AppRoute) => void;
}

export const FloatingNotifications: React.FC<FloatingNotificationsProps> = ({
  onNavigate,
}) => {
  const {
    floating,
    dismissFloating,
    markAsRead,
    snoozeNotification,
    togglePin,
    muteMood,
    runQuickAction,
    maskText,
  } = useNotifications();
  const [expanded, setExpanded] = useState(false);

  if (floating.length === 0) return null;

  const handleAction = (item: ValutoNotification) => {
    markAsRead(item.id, true);
    dismissFloating(item.id, false);
    if (item.actionRoute) {
      onNavigate(item.actionRoute);
    }
  };

  return (
    <div
      aria-label="Notifications"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      className="no-print pointer-events-none fixed top-[max(0.85rem,env(safe-area-inset-top))] right-3 left-3 z-[60] sm:top-5 sm:right-5 sm:left-auto sm:w-[372px]"
    >
      <div className={expanded ? 'flex flex-col gap-2.5' : 'relative min-h-[118px]'}>
        {floating.map((item, idx) => (
          <FloatingCard
            key={item.id}
            item={item}
            stackIndex={idx}
            expanded={expanded}
            onDismiss={dismissFloating}
            onAction={handleAction}
            onSnooze={snoozeNotification}
            onPin={togglePin}
            onMuteMood={muteMood}
            onQuickAction={(it, qa) => void runQuickAction(it, qa)}
            maskText={maskText}
          />
        ))}
      </div>
      {!expanded && floating.length > 1 && (
        <div className="pointer-events-auto mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="glass-dock cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold text-text-secondary hover:text-text-primary"
          >
            +{floating.length - 1} more · hover to fan out
          </button>
        </div>
      )}
    </div>
  );
};
