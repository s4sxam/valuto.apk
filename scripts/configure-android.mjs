import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const manifestUrl = new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url);
let manifest = readFileSync(manifestUrl, 'utf8');

// 1) Register Valuto OAuth callback intent-filter
const filter = `<intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.vaulto.budget" android:host="auth" android:path="/callback" />
            </intent-filter>`;

const launcherFilter = /<intent-filter>[\s\S]*?<\/intent-filter>/g;
let applied = false;
manifest = manifest.replace(launcherFilter, current => {
  if (current.includes('android:host="auth"') && current.includes('android:path="/callback"')) {
    applied = true;
    return current;
  }
  if (applied || !current.includes('android.intent.category.LAUNCHER')) return current;
  if (manifest.includes('android:host="auth"') && manifest.includes('android:path="/callback"')) return current;
  applied = true;
  return `${current}\n            ${filter}`;
});

if (!applied) throw new Error('Valuto OAuth callback could not be registered in AndroidManifest.xml.');

// 2) Add REQUEST_INSTALL_PACKAGES permission for GitHub Releases APK self-updates
const installPermission = '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />';
if (!manifest.includes('android.permission.REQUEST_INSTALL_PACKAGES')) {
  manifest = manifest.replace('</manifest>', `    ${installPermission}\n</manifest>`);
}

// 2b) Set default Android notification small icon & accent color to the Valuto logo
const notifIconMeta =
  '<meta-data android:name="com.google.firebase.messaging.default_notification_icon" android:resource="@drawable/ic_stat_valuto" />';
const notifColorMeta =
  '<meta-data android:name="com.google.firebase.messaging.default_notification_color" android:resource="@color/valuto_notification_accent" />';
if (!manifest.includes('default_notification_icon')) {
  manifest = manifest.replace('</application>', `        ${notifIconMeta}\n    </application>`);
}
if (!manifest.includes('default_notification_color')) {
  manifest = manifest.replace('</application>', `        ${notifColorMeta}\n    </application>`);
}

writeFileSync(manifestUrl, manifest);

// 2c) Copy Valuto Android notification icons (status bar + large icon) and accent color resource
const notifResSrcUrl = new URL('../android-template/res/', import.meta.url);
const androidResUrl = new URL('../android/app/src/main/res/', import.meta.url);
if (existsSync(notifResSrcUrl)) {
  for (const entry of readdirSync(notifResSrcUrl, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const srcSub = new URL(`${entry.name}/`, notifResSrcUrl);
    const dstSub = new URL(`${entry.name}/`, androidResUrl);
    mkdirSync(dstSub, { recursive: true });
    for (const file of readdirSync(srcSub, { withFileTypes: true })) {
      if (file.isFile()) {
        copyFileSync(new URL(file.name, srcSub), new URL(file.name, dstSub));
      }
    }
  }
}
const valuesDirUrl = new URL('values/', androidResUrl);
mkdirSync(valuesDirUrl, { recursive: true });
writeFileSync(
  new URL('valuto_notification_colors.xml', valuesDirUrl),
  '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="valuto_notification_accent">#FF6B00</color>\n</resources>\n'
);

// 3) Copy ApkUpdaterPlugin.java into the Android package directory
const pluginSourceUrl = new URL('../android-template/ApkUpdaterPlugin.java', import.meta.url);
const javaDirUrl = new URL('../android/app/src/main/java/com/vaulto/budget/', import.meta.url);
const pluginTargetUrl = new URL('ApkUpdaterPlugin.java', javaDirUrl);
if (existsSync(pluginSourceUrl)) {
  mkdirSync(javaDirUrl, { recursive: true });
  copyFileSync(pluginSourceUrl, pluginTargetUrl);
}

// 4) Register ApkUpdaterPlugin in MainActivity.java
const mainActivityUrl = new URL('MainActivity.java', javaDirUrl);
if (existsSync(mainActivityUrl)) {
  const source = readFileSync(mainActivityUrl, 'utf8');
  if (!source.includes('registerPlugin(ApkUpdaterPlugin.class)')) {
    const updated = `package com.vaulto.budget;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
    writeFileSync(mainActivityUrl, updated);
  }
}

// 5) Configure versionCode, versionName, and optional release signingConfigs in android/app/build.gradle
const gradleUrl = new URL('../android/app/build.gradle', import.meta.url);
if (existsSync(gradleUrl)) {
  let gradle = readFileSync(gradleUrl, 'utf8');
  if (!gradle.includes("project.findProperty('VERSION_CODE')")) {
    gradle = gradle
      .replace(/versionCode\s+\d+/, "versionCode((project.findProperty('VERSION_CODE') ?: '1').toInteger())")
      .replace(/versionName\s+"[^"]+"/, "versionName(project.findProperty('VERSION_NAME') ?: '2.1.0')");
  }
  if (!gradle.includes('signingConfigs')) {
    const signingBlock = `    signingConfigs {
        if (file('release.jks').exists() && System.getenv('KEYSTORE_PASSWORD') && System.getenv('KEY_ALIAS') && System.getenv('KEY_PASSWORD')) {
            release {
                storeFile file('release.jks')
                storePassword System.getenv('KEYSTORE_PASSWORD')
                keyAlias System.getenv('KEY_ALIAS')
                keyPassword System.getenv('KEY_PASSWORD')
            }
        }
    }
    buildTypes {
        release {
            if (signingConfigs.findByName('release') != null) {
                signingConfig signingConfigs.release
            }`;
    gradle = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, signingBlock);
  }
  writeFileSync(gradleUrl, gradle);
}
