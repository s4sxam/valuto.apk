import { readFileSync, writeFileSync } from 'node:fs';

const manifest = new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url);
const source = readFileSync(manifest, 'utf8');
const filter = `<intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vaulto.budget" android:host="auth" android:path="/callback" />
            </intent-filter>`;

const launcherFilter = /<intent-filter>[\s\S]*?<\/intent-filter>/g;
let applied = false;
const output = source.replace(launcherFilter, current => {
  if (current.includes('android:host="auth"') && current.includes('android:path="/callback"')) {
    applied = true;
    return current;
  }
  if (applied || !current.includes('android.intent.category.LAUNCHER')) return current;
  if (source.includes('android:host="auth"') && source.includes('android:path="/callback"')) return current;
  applied = true;
  return `${current}\n            ${filter}`;
});

if (!applied) throw new Error('Valuto OAuth callback could not be registered in AndroidManifest.xml.');
if (output !== source) writeFileSync(manifest, output);
