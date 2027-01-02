import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Clock,
  EyeOff,
  FlaskConical,
  Inbox,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Vibrate,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SimulatorScenario, useNotifications } from '../context/NotificationContext';
import {
  ALL_MOODS,
  ALL_PERSONALITIES,
  ALL_PRESETS,
  formatHourShort,
  MOOD_META,
  NotificationMood,
  NotificationPace,
  NotificationRule,
  PACE_RANGES_MS,
  PERSONALITY_META,
  PRESET_META,
} from '../domain/notificationEngine';
import {
  NotificationSoundPack,
  playMoodChime,
  SOUND_PACK_META,
} from '../utils/soundFx';
import { getMoodIcon } from '../utils/notificationIcons';
import { getNativeNotificationPermissionState } from '../utils/notificationBridge';
import { SmoothAccordion } from './SmoothAccordion';
import { TactileSwitch } from './TactileSwitch';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const PACES: NotificationPace[] = ['gentle', 'balanced', 'active'];
const SOUND_PACKS: NotificationSoundPack[] = ['glass', 'coin', 'marimba', 'whisper', 'mute'];
const SIM_SCENARIOS: Array<{ id: SimulatorScenario; label: string }> = [
  { id: 'burn_rate', label: 'Burn Rate' },
  { id: 'bill_due', label: 'Bill Due' },
  { id: 'zero_spend', label: 'No-Spend Day' },
  { id: 'vault_75', label: 'Vault 75%' },
  { id: 'payday', label: 'Payday Eve' },
  { id: 'missed_digest', label: 'Away Digest' },
  { id: 'late_night', label: 'Late-Night' },
  { id: 'warranty', label: 'Warranty' },
  { id: 'split_nudge', label: 'Split Nudge' },
  { id: 'education_win', label: 'Education' },
];

export const NotificationSettingsCard: React.FC<{
  showToast?: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}> = ({ showToast }) => {
  const {
    prefs,
    learning,
    unreadCount,
    nextScheduledAt,
    isLeaderTab,
    nativeSupported,
    updatePrefs,
    applyPreset,
    toggleMood,
    addRule,
    toggleRule,
    deleteRule,
    triggerRandomNow,
    simulateScenario,
    setInboxOpen,
    resetLearning,
    requestBrowserPermission,
  } = useNotifications();

  const [browserState, setBrowserState] = useState<'granted' | 'denied' | 'default' | 'unsupported'>(() => {
    if (nativeSupported) return 'default';
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  useEffect(() => {
    if (!nativeSupported) return;
    let active = true;
    void getNativeNotificationPermissionState().then((state) => {
      if (active) setBrowserState(state);
    });
    return () => {
      active = false;
    };
  }, [nativeSupported]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);

  // Rule creator form
  const [ruleLabel, setRuleLabel] = useState('');
  const [ruleMetric, setRuleMetric] = useState<NotificationRule['metric']>('daily_spend');
  const [ruleCategory, setRuleCategory] = useState('Food');
  const [ruleOperator, setRuleOperator] = useState<'>' | '<'>('>');
  const [ruleThreshold, setRuleThreshold] = useState('500');
  const [ruleMood, setRuleMood] = useState<NotificationMood>('playful');

  const nextHint = useMemo(() => {
    if (!prefs.enabled || !nextScheduledAt) return 'Paused — turn on to receive smart nudges';
    const diffMin = Math.max(1, Math.round((nextScheduledAt - Date.now()) / 60_000));
    const backoff =
      learning.consecutiveIgnores >= 6
        ? ' · 4× anti-fatigue'
        : learning.consecutiveIgnores >= 3
        ? ' · 2× anti-fatigue'
        : '';
    return `Next in ~${diffMin} min${backoff}`;
  }, [prefs.enabled, nextScheduledAt, learning.consecutiveIgnores]);

  const handleBrowserPerm = async () => {
    const res = await requestBrowserPermission();
    setBrowserState(res);
    if (res === 'granted') {
      showToast?.(
        nativeSupported ? 'Android notifications enabled!' : 'Background browser alerts enabled!',
        'success'
      );
    } else if (res === 'denied') {
      showToast?.(
        nativeSupported
          ? 'Notifications are blocked in Android app settings.'
          : 'Browser alerts are blocked in site settings.',
        'warning'
      );
    } else if (res === 'unsupported') {
      showToast?.('Browser notifications are not supported here.', 'info');
    }
  };

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(ruleThreshold);
    if (!Number.isFinite(num) || num < 0) return;
    addRule({
      enabled: true,
      label: ruleLabel.trim() || `${ruleMetric === 'category_daily' ? ruleCategory : 'Budget'} rule`,
      metric: ruleMetric,
      categoryName: ruleMetric === 'category_daily' ? ruleCategory.trim() || 'Food' : undefined,
      operator: ruleOperator,
      threshold: num,
      targetMood: ruleMood,
    });
    setRuleLabel('');
    showToast?.('Custom notification rule added!', 'success');
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Master toggle */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-saffron-container text-saffron-dark dark:text-saffron-light">
            <Bell size={16} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-text-primary">Smart Mood Engine</p>
            <p className="truncate text-xs text-text-secondary">{nextHint}</p>
          </div>
        </div>
        <TactileSwitch
          checked={prefs.enabled}
          onToggle={() => updatePrefs({ enabled: !prefs.enabled })}
          ariaLabel="Enable smart notifications"
          accent="saffron"
        />
      </div>

      {/* Mode Presets */}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Quick Mode Presets
        </p>
        <div className="grid grid-cols-2 gap-2">
          {ALL_PRESETS.map((preset) => {
            const meta = PRESET_META[preset];
            const active = prefs.preset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`btn-satisfy flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2 text-left transition-[background-color,border-color,color] duration-200 ${
                  active
                    ? 'border-saffron/55 bg-saffron-container text-saffron-dark dark:text-saffron-light'
                    : 'border-divider bg-surface-variant/45 text-text-primary hover:bg-surface-variant/75'
                }`}
              >
                <span className="text-xs font-bold">{meta.label}</span>
                <span className="text-[10px] opacity-75">{meta.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Personality Voice Packs */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles size={13} className="text-saffron" aria-hidden="true" />
          <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Personality Voice
          </p>
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          {ALL_PERSONALITIES.map((voice) => {
            const meta = PERSONALITY_META[voice];
            const active = prefs.personality === voice;
            return (
              <button
                key={voice}
                type="button"
                onClick={() => updatePrefs({ personality: voice })}
                title={meta.desc}
                className={`btn-satisfy flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-[background-color,border-color,color] duration-200 ${
                  active
                    ? 'border-saffron bg-saffron text-white'
                    : 'border-divider bg-surface-variant/50 text-text-secondary hover:text-text-primary'
                }`}
              >
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-text-secondary">
          {PERSONALITY_META[prefs.personality].desc}
        </p>
      </div>

      {/* Mood chips */}
      <div className={`flex flex-col gap-2 transition-opacity duration-200 ${prefs.enabled ? 'opacity-100' : 'opacity-50'}`}>
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Active Moods
          </p>
          <span className="text-[11px] font-semibold text-text-secondary tabular-nums">
            {prefs.enabledMoods.length}/{ALL_MOODS.length} on
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {ALL_MOODS.map((mood) => {
            const meta = MOOD_META[mood];
            const active = prefs.enabledMoods.includes(mood);
            const MoodIcon = getMoodIcon(mood);
            return (
              <button
                key={mood}
                type="button"
                onClick={() => toggleMood(mood)}
                aria-pressed={active}
                className="btn-satisfy inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-[background-color,color,border-color,transform] duration-200"
                style={{
                  borderColor: active ? `${meta.accent}55` : 'var(--divider)',
                  backgroundColor: active ? meta.bgLight : 'transparent',
                  color: active ? meta.accent : 'var(--text-secondary)',
                }}
              >
                <MoodIcon size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pace selector */}
      <div className={`flex flex-col gap-2 transition-opacity duration-200 ${prefs.enabled ? 'opacity-100' : 'opacity-50'}`}>
        <p className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Random Frequency
        </p>
        <div className="grid grid-cols-3 gap-2">
          {PACES.map((pace) => {
            const info = PACE_RANGES_MS[pace];
            const active = prefs.pace === pace;
            return (
              <button
                key={pace}
                type="button"
                onClick={() => updatePrefs({ pace })}
                aria-pressed={active}
                className={`btn-satisfy flex cursor-pointer flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-center transition-[background-color,border-color,color,transform] duration-200 ${
                  active
                    ? 'border-saffron/50 bg-saffron-container text-saffron-dark dark:text-saffron-light'
                    : 'border-divider bg-surface-variant/45 text-text-secondary hover:text-text-primary'
                }`}
              >
                <span className="text-xs font-bold">{info.label}</span>
                <span className="text-[10px] font-medium opacity-80 tabular-nums">
                  {info.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet hours & Category cooldown */}
      <div className="flex flex-col gap-3 border-t border-divider pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock size={15} className="text-text-secondary" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-text-primary">Quiet Hours</p>
              <p className="text-[11px] text-text-secondary">No nudges while you rest</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Quiet hours start"
              value={prefs.quietStartHour}
              onChange={(e) => updatePrefs({ quietStartHour: Number(e.target.value) })}
              className="glass-input h-9 rounded-xl px-2.5 text-xs font-semibold text-text-primary tabular-nums focus-visible:outline-2 focus-visible:outline-saffron"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {formatHourShort(h)}
                </option>
              ))}
            </select>
            <span className="text-xs font-semibold text-text-secondary">to</span>
            <select
              aria-label="Quiet hours end"
              value={prefs.quietEndHour}
              onChange={(e) => updatePrefs({ quietEndHour: Number(e.target.value) })}
              className="glass-input h-9 rounded-xl px-2.5 text-xs font-semibold text-text-primary tabular-nums focus-visible:outline-2 focus-visible:outline-saffron"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {formatHourShort(h)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-text-primary">Topic Cooldown</p>
            <p className="text-[11px] text-text-secondary">
              Wait {prefs.cooldownHours}h before repeating same topic
            </p>
          </div>
          <select
            aria-label="Topic cooldown hours"
            value={prefs.cooldownHours}
            onChange={(e) => updatePrefs({ cooldownHours: Number(e.target.value) })}
            className="glass-input h-9 rounded-xl px-2.5 text-xs font-semibold text-text-primary tabular-nums"
          >
            {[0, 2, 4, 6, 8, 12, 24].map((h) => (
              <option key={h} value={h}>
                {h === 0 ? 'Off' : `${h}h`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sound Pack + Haptics + Privacy Mask */}
      <div className="flex flex-col gap-3 border-t border-divider pt-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {prefs.playSound ? (
              <Volume2 size={15} className="text-deep-green" aria-hidden="true" />
            ) : (
              <VolumeX size={15} className="text-text-secondary" aria-hidden="true" />
            )}
            <div>
              <p className="text-sm font-semibold text-text-primary">Chime & Sound Pack</p>
              <p className="text-[11px] text-text-secondary">
                {SOUND_PACK_META[prefs.soundPack].desc}
              </p>
            </div>
          </div>
          <TactileSwitch
            checked={prefs.playSound}
            onToggle={() => updatePrefs({ playSound: !prefs.playSound })}
            ariaLabel="Play sound for notifications"
            accent="green"
          />
        </div>

        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {SOUND_PACKS.map((pack) => {
            const active = prefs.soundPack === pack;
            return (
              <button
                key={pack}
                type="button"
                data-no-sound="true"
                onClick={() => {
                  updatePrefs({ soundPack: pack });
                  if (pack !== 'mute') playMoodChime('celebration', pack);
                }}
                className={`btn-satisfy shrink-0 cursor-pointer rounded-xl border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                  active
                    ? 'border-deep-green bg-deep-green-container text-deep-green'
                    : 'border-divider bg-surface-variant/45 text-text-secondary hover:text-text-primary'
                }`}
              >
                {SOUND_PACK_META[pack].label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Vibrate size={15} className="text-family-blue" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-text-primary">Mood Haptics</p>
              <p className="text-[11px] text-text-secondary">Distinct vibration signatures on mobile</p>
            </div>
          </div>
          <TactileSwitch
            checked={prefs.haptics}
            onToggle={() => updatePrefs({ haptics: !prefs.haptics })}
            ariaLabel="Mood haptics"
            accent="saffron"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <EyeOff size={15} className="text-text-secondary" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-text-primary">Privacy Blur Sync</p>
              <p className="text-[11px] text-text-secondary">
                Mask ₹ amounts in nudges when Privacy Mode is on
              </p>
            </div>
          </div>
          <TactileSwitch
            checked={prefs.privacyMask}
            onToggle={() => updatePrefs({ privacyMask: !prefs.privacyMask })}
            ariaLabel="Mask amounts in notifications when privacy mode is on"
            accent="saffron"
          />
        </div>

        {browserState !== 'granted' && browserState !== 'unsupported' && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={15} className="text-family-blue" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-text-primary">OS / Background Alerts</p>
                <p className="text-[11px] text-text-secondary">
                  {nativeSupported
                    ? 'Android alerts & daily reminders when Valuto is closed'
                    : 'Service worker alerts when the tab is hidden'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleBrowserPerm()}
              className="btn-satisfy h-9 shrink-0 cursor-pointer rounded-xl bg-family-blue/12 px-3 text-xs font-bold text-family-blue hover:bg-family-blue/20"
            >
              {browserState === 'denied' ? 'Blocked' : 'Allow'}
            </button>
          </div>
        )}
      </div>

      {/* Collapsible IFTTT Custom Rules Builder */}
      <div className="border-t border-divider pt-2">
        <button
          type="button"
          onClick={() => setRulesOpen((o) => !o)}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl px-1 py-2 text-left text-xs font-bold text-text-primary hover:bg-surface-variant/40"
        >
          <span>Custom Rules Builder ({prefs.rules.filter((r) => r.enabled).length} active)</span>
          <ChevronDown
            size={15}
            className={`text-text-secondary transition-transform duration-200 ${rulesOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <SmoothAccordion open={rulesOpen}>
          <div className="flex flex-col gap-2.5 pt-2">
            {prefs.rules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-divider bg-surface-variant/35 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-text-primary">{rule.label}</p>
                  <p className="text-[10px] text-text-secondary">
                    If {rule.metric === 'category_daily' ? `${rule.categoryName} today` : rule.metric.replace('_', ' ')} {rule.operator} {rule.metric === 'savings_rate' ? `${rule.threshold}%` : `₹${rule.threshold}`} → {MOOD_META[rule.targetMood].shortLabel}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <TactileSwitch
                    checked={rule.enabled}
                    onToggle={() => toggleRule(rule.id)}
                    ariaLabel={`Toggle rule ${rule.label}`}
                    accent="green"
                  />
                  <button
                    type="button"
                    onClick={() => deleteRule(rule.id)}
                    aria-label="Delete rule"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:bg-danger-bg hover:text-danger"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}

            <form onSubmit={handleCreateRule} className="grid grid-cols-2 gap-1.5 rounded-xl border border-dashed border-divider p-2.5">
              <input
                type="text"
                placeholder="Rule name"
                value={ruleLabel}
                onChange={(e) => setRuleLabel(e.target.value)}
                className="glass-input col-span-2 h-8 rounded-lg px-2.5 text-xs text-text-primary"
              />
              <select
                value={ruleMetric}
                onChange={(e) => setRuleMetric(e.target.value as NotificationRule['metric'])}
                className="glass-input h-8 rounded-lg px-2 text-xs text-text-primary"
              >
                <option value="daily_spend">Daily spend</option>
                <option value="category_daily">Category today</option>
                <option value="remaining_budget">Remaining budget</option>
                <option value="savings_rate">Savings rate %</option>
              </select>
              <select
                value={ruleMood}
                onChange={(e) => setRuleMood(e.target.value as NotificationMood)}
                className="glass-input h-8 rounded-lg px-2 text-xs text-text-primary"
              >
                {ALL_MOODS.map((m) => (
                  <option key={m} value={m}>
                    {MOOD_META[m].shortLabel}
                  </option>
                ))}
              </select>
              {ruleMetric === 'category_daily' && (
                <input
                  type="text"
                  placeholder="Category (e.g. Food)"
                  value={ruleCategory}
                  onChange={(e) => setRuleCategory(e.target.value)}
                  className="glass-input col-span-2 h-8 rounded-lg px-2.5 text-xs text-text-primary"
                />
              )}
              <select
                value={ruleOperator}
                onChange={(e) => setRuleOperator(e.target.value as '>' | '<')}
                className="glass-input h-8 rounded-lg px-2 text-xs text-text-primary"
              >
                <option value=">">Greater than (&gt;)</option>
                <option value="<">Less than (&lt;)</option>
              </select>
              <input
                type="number"
                min={0}
                value={ruleThreshold}
                onChange={(e) => setRuleThreshold(e.target.value)}
                className="glass-input h-8 rounded-lg px-2.5 text-xs text-text-primary tabular-nums"
              />
              <button
                type="submit"
                className="btn-satisfy col-span-2 inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg bg-saffron text-xs font-bold text-white"
              >
                <Plus size={13} />
                <span>Add Custom Rule</span>
              </button>
            </form>
          </div>
        </SmoothAccordion>
      </div>

      {/* Collapsible Engine Lab & Simulator */}
      <div className="border-t border-divider pt-2">
        <button
          type="button"
          onClick={() => setLabOpen((o) => !o)}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl px-1 py-2 text-left text-xs font-bold text-text-primary hover:bg-surface-variant/40"
        >
          <span className="inline-flex items-center gap-1.5">
            <FlaskConical size={14} className="text-family-blue" />
            <span>Engine Lab & Simulator</span>
          </span>
          <ChevronDown
            size={15}
            className={`text-text-secondary transition-transform duration-200 ${labOpen ? 'rotate-180' : ''}`}
          />
        </button>
        <SmoothAccordion open={labOpen}>
          <div className="flex flex-col gap-2.5 pt-2">
            <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold text-text-secondary">
              <span className="rounded-lg bg-surface-variant px-2 py-1">
                Tab Leader: {isLeaderTab ? 'Active' : 'Standby'}
              </span>
              <span className="rounded-lg bg-surface-variant px-2 py-1">
                Android Alarms: {nativeSupported ? 'Ready' : 'Web mode'}
              </span>
              <span className="rounded-lg bg-surface-variant px-2 py-1 tabular-nums">
                Ignores: {learning.consecutiveIgnores}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SIM_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => simulateScenario(sc.id)}
                  className="btn-satisfy cursor-pointer rounded-lg border border-divider bg-surface-variant/50 px-2.5 py-1 text-[11px] font-bold text-text-primary hover:border-saffron/45 hover:bg-saffron-container"
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetLearning}
              className="btn-satisfy inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-divider text-[11px] font-bold text-text-secondary hover:bg-surface-variant hover:text-text-primary"
            >
              <RotateCcw size={12} />
              <span>Reset Bandit & Anti-Repeat Memory</span>
            </button>
          </div>
        </SmoothAccordion>
      </div>

      {/* Primary Quick actions */}
      <div className="grid grid-cols-2 gap-2 border-t border-divider pt-3">
        <button
          type="button"
          data-no-sound="true"
          onClick={() => triggerRandomNow()}
          className="btn-satisfy inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-saffron px-3 text-xs font-bold text-white shadow-sm hover:brightness-105 focus-visible:outline-2 focus-visible:outline-saffron"
        >
          <Send size={13} strokeWidth={2.4} aria-hidden="true" />
          <span>Send Test Nudge</span>
        </button>
        <button
          type="button"
          onClick={() => setInboxOpen(true)}
          className="btn-satisfy inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-divider bg-surface-variant/60 px-3 text-xs font-bold text-text-primary hover:bg-surface-variant focus-visible:outline-2 focus-visible:outline-saffron"
        >
          <Inbox size={13} strokeWidth={2.3} aria-hidden="true" />
          <span>Open Inbox</span>
          {unreadCount > 0 && (
            <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-saffron px-1 text-[10px] font-extrabold text-white tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
