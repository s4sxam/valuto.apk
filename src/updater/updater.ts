import { App } from '@capacitor/app';
import { Capacitor, CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { pickUpdate, type Update } from './updateLogic';

declare const __APP_VERSION__: string;

const MANIFEST_URL = 'https://github.com/s4sxam/valuto.apk/releases/latest/download/update.json';
const ATTEMPT_KEY = 'valuto:update-attempted';

interface ApkUpdaterPlugin {
  install(options: { url: string; sha256: string }): Promise<void>;
  addListener(event: 'progress', cb: (p: { percent: number }) => void): Promise<PluginListenerHandle>;
}
const ApkUpdater = registerPlugin<ApkUpdaterPlugin>('ApkUpdater');

export async function checkForUpdate(): Promise<Update | null> {
  if (Capacitor.getPlatform() !== 'android') return null;

  // Native HTTP: the WebView's fetch() is blocked by CORS on GitHub release files.
  const res = await CapacitorHttp.get({
    url: MANIFEST_URL,
    connectTimeout: 10000,
    readTimeout: 10000,
  });
  if (res.status !== 200) return null;

  const manifest = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  const { build } = await App.getInfo();
  return pickUpdate(manifest, __APP_VERSION__, Number(build), localStorage.getItem(ATTEMPT_KEY));
}

export async function applyUpdate(
  update: Update,
  onProgress: (percent: number) => void
): Promise<void> {
  if (update.kind === 'apk') {
    const listener = await ApkUpdater.addListener('progress', (p) => onProgress(p.percent));
    try {
      await ApkUpdater.install({ url: update.url, sha256: update.sha256 });
    } finally {
      await listener.remove();
    }
    return;
  }

  const listener = await CapacitorUpdater.addListener('updaterEvent', (event) => {
    if (event.type === 'download') onProgress(event.data.percent);
  });
  try {
    const bundle = await CapacitorUpdater.download({
      url: update.url,
      version: update.version,
      checksum: update.sha256,
    });
    localStorage.setItem(ATTEMPT_KEY, update.version);
    await CapacitorUpdater.set({ id: bundle.id }); // restarts the app on the new code
  } catch (error) {
    localStorage.removeItem(ATTEMPT_KEY);
    throw error;
  } finally {
    await listener.remove();
  }
}
