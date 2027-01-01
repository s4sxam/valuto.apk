# Valuto Android and Google sign-in

## Configure Google sign-in

The Supabase project is named **Valuto**. Google manages the name shown on its own screens separately.

1. In [Google Auth Platform Branding](https://console.cloud.google.com/auth/branding), set the app name to **Valuto** and add the required contact details. Set the audience and publish or add test accounts as appropriate. Complete Google brand verification if the console requires it to display the name.
2. Create an OAuth client of type **Web application** in [Google Auth Platform Clients](https://console.cloud.google.com/auth/clients). Set this authorized redirect URI exactly:

   ```text
   https://wvizxsgjkbciohqqqetm.supabase.co/auth/v1/callback
   ```
3. Turn on Google in [Valuto’s Supabase sign-in providers](https://supabase.com/dashboard/project/wvizxsgjkbciohqqqetm/auth/providers) and enter the Google Web client ID and secret there. The app uses the Supabase publishable key.
4. In [Supabase URL Configuration](https://supabase.com/dashboard/project/wvizxsgjkbciohqqqetm/auth/url-configuration), add the callback URLs you use. Set Site URL to the deployed website’s origin when one is available.

   | Target | Redirect URL |
   | --- | --- |
   | Android | `com.vaulto.budget://auth/callback` |
   | Local browser | `http://localhost:3000/?valuto_auth=1` |
   | Deployed browser | `https://your-valuto-host.example/?valuto_auth=1` |

Google may also display the Supabase hostname during account selection. A branded Supabase custom domain is needed if the hostname shown there should use your own domain. See the [Supabase Google setup guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google#setup-consent-screen-branding).

## Build Android

GitHub Actions workflow **Build Android APK** generates the Android platform, registers the callback, and packages `Valuto-debug.apk`. It can be run manually from the Actions tab. To build locally, install Node.js 24, Java 21 or newer, and the Android API 37 SDK.

```sh
npm ci
npx cap add android
npm run apk:sync
npm run apk:open
```

Run `npx cap add android` once. For subsequent builds, start at `npm run apk:sync`. In Android Studio, use **Build APK(s)**. The output is `android/app/build/outputs/apk/debug/app-debug.apk`. Use the existing release signing key for APKs that need to update existing installations.

## Verify a fresh account

Install the APK or open the web build, then use a Google test account that has never signed in to Valuto. Sign in, finish profile setup, save a dated personal expense, and reopen it after signing out and signing back in. Repeat with a second account and confirm it cannot see the first account’s personal expense. On Android, verify both returning to an already open app and opening it from the browser callback after the operating system has closed it.
