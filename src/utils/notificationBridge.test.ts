import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANDROID_LARGE_NOTIFICATION_ICON,
  ANDROID_NOTIFICATION_ICON_COLOR,
  ANDROID_SMALL_NOTIFICATION_ICON,
  dispatchOsNotification,
  getNativeNotificationPermissionState,
  requestNativeNotificationPermission,
  syncNativeScheduledAlarms,
} from './notificationBridge';

describe('notificationBridge Android & PWA notification icons', () => {
  const originalWindow = globalThis.window;
  const originalNotification = globalThis.Notification;
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    }
    if (originalNotification === undefined) {
      delete (globalThis as { Notification?: unknown }).Notification;
    } else {
      Object.defineProperty(globalThis, 'Notification', {
        value: originalNotification,
        configurable: true,
      });
    }
    if (originalNavigator === undefined) {
      delete (globalThis as { navigator?: unknown }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
      });
    }
  });

  it('schedules native Android alarms with Valuto smallIcon, largeIcon, and accent color', async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const schedule = vi.fn().mockResolvedValue(undefined);
    const checkPermissions = vi.fn().mockResolvedValue({ display: 'granted' });

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        Capacitor: {
          isNativePlatform: () => true,
          Plugins: {
            LocalNotifications: {
              cancel,
              schedule,
              checkPermissions,
            },
          },
        },
      },
    });

    const futureDate = new Date(Date.now() + 120_000);
    const result = await syncNativeScheduledAlarms(true, [
      {
        id: 9101,
        title: 'Valuto Morning Brief',
        body: 'Check today’s safe-to-spend balance.',
        at: futureDate,
        mood: 'motivation',
      },
    ]);

    expect(result).toEqual({ synced: 1, supported: true });
    expect(schedule).toHaveBeenCalledTimes(1);
    const payload = schedule.mock.calls[0][0];
    expect(payload.notifications[0]).toMatchObject({
      id: 9101,
      smallIcon: ANDROID_SMALL_NOTIFICATION_ICON,
      largeIcon: ANDROID_LARGE_NOTIFICATION_ICON,
      iconColor: ANDROID_NOTIFICATION_ICON_COLOR,
    });
  });

  it('maps native permission states and avoids re-prompting when denied', async () => {
    const requestPermissions = vi.fn().mockResolvedValue({ display: 'denied' });
    const checkPermissions = vi.fn().mockResolvedValue({ display: 'denied' });
    const cancel = vi.fn().mockResolvedValue(undefined);
    const schedule = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        Capacitor: {
          isNativePlatform: () => true,
          Plugins: {
            LocalNotifications: {
              checkPermissions,
              requestPermissions,
              cancel,
              schedule,
            },
          },
        },
      },
    });

    expect(await getNativeNotificationPermissionState()).toBe('denied');
    const syncRes = await syncNativeScheduledAlarms(true, [
      {
        id: 9101,
        title: 'Test',
        body: 'Body',
        at: new Date(Date.now() + 120_000),
        mood: 'calm',
      },
    ]);
    expect(syncRes).toEqual({ synced: 0, supported: true });
    expect(requestPermissions).not.toHaveBeenCalled();

    expect(await requestNativeNotificationPermission()).toBe('denied');
    expect(requestPermissions).toHaveBeenCalledTimes(1);
  });

  it('dispatches immediate native Android notifications with Valuto icons when on native platform', async () => {
    const schedule = vi.fn().mockResolvedValue(undefined);
    const checkPermissions = vi.fn().mockResolvedValue({ display: 'granted' });

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        Capacitor: {
          isNativePlatform: () => true,
          Plugins: {
            LocalNotifications: {
              schedule,
              checkPermissions,
            },
          },
        },
      },
    });

    const ok = await dispatchOsNotification('Valuto · Reminder', 'Electricity bill due today', 'reminder');
    expect(ok).toBe(true);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule.mock.calls[0][0].notifications[0]).toMatchObject({
      title: 'Valuto · Reminder',
      body: 'Electricity bill due today',
      smallIcon: ANDROID_SMALL_NOTIFICATION_ICON,
      largeIcon: ANDROID_LARGE_NOTIFICATION_ICON,
      iconColor: ANDROID_NOTIFICATION_ICON_COLOR,
    });
  });

  it('uses Valuto logo icon and monochrome badge for Android PWA / Web notifications', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        Notification: { permission: 'granted' },
      },
    });
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: { permission: 'granted' },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        serviceWorker: {
          getRegistration: vi.fn().mockResolvedValue({ showNotification }),
        },
      },
    });

    const ok = await dispatchOsNotification('Valuto · Win', 'Under budget today!', 'celebration');
    expect(ok).toBe(true);
    expect(showNotification).toHaveBeenCalledWith('Valuto · Win', {
      body: 'Under budget today!',
      icon: '/pwa-192x192.png',
      badge: '/pwa-badge-96x96.png',
      tag: 'valuto-celebration',
    });
  });
});
