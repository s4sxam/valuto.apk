import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { MOOD_META, NotificationMood, ValutoNotification } from '../domain/notificationEngine';

export const ANDROID_SMALL_NOTIFICATION_ICON = 'ic_stat_valuto';
export const ANDROID_LARGE_NOTIFICATION_ICON = 'ic_valuto_large';
export const ANDROID_NOTIFICATION_ICON_COLOR = '#FF6B00';

const LEADER_CHANNEL = 'valuto_notif_leader_v1';
const LEADER_LEASE_KEY = 'valuto_notif_leader_lease_v1';
const LEASE_TTL_MS = 12_000;

export interface LeaderHandle {
  isLeader: () => boolean;
  destroy: () => void;
}

/**
 * Lightweight cross-tab leader election using BroadcastChannel + localStorage lease.
 * Ensures only one browser tab fires scheduled nudges and sound chimes at a time.
 */
export function createTabLeaderElection(
  onChange?: (leader: boolean) => void
): LeaderHandle {
  if (typeof window === 'undefined') {
    return { isLeader: () => true, destroy: () => undefined };
  }

  const tabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let leader = false;
  let destroyed = false;

  const setLeader = (next: boolean) => {
    if (leader !== next) {
      leader = next;
      onChange?.(next);
    }
  };

  const readLease = (): { id: string; expiresAt: number } | null => {
    try {
      const raw = window.localStorage.getItem(LEADER_LEASE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { id?: unknown; expiresAt?: unknown };
      if (typeof parsed.id === 'string' && typeof parsed.expiresAt === 'number') {
        return { id: parsed.id, expiresAt: parsed.expiresAt };
      }
      return null;
    } catch {
      return null;
    }
  };

  const writeLease = () => {
    try {
      window.localStorage.setItem(
        LEADER_LEASE_KEY,
        JSON.stringify({ id: tabId, expiresAt: Date.now() + LEASE_TTL_MS })
      );
    } catch {
      // ignore
    }
  };

  const tryClaim = () => {
    if (destroyed) return;
    const now = Date.now();
    const cur = readLease();
    if (!cur || cur.id === tabId || cur.expiresAt <= now) {
      writeLease();
      setLeader(true);
    } else {
      setLeader(false);
    }
  };

  let channel: BroadcastChannel | null = null;
  if ('BroadcastChannel' in window) {
    try {
      channel = new BroadcastChannel(LEADER_CHANNEL);
      channel.onmessage = (ev) => {
        if (destroyed) return;
        const msg = ev.data as { type?: string; id?: string } | undefined;
        if (msg?.type === 'release') {
          tryClaim();
        }
      };
    } catch {
      channel = null;
    }
  }

  tryClaim();
  const heartbeat = window.setInterval(tryClaim, 4500);

  const onStorage = (e: StorageEvent) => {
    if (e.key === LEADER_LEASE_KEY) {
      tryClaim();
    }
  };
  window.addEventListener('storage', onStorage);

  const onUnload = () => {
    const cur = readLease();
    if (cur?.id === tabId) {
      try {
        window.localStorage.removeItem(LEADER_LEASE_KEY);
      } catch {
        // ignore
      }
      channel?.postMessage({ type: 'release', id: tabId });
    }
  };
  window.addEventListener('beforeunload', onUnload);

  return {
    isLeader: () => leader,
    destroy: () => {
      destroyed = true;
      window.clearInterval(heartbeat);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeunload', onUnload);
      onUnload();
      channel?.close();
    },
  };
}

/**
 * Dispatches an OS-level notification via native Capacitor LocalNotifications on Android,
 * Service Worker when available (Android PWA), or Web Notification API.
 */
export async function dispatchOsNotification(
  title: string,
  body: string,
  mood: NotificationMood
): Promise<boolean> {
  const nativePlugin = getNativeLocalNotifications();
  if (nativePlugin?.schedule) {
    try {
      const perm = await nativePlugin.checkPermissions?.();
      if (perm?.display === 'granted') {
        const instantId = 9200 + (Math.floor(Date.now() / 1000) % 700);
        await nativePlugin.schedule({
          notifications: [
            {
              id: instantId,
              title,
              body,
              smallIcon: ANDROID_SMALL_NOTIFICATION_ICON,
              largeIcon: ANDROID_LARGE_NOTIFICATION_ICON,
              iconColor: ANDROID_NOTIFICATION_ICON_COLOR,
              extra: { mood },
            },
          ],
        });
        return true;
      }
    } catch {
      // fall through to web notifications if available
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const opts: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-badge-96x96.png',
    tag: `valuto-${mood}`,
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, opts);
        return true;
      }
    } catch {
      // fall through to window.Notification
    }
  }

  try {
    new Notification(title, opts);
    return true;
  } catch {
    return false;
  }
}

export interface NativeLocalNotificationsPlugin {
  checkPermissions?: () => Promise<{ display?: string }>;
  requestPermissions?: () => Promise<{ display?: string }>;
  cancel?: (opts: { notifications: Array<{ id: number }> }) => Promise<void>;
  schedule?: (opts: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      smallIcon?: string;
      largeIcon?: string;
      iconColor?: string;
      schedule?: { at: Date; allowWhileIdle?: boolean };
      extra?: Record<string, string>;
    }>;
  }) => Promise<void>;
}

function getNativeLocalNotifications(): NativeLocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: { LocalNotifications?: NativeLocalNotificationsPlugin };
    };
  }).Capacitor;
  const isNative = Boolean(cap?.isNativePlatform?.() || Capacitor.isNativePlatform());
  if (!isNative) return null;
  return cap?.Plugins?.LocalNotifications ?? (LocalNotifications as unknown as NativeLocalNotificationsPlugin);
}

export function isNativeLocalAlertsAvailable(): boolean {
  return Boolean(getNativeLocalNotifications()?.schedule);
}

let nativePermissionPrompted = false;

export async function getNativeNotificationPermissionState(): Promise<
  NotificationPermission | 'unsupported'
> {
  const plugin = getNativeLocalNotifications();
  if (!plugin) return 'unsupported';
  try {
    const current = await plugin.checkPermissions?.();
    if (current?.display === 'granted') return 'granted';
    if (current?.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'unsupported';
  }
}

export async function requestNativeNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  const plugin = getNativeLocalNotifications();
  if (!plugin) return 'unsupported';
  try {
    const current = await plugin.checkPermissions?.();
    if (current?.display === 'granted') return 'granted';
    nativePermissionPrompted = true;
    const requested = await plugin.requestPermissions?.();
    if (requested?.display === 'granted') return 'granted';
    if (requested?.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'unsupported';
  }
}

/**
 * Schedules a compact set of offline native Android alarms (when running inside Capacitor
 * with the LocalNotifications plugin available). Safely no-ops on web.
 */
export async function syncNativeScheduledAlarms(
  enabled: boolean,
  items: Array<{ id: number; title: string; body: string; at: Date; mood: NotificationMood }>
): Promise<{ synced: number; supported: boolean }> {
  const plugin = getNativeLocalNotifications();
  if (!plugin?.schedule) return { synced: 0, supported: false };

  try {
    const idsToClear = [9101, 9102, 9103, 9104, 9105];
    await plugin.cancel?.({ notifications: idsToClear.map((id) => ({ id })) });
    if (!enabled || items.length === 0) return { synced: 0, supported: true };

    const perm = await plugin.checkPermissions?.();
    if (perm?.display !== 'granted') {
      if (nativePermissionPrompted || perm?.display === 'denied') {
        return { synced: 0, supported: true };
      }
      nativePermissionPrompted = true;
      const req = await plugin.requestPermissions?.();
      if (req?.display !== 'granted') return { synced: 0, supported: true };
    }

    const futureItems = items
      .filter((item) => item.at.getTime() > Date.now() + 30_000)
      .slice(0, 5);

    if (futureItems.length === 0) return { synced: 0, supported: true };

    await plugin.schedule({
      notifications: futureItems.map((item, idx) => ({
        id: 9101 + idx,
        title: item.title,
        body: item.body,
        smallIcon: ANDROID_SMALL_NOTIFICATION_ICON,
        largeIcon: ANDROID_LARGE_NOTIFICATION_ICON,
        iconColor: ANDROID_NOTIFICATION_ICON_COLOR,
        schedule: { at: item.at, allowWhileIdle: true },
        extra: { mood: item.mood },
      })),
    });

    return { synced: futureItems.length, supported: true };
  } catch {
    return { synced: 0, supported: true };
  }
}

/**
 * Renders a crisp shareable PNG quote card for any saved motivation/wisdom nudge.
 */
export async function downloadWisdomQuoteCard(item: ValutoNotification): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  try {
    const width = 1080;
    const height = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    const accent = MOOD_META[item.mood].accent;
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#121324');
    grad.addColorStop(0.6, '#1B1D36');
    grad.addColorStop(1, accent);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle soft glow circle
    const glow = ctx.createRadialGradient(840, 220, 40, 840, 220, 420);
    glow.addColorStop(0, `${accent}55`);
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Glass card backdrop
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    const pad = 96;
    const cardW = width - pad * 2;
    const cardH = height - pad * 2;
    ctx.beginPath();
    ctx.roundRect(pad, pad, cardW, cardH, 48);
    ctx.fill();
    ctx.stroke();

    // Brand tag
    ctx.fillStyle = accent;
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`VALUTO  ·  ${MOOD_META[item.mood].shortLabel.toUpperCase()}`, pad + 68, pad + 110);

    // Wrap text helper
    const drawWrapped = (
      text: string,
      x: number,
      startY: number,
      maxW: number,
      lineH: number,
      maxLines: number
    ): number => {
      const words = text.split(' ');
      let line = '';
      let y = startY;
      let count = 0;
      for (let i = 0; i < words.length; i++) {
        const test = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, x, y);
          line = words[i];
          y += lineH;
          count++;
          if (count >= maxLines - 1) break;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, x, y);
      return y + lineH;
    };

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 58px "Outfit", system-ui, sans-serif';
    const nextY = drawWrapped(item.title, pad + 68, pad + 260, cardW - 136, 74, 4);

    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = '500 36px "Plus Jakarta Sans", system-ui, sans-serif';
    drawWrapped(item.body, pad + 68, nextY + 34, cardW - 136, 54, 6);

    // Footer watermark
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Your money, calmer and clearer.', pad + 68, height - pad - 68);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `valuto-${item.mood}-quote.png`;
    a.click();
    return true;
  } catch {
    return false;
  }
}
