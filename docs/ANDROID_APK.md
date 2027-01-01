# Building the Vaulto Carbon-Copy Android APK

Vaulto uses **Capacitor** to package the exact same production React + Vite build (`dist/`) into a native Android APK—so every screen, chart, animation, Spend Test folder, Monthly/Yearly Wrapped deck, calculator, and Firebase rule works identically to the website.

## Option 1: One-Click Cloud Build (GitHub Actions)

No Android Studio install required on your computer:

1. Push this repository to GitHub on the `main` branch.
2. Open the **Actions** tab → select **Build Android APK** (it runs automatically on push or click **Run workflow**).
3. When it finishes, download **`Vaulto-Android-APK`** from the run's **Artifacts** section.
4. Unzip it to get **`Vaulto-debug.apk`**, transfer it to your Android phone, and install it.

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

## Important Note on Google Sign-In Inside Android

Google blocks standard browser sign-in popups inside plain Android WebViews (`disallowed_useragent`). To enable seamless Google Sign-In inside the native APK:

1. Add the Android app (`com.vaulto.budget`) in your Firebase project (`lexical-yardage-p61wv`) along with your debug/release **SHA-1** fingerprint.
2. Download `google-services.json` into `android/app/`.
3. Wire `@codetrix-studio/capacitor-google-auth` (or `@capawesome/capacitor-firebase-authentication`) to pass the native Google ID token to Firebase `signInWithCredential`.

For instant zero-setup install directly from Chrome on Android with Google Sign-In already working out of the box, you can also open the live site in Chrome and tap **Install App** (PWA) or wrap it as a Trusted Web Activity (TWA) via Bubblewrap.

## Keeping the APK in Sync with Website Updates

Whenever you change the website:

```bash
npm run apk:sync
```

Then rebuild the APK (locally or via GitHub Actions).
