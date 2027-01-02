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
  failed: string | null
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
