import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

/** True only when running inside the compiled native Capacitor Android/iOS shell. */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Sync native Android status bar colors and icon contrast with Valuto's light/dark theme. */
export async function syncNativeStatusBar(darkMode: boolean): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await StatusBar.setStyle({ style: darkMode ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: darkMode ? '#090B14' : '#FBF7F2' });
  } catch {
    // Safely ignore if StatusBar plugin is unavailable in the current shell.
  }
}

/** Hide native splash screen once React has mounted its first screen. */
export async function hideNativeSplash(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // Safely ignore when running outside native shell.
  }
}

/**
 * Subscribe to the Android hardware back button.
 * Returns a cleanup callback suitable for useEffect.
 */
export function registerNativeBackHandler(onBack: () => boolean): () => void {
  if (!isNativeApp()) return () => {};
  let removed = false;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  void CapApp.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      void CapApp.exitApp();
    }
  })
    .then((handle) => {
      if (removed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {
      // ignore plugin errors on unsupported shells
    });

  return () => {
    removed = true;
    if (listenerHandle) {
      void listenerHandle.remove();
      listenerHandle = null;
    }
  };
}
