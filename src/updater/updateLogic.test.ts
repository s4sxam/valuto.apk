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
  it('handles leading v, short semver, and rejects malformed versions or manifests', () => {
    expect(isNewer('v2.2.0', '2.1.0')).toBe(true);
    expect(isNewer('2.2', '2.1.9')).toBe(true);
    expect(isNewer('bad', '2.1.0')).toBe(false);
    expect(isNewer('2.2.0', 'bad')).toBe(false);
    expect(pickUpdate(null, '2.1.0', 20100, null)).toBeNull();
    expect(
      pickUpdate({ ...m, apk: { url: 'http://insecure/a.apk', sha256: 'a' } }, '2.0.0', 20000, null)
    ).toBeNull();
    expect(
      pickUpdate({ ...m, bundle: { url: 'https://x/b.zip', sha256: '' } }, '2.1.0', 20100, null)
    ).toBeNull();
  });
});
