# Building the Vaulto Carbon-Copy Android APK

Vaulto uses **Capacitor 9** to package the exact same production React + Vite build (`dist/`) into a native Android APK—so every screen, chart, animation, Spend Test folder, Monthly/Yearly Wrapped deck, calculator, and Firebase rule works identically to the website.

## Option 1: One-Click Cloud Build (GitHub Actions)

No Android Studio install required on your computer:

1. Push this repository to GitHub on the `main` branch.
2. Open the **Actions** tab → select **Build Android APK** (it runs automatically on push or click **Run workflow**).
3. When it finishes, download **`Vaulto-Android-APK`** from the run's **Artifacts** section.
4. Unzip it to get **`Vaulto-debug.apk`**, transfer it to your Android phone, and install it.

The workflow automatically replaces the default Capacitor launcher icon and splash screen with Vaulto's real logo from `public/pwa-512x512.png`.

## Option 2: Build Locally with Android Studio

Requires Node.js 24+, Java 21, and Android Studio / Android SDK (API 37):

```bash
npm install
npm run build
npx cap add android   # first time only
npx cap sync android
npx cap open android
```

In Android Studio, go to **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
The compiled APK is saved at `android/app/build/outputs/apk/debug/app-debug.apk`.

## Enabling Google Sign-In Inside the Android APK

Vaulto uses native Android Google Sign-In (`@capacitor-firebase/authentication`) inside the APK so it never opens a broken browser popup. To authorize your APK with Google/Firebase:

1. Create a reusable debug keystore once (or copy your existing `~/.android/debug.keystore`), encode it with `base64 -w0 debug.keystore`, and save it as a GitHub Repository Secret named **`ANDROID_KEYSTORE_BASE64`** so the SHA-1 fingerprint stays identical on every rebuild.
2. Print or copy its **`SHA1:`** fingerprint (the workflow also prints it in the **Print debug APK SHA-1 fingerprint** step).
3. In **Firebase Console** (`lexical-yardage-p61wv`) → **Project Settings → Your apps → Add app → Android**:
   - Package name: `com.vaulto.budget`
   - Paste your **SHA-1** fingerprint.
4. Download **`google-services.json`** and add its full contents as a GitHub Repository Secret named **`GOOGLE_SERVICES_JSON`** (**Settings → Secrets and variables → Actions → New repository secret**).
5. Re-run **Build Android APK**. The workflow restores the keystore and writes `android/app/google-services.json` automatically.

## Keeping the APK in Sync with Website Updates

Whenever you change the website:

```bash
npm run apk:sync
```

Then rebuild the APK (locally or via GitHub Actions).
