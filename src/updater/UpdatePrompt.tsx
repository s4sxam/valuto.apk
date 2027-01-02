import { useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { applyUpdate, checkForUpdate } from './updater';
import type { Update } from './updateLogic';

export function UpdatePrompt() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState('');
  const skipped = useRef('');

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // Tells the updater this version started fine. Without this call it is rolled back.
    void CapacitorUpdater.notifyAppReady().catch((e) =>
      console.warn('notifyAppReady failed', e)
    );

    const check = () =>
      checkForUpdate()
        .then((u) => {
          if (u && u.version !== skipped.current) setUpdate(u);
        })
        .catch((e) => console.warn('Update check failed', e));

    void check();
    const listener = App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void check();
    });
    return () => {
      void listener.then((l) => l.remove());
    };
  }, []);

  if (!update) return null;
  const busy = percent !== null;

  const install = async () => {
    setError('');
    setPercent(0);
    try {
      await applyUpdate(update, setPercent);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed. Try again.');
    }
    setPercent(null);
  };

  const later = () => {
    skipped.current = update.version;
    setUpdate(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] grid place-items-center bg-black/60 p-6 backdrop-blur-sm"
    >
      <div className="glass-panel w-full max-w-[340px] rounded-2xl p-5 text-text-primary shadow-2xl">
        <h2 className="text-lg font-extrabold">
          New version {update.version} is available
        </h2>
        <p className="mt-2 whitespace-pre-line text-sm text-text-secondary">
          {update.notes}
        </p>
        {error && <p className="mt-2 text-xs font-semibold text-danger">{error}</p>}
        <button
          type="button"
          onClick={install}
          disabled={busy}
          className="mt-4 w-full rounded-xl bg-saffron px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-saffron-dark disabled:opacity-60"
        >
          {busy ? `Downloading ${percent}%` : 'Click to update'}
        </button>
        {!update.mandatory && !busy && (
          <button
            type="button"
            onClick={later}
            className="mt-2 w-full rounded-xl bg-surface-variant px-4 py-3 text-sm font-semibold text-text-primary hover:opacity-85"
          >
            Later
          </button>
        )}
      </div>
    </div>
  );
}
