# Valuto bug report

**Date:** 2 January 2027  
**Build:** `valuto_apk-main.zip`, package version 2.0.0  
**Method:** Code review of the app and Supabase SQL. The Quick Entry parser was also run directly.  
**Not done:** I did not run the app, sign in, reach your live database, or run the test suite (dependencies could not be installed). Apart from BUG-06, these findings come from reading the code.

## Your bug: "I can't add an expense in my Personal section"

I read this as the **Personal** space of the app. **I have not found the confirmed cause yet.** The Personal save request matches the database rules in your repository, so I need the error you see to pin it down.

**Steps**

1. Sign in and select **Personal**.
2. Tap **+**, enter an amount, pick a category and save.

**Expected:** the expense appears in the Personal list.  
**Actual (as you reported):** the expense cannot be added.

### What your screen tells us

| What happens | Likely meaning |
|---|---|
| "Your account does not have permission to make this change." | The database rejected the write. Check that the live project has both SQL migrations, unchanged. |
| "Could not save expense. Please try again." | Another database error, hidden by the app (BUG-08). |
| "Could not reach Valuto..." | Network or Supabase address problem. |
| "Please select a category" or an amount/date message | Form validation stopped the save. |
| Screen closes but nothing appears | Check the selected month, the date you picked and the Family/Personal label. See BUG-01 and BUG-02. |

### Get the real error

In `src/supabase/errors.ts`, inside `handleDatabaseError`, add this line before the `throw`:

```ts
console.error('Valuto DB error:', operation, path, error);
```

Run `npm run dev`, open the browser console (F12), try to save, and send me the red line.

**Note on old data:** `docs/DATABASE_MIGRATION.md` says the new Supabase project starts with an empty ledger. Expenses from the old Firebase version will not appear unless they are imported.

## Summary of bugs

| ID | Severity | Bug |
|---|---|---|
| BUG-01 | High | Expense can be saved to the wrong space |
| BUG-02 | High | Expenses can disappear after 1,000 records |
| BUG-03 | High | A personal bill or plan can be logged to the Family ledger |
| BUG-04 | High | Auto-logged expenses can get a mismatched date and month |
| BUG-05 | Medium | Two-step saves can leave half-finished data or duplicates |
| BUG-06 | Medium | Quick Entry picks the wrong amount |
| BUG-07 | Medium | "Available Balance" goes negative when no budget is set |
| BUG-08 | Medium | The real save error is hidden |
| BUG-09 | Low | Old space's expenses stay visible after switching |

---

## BUG-01: Expense saved to the wrong space (High)

**Where:** `src/App.tsx`, lines 208-217 and 416-430

**Steps A:** open the **Family** tab and tap the bottom **+** while the app is still set to Personal. The expense is saved as **Personal**.

**Steps B:** add or edit from the Family screen's own buttons, then go Home. The app stays on **Family**, so the next **+** saves there.

**Cause:** the bottom **+** ignores which tab you are on. The Family screen buttons change the space and never change it back. The Add Expense screen shows a small label but has no switch.

**Fix:** put a Personal/Family switch on the Add Expense screen (new expenses only), preselect Family when opened from the Family tab, and restore the previous space on close, including the Android Back button.

## BUG-02: Expenses disappear after 1,000 records (High)

**Where:** `src/data/budgetRepository.ts`, lines 992, 1035, 1072 and 1107; SQL `valuto_list`

**Steps:** have more than 1,000 expenses under one account or family, then add a new one.

**Actual:** it may save but not appear. Totals and reports can also be wrong.

**Cause:** the database returns at most 1,000 rows, ordered by random ID, across all months. The app filters by month afterwards. The Personal query also counts your Family entries towards the limit.

**Fix:** add a new SQL migration that filters by space, month and year inside `valuto_list`. Page through results for "all expenses" reports.

## BUG-03: Personal items logged to Family (High)

**Where:** `src/context/VaultoContext.tsx`, `toggleReminderPaid` (from line 1548) and `purchasePlan` (from line 1695)

**Steps:** switch to Family, then mark your own reminder paid (or plan purchased) and choose to log it as an expense.

**Actual:** it goes into the Family ledger, where family members can see it.

**Cause:** the code uses whichever space is active, not a space chosen for that item.

**Fix:** ask "Log to Personal or Family?" and default to Personal.

## BUG-04: Wrong date on auto-logged expenses (High)

**Where:** `VaultoContext.tsx`, the `addExpense` calls at lines 1586, 1721 and 1849

**Steps:** view December 2026, then buy a plan or make a vault deposit with expense logging on, today (2 January 2027).

**Actual:** the expense is filed under December but dated 2 January. Reminders have the same problem when the due month differs from today's month.

**Cause:** no `spentAt` is sent, while month and year come from the viewed month or due date.

**Fix:**

```ts
const spentAt = Date.now();
const d = new Date(spentAt);
// pass into addExpense:
month: d.getMonth() + 1,
year: d.getFullYear(),
spentAt,
```

## BUG-05: Two-step saves are not atomic (Medium)

**Where:** `VaultoContext.tsx` (reminder, plan and vault handlers); `src/screens/AddExpenseScreen.tsx`, lines 339-354

**Steps:** make the second write fail, for example by losing the connection between the two.

**Actual:** a reminder, plan or vault is updated but no expense is recorded. In "Split with people", the expense is saved but the split is not, and pressing Save again creates a duplicate expense.

**Fix:** write both records in one `writeBatch()` commit.

## BUG-06: Quick Entry picks the wrong amount (Medium)

**Where:** `src/domain/quickEntry.ts`, from line 114

**Reproduced by running the parser:**

| Input | Result | Expected |
|---|---:|---:|
| `Burgers 2 for 450` | 2 | 450 |
| `Beers 3 1200 cash` | 3 | 1200 |
| `Lunch for 4 people 900` | 4 | 900 |

**Cause:** `rs` matches inside words such as "Burgers", and the fallback takes the first number.

**Fix:** change the currency pattern to `/(?:₹|\brs\.?|\binr)\s*([\d,]+(?:\.\d{1,2})?)/i`. In the fallback, take the largest number. This can still be wrong for text such as "Room 1204 tea 20", so keep the amount editable.

## BUG-07: Negative balance with no budget (Medium)

**Where:** `AddExpenseScreen.tsx`, "Available Balance" card, from line 444

**Steps:** with no Personal budget set, add expenses and open Add Expense again.

**Actual:** the balance is shown as a red negative amount.

**Fix:** when `currentBudget` is 0, show "No budget set" and hide the "After entry" figure.

## BUG-08: Real errors are hidden (Medium)

**Where:** `src/supabase/errors.ts`, line 11; `formatDatabaseActionError` in `src/utils/dataSanitizers.ts`

**Actual:** most failures show a general message. The developer log records the operation and path but not the error.

**Fix:** log the full error (see the line above) and show a short error code to the user.

## BUG-09: Stale expenses after switching space (Low)

**Where:** `VaultoContext.tsx`, expense subscription effect near line 894

**Steps:** switch between Family and Personal on a slow or offline connection.

**Actual:** the previous space's expenses remain on screen until new data arrives.

**Fix:** call `setExpenses([])` before starting the new subscription.

---

## Suggested order of work

1. Capture the real error for your Personal-save problem (BUG-08).
2. Fix BUG-01 and BUG-03, which put data in the wrong place.
3. Fix BUG-04 and BUG-05.
4. Fix BUG-02 before anyone reaches 1,000 records.
5. Fix the rest.

This was a focused review of expense-related code, not a check of every screen.

---

# Part 2: Auto-update from GitHub Releases

## What it does

1. You push a tag such as `v2.2.0`. GitHub Actions builds and publishes the release.
2. The app checks the latest release on launch and when reopened.
3. If it is newer, a popup says **"New version is available"** with **Click to update**.
4. The app picks the update type itself:

| Change | Update type | What happens to the old code |
|---|---|---|
| Screens, logic, styles (TS/JS/CSS) | **Web update** | New code is downloaded, checked and switched on. The app restarts, then the previous download is deleted. |
| Native Android changes | **APK update** | Android installs over the old app, replacing its code. The user confirms once. |

Login and local app data stay in place for both.

### Limits

- An updater **delivers** fixes. It does not make the app bug-free. Fix the Part 1 bugs first.
- A web update that crashes on startup is rolled back automatically. A wrong total or a broken button is not detected.
- APK updates have no rollback. Try every APK on your phone before publishing.
- Android will not let a normal app install an APK silently.
- The update does not change your Supabase database. Run SQL migrations yourself.
- **People on 2.0.0 must install 2.1.0 by hand once**, because 2.0.0 has no updater.
- This design is for APKs shared through GitHub. For Google Play, remove the APK update path.

## Step 0: Check the project

This spec assumes a **Vite + React app wrapped with Capacitor**. The code for your APK wrapper was not part of the bug review, so confirm it:

```bash
npm ls @capacitor/core   # shows your Capacitor version
ls android capacitor.config.*
```

If these are missing, stop here. The app is wrapped differently or not yet wrapped, and this plan needs changing.

## Step 1: Install

Capacitor 9:

```bash
npm i @capacitor/app@^9 @capgo/capacitor-updater@^9
npm i -D vitest
```

Capacitor 8: use `@capacitor/app@latest-8 @capgo/capacitor-updater@lts-v8`, and in `updater.ts` replace the progress listener with:

```ts
const listener = await CapacitorUpdater.addListener('download', (e) => onProgress(e.percent));
```

For older versions, match the plugin major number to your Capacitor major number.

## Step 2: Config

`package.json`: set `"version": "2.1.0"`. Make sure `package-lock.json` is committed.

`capacitor.config.ts` (add inside the config, keep your other settings):

```ts
plugins: {
  CapacitorUpdater: {
    autoUpdate: false,      // our popup controls updates
    statsUrl: '',           // send no statistics to the plugin's server
    appReadyTimeout: 20000, // roll back if the new code has not started in 20 s
  },
},
```

`vite.config.ts` (add inside `defineConfig`):

```ts
define: {
  __APP_VERSION__: JSON.stringify(process.env.npm_package_version),
},
```

## Step 3: App code

### `src/updater/updateLogic.ts` (new)

```ts
export interface Manifest {
  version: string;
  notes: string;
  mandatory: boolean;
  minNativeVersionCode: number;
  apk: { url: string; sha256: string };
  bundle: { url: string; sha256: string };
}

export interface Update {
  version: string;
  notes: string;
  mandatory: boolean;
  kind: 'web' | 'apk';
  url: string;
  sha256: string;
}

export function isNewer(a: string, b: string): boolean {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i];
  }
  return false;
}

export function pickUpdate(
  m: Manifest,
  running: string,
  nativeBuild: number,
  failed: string | null,
): Update | null {
  // A version that already failed and rolled back is never offered again.
  if (!isNewer(m.version, running) || m.version === failed) return null;
  const kind = nativeBuild < m.minNativeVersionCode ? 'apk' : 'web';
  const file = kind === 'apk' ? m.apk : m.bundle;
  return {
    version: m.version,
    notes: m.notes,
    mandatory: m.mandatory,
    kind,
    url: file.url,
    sha256: file.sha256,
  };
}
```

### `src/updater/updater.ts` (new)

```ts
import { App } from '@capacitor/app';
import { Capacitor, CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { pickUpdate, type Update } from './updateLogic';

declare const __APP_VERSION__: string;

// CHANGE OWNER/REPO. The release repository must be public.
const MANIFEST_URL = 'https://github.com/OWNER/REPO/releases/latest/download/update.json';
const ATTEMPT_KEY = 'valuto:update-attempted';

interface ApkUpdaterPlugin {
  install(options: { url: string; sha256: string }): Promise<void>;
  addListener(event: 'progress', cb: (p: { percent: number }) => void): Promise<PluginListenerHandle>;
}
const ApkUpdater = registerPlugin<ApkUpdaterPlugin>('ApkUpdater');

export async function checkForUpdate(): Promise<Update | null> {
  if (Capacitor.getPlatform() !== 'android') return null;

  // Native HTTP: the WebView's fetch() is blocked by CORS on GitHub release files.
  const res = await CapacitorHttp.get({ url: MANIFEST_URL, connectTimeout: 10000, readTimeout: 10000 });
  if (res.status !== 200) return null;

  const manifest = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  const { build } = await App.getInfo();
  return pickUpdate(manifest, __APP_VERSION__, Number(build), localStorage.getItem(ATTEMPT_KEY));
}

export async function applyUpdate(update: Update, onProgress: (percent: number) => void): Promise<void> {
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
```

### `src/updater/UpdatePrompt.tsx` (new)

```tsx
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
    void CapacitorUpdater.notifyAppReady();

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

  const button = { width: '100%', padding: 12, borderRadius: 10, border: 0, fontSize: 16 };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'grid', placeItems: 'center', padding: 24, background: 'rgba(0,0,0,0.6)' }}
    >
      <div style={{ width: '100%', maxWidth: 340, padding: 20, borderRadius: 16, background: '#fff', color: '#111' }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>New version {update.version} is available</h2>
        <p style={{ whiteSpace: 'pre-line' }}>{update.notes}</p>
        {error && <p style={{ color: '#b00020' }}>{error}</p>}
        <button onClick={install} disabled={busy} style={{ ...button, background: '#111', color: '#fff' }}>
          {busy ? `Downloading ${percent}%` : 'Click to update'}
        </button>
        {!update.mandatory && !busy && (
          <button onClick={later} style={{ ...button, marginTop: 8, background: '#eee', color: '#111' }}>
            Later
          </button>
        )}
      </div>
    </div>
  );
}
```

### `src/updater/updateLogic.test.ts` (new)

```ts
import { describe, expect, it } from 'vitest';
import { isNewer, pickUpdate, type Manifest } from './updateLogic';

const m: Manifest = {
  version: '2.2.0',
  notes: 'Fixes',
  mandatory: false,
  minNativeVersionCode: 20100,
  apk: { url: 'https://x/a.apk', sha256: 'a' },
  bundle: { url: 'https://x/b.zip', sha256: 'b' },
};

describe('updates', () => {
  it('compares versions as numbers', () => {
    expect(isNewer('2.10.0', '2.9.0')).toBe(true);
    expect(isNewer('2.1.0', '2.1.0')).toBe(false);
    expect(isNewer('2.0.9', '2.1.0')).toBe(false);
  });
  it('uses a web update when the installed app is new enough', () => {
    expect(pickUpdate(m, '2.1.0', 20100, null)?.kind).toBe('web');
  });
  it('uses an APK update when native code is too old', () => {
    expect(pickUpdate(m, '2.0.0', 20000, null)?.kind).toBe('apk');
  });
  it('skips the current version and a version that rolled back', () => {
    expect(pickUpdate(m, '2.2.0', 20200, null)).toBeNull();
    expect(pickUpdate(m, '2.1.0', 20100, '2.2.0')).toBeNull();
  });
});
```

### `src/main.tsx` (edit)

Render the popup next to `<App />`. If you have an error boundary, keep both inside it.

```tsx
import { UpdatePrompt } from './updater/UpdatePrompt';

// inside the existing render tree
<>
  <App />
  <UpdatePrompt />
</>
```

## Step 4: Android

### `ApkUpdaterPlugin.java` (new)

Put it in the same folder as `MainActivity.java`.

```java
package YOUR.APP.ID; // use the applicationId from android/app/build.gradle

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        String sha256 = call.getString("sha256");
        if (url == null || sha256 == null || !url.startsWith("https://")) {
            call.reject("Bad update details");
            return;
        }

        // Android needs the user to allow this app to install updates (once).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            call.reject("Allow installs for this app, go back, then tap update again");
            return;
        }

        new Thread(() -> {
            try {
                // Same file name every time, so the old download is overwritten.
                File apk = new File(getContext().getCacheDir(), "valuto-update.apk");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");

                HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(30000);
                if (connection.getResponseCode() != 200) {
                    throw new Exception("HTTP " + connection.getResponseCode());
                }
                long total = connection.getContentLength();

                try (InputStream in = connection.getInputStream();
                     OutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[8192];
                    long done = 0;
                    int last = -1;
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        digest.update(buffer, 0, read);
                        done += read;
                        int percent = total > 0 ? (int) (done * 100 / total) : 0;
                        if (percent != last) {
                            last = percent;
                            JSObject progress = new JSObject();
                            progress.put("percent", percent);
                            notifyListeners("progress", progress);
                        }
                    }
                }

                StringBuilder hex = new StringBuilder();
                for (byte b : digest.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equalsIgnoreCase(sha256)) {
                    apk.delete();
                    call.reject("Downloaded file is damaged. Try again.");
                    return;
                }

                Uri uri = FileProvider.getUriForFile(getContext(),
                        getContext().getPackageName() + ".fileprovider", apk);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(install);
                call.resolve();
            } catch (Exception e) {
                call.reject("Update download failed", e);
            }
        }).start();
    }
}
```

### `MainActivity.java` (edit)

Keep the existing `package` line and any plugins already registered.

```java
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
```

### `android/app/src/main/AndroidManifest.xml` (edit)

```xml
<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
```

Check that the file already has a `FileProvider` with authority `${applicationId}.fileprovider`, and that `res/xml/file_paths.xml` has a `<cache-path>`. The standard Capacitor template has both.

### `android/app/build.gradle` (edit)

Keep the same `applicationId` as the APK people have now. Inside `android { }`, replace the `versionCode` and `versionName` lines, and put `signingConfigs` above `buildTypes`:

```gradle
defaultConfig {
    // keep the other lines
    versionCode((project.findProperty('VERSION_CODE') ?: '1').toInteger())
    versionName(project.findProperty('VERSION_NAME') ?: '2.1.0')
}
signingConfigs {
    release {
        storeFile file('release.jks')
        storePassword System.getenv('KEYSTORE_PASSWORD')
        keyAlias System.getenv('KEY_ALIAS')
        keyPassword System.getenv('KEY_PASSWORD')
    }
}
buildTypes {
    release {
        signingConfig signingConfigs.release
        // keep the other lines
    }
}
```

## Step 5: Signing key (do once)

Android accepts an update only if it is signed with the **same key** as the installed app. If you already have a release key, use it and skip the first command.

```bash
keytool -genkeypair -v -keystore release.jks -alias valuto -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.jks      # macOS: base64 -i release.jks
```

Add these in GitHub under **Settings → Secrets and variables → Actions**: `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (use the variable names your `.env` really uses).

- Back up `release.jks`. Never commit it.
- Never put the Supabase `service_role` key in the app.
- If the installed 2.0.0 was signed with another key (a debug build, for example), users must uninstall it before installing 2.1.0. Anything stored only on the phone is lost.

## Step 6: Release files

### `update.config.json` (new, project root)

```json
{
  "minNativeVersionCode": 20100,
  "mandatory": false,
  "notes": "Bug fixes."
}
```

- `notes` is the text shown in the popup. Change it for each release.
- `mandatory: true` removes the **Later** button.
- `minNativeVersionCode`: **raise it whenever you change anything native** (plugin, Capacitor version, permission, Java). Version `2.3.1` has code `20301`. Keep the last two numbers below 100.

### `.github/workflows/release.yml` (new)

```yaml
name: Release Valuto
on:
  push:
    tags: ['v*.*.*']
permissions:
  contents: write
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: 22
          cache: npm
      - uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: 21

      - name: Read version from tag
        run: |
          VERSION="${GITHUB_REF_NAME#v}"
          test "$VERSION" = "$(node -p "require('./package.json').version")" \
            || { echo "Tag and package.json version are different"; exit 1; }
          IFS=. read -r MAJOR MINOR PATCH <<< "$VERSION"
          echo "VERSION=$VERSION" >> "$GITHUB_ENV"
          echo "VERSION_CODE=$((MAJOR*10000 + MINOR*100 + PATCH))" >> "$GITHUB_ENV"

      - run: npm ci
      - run: npm run lint --if-present
      - run: npm test --if-present
      - run: npm run build
        env:
          VITE_SUPABASE_URL: ${{ secrets.VITE_SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: ${{ secrets.VITE_SUPABASE_ANON_KEY }}
      - run: npx cap sync android

      - name: Build signed APK
        env:
          KEYSTORE_BASE64: ${{ secrets.KEYSTORE_BASE64 }}
          KEYSTORE_PASSWORD: ${{ secrets.KEYSTORE_PASSWORD }}
          KEY_ALIAS: ${{ secrets.KEY_ALIAS }}
          KEY_PASSWORD: ${{ secrets.KEY_PASSWORD }}
        run: |
          echo "$KEYSTORE_BASE64" | base64 -d > android/app/release.jks
          cd android
          chmod +x gradlew
          ./gradlew assembleRelease -PVERSION_CODE="$VERSION_CODE" -PVERSION_NAME="$VERSION"

      - name: Package release files
        run: |
          mkdir release
          cp android/app/build/outputs/apk/release/app-release.apk release/valuto.apk
          (cd dist && zip -qr ../release/bundle.zip .)
          BASE="https://github.com/$GITHUB_REPOSITORY/releases/download/$GITHUB_REF_NAME"
          jq --arg v "$VERSION" --arg base "$BASE" \
             --arg apk "$(sha256sum release/valuto.apk | cut -d' ' -f1)" \
             --arg web "$(sha256sum release/bundle.zip | cut -d' ' -f1)" \
             '. + {version: $v,
                   apk: {url: ($base + "/valuto.apk"), sha256: $apk},
                   bundle: {url: ($base + "/bundle.zip"), sha256: $web}}' \
             update.config.json > release/update.json

      - name: Publish release
        env:
          GH_TOKEN: ${{ github.token }}
        run: gh release create "$GITHUB_REF_NAME" release/* --title "Valuto $VERSION" --generate-notes --verify-tag
```

The release repository must be **public**, because the app downloads without a login. Do not put a GitHub token inside the app. If your code is private, publish releases to a separate public repository.

## Step 7: Publish a new version

First release only (2.1.0):

```bash
git push
git tag v2.1.0
git push origin v2.1.0
```

Every release after that:

```bash
# 1. edit "notes" in update.config.json, then commit your changes
npm version patch          # changes package.json, commits and creates the tag
git push --follow-tags
```

## Step 8: Test checklist

Use a separate **test repository** for this: every published "latest" release reaches all users of that repository.

- [ ] Install 2.1.0 by hand. No popup appears.
- [ ] Release 2.1.1 with a visible text change. Popup appears, app restarts with the change, no install screen.
- [ ] Release 2.2.0 with `minNativeVersionCode: 20200`. Android install screen appears and you stay signed in.
- [ ] Release 2.2.1 that throws an error on startup. The app returns to 2.2.0 and does not offer 2.2.1 again.
- [ ] Turn on airplane mode. The app opens with no popup and no error.
- [ ] Change a `sha256` in `update.json`. The update is refused.

## Security

The `sha256` check catches damaged downloads. It does not protect you if someone takes over your GitHub account, so turn on two-factor login. Because this is a money app, consider adding bundle signing (`publicKey` in the updater plugin) before sharing it widely.

---

# Part 3: Implementation order (for you or an AI coding agent)

This replaces the order of work in Part 1.

1. BUG-08, then reproduce the Personal save problem and record the real error. Its cause is still unknown.
2. BUG-01 and BUG-03.
3. BUG-04 and BUG-05.
4. BUG-02.
5. BUG-06, BUG-07 and BUG-09.
6. Add the updater (Part 2), test it, and release 2.1.0.

Rules:

- **Replace, don't pile up.** Delete the old buggy code when adding the fix. No commented-out copies or `_old` files. Remove any earlier update-check code first.
- Do not delete unrelated files or features.
- Before using `writeBatch()` for BUG-05, check that it saves in one database transaction. If it only runs writes one after another, use a Postgres function.
- For BUG-02, add the new query as a new function (for example `valuto_list_v2`) and keep `valuto_list`, because people on old versions still call it. Apply the migration before releasing the app.
- After each fix run `npm run lint`, `npm test` and `npm run build`.
- Deliver only the new and changed files.
