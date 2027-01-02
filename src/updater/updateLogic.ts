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

function parseSemver(value: string): [number, number, number] | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/^v/i, '').split('-')[0];
  if (!cleaned) return null;
  const parts = cleaned.split('.');
  if (parts.length === 0 || parts.length > 3) return null;
  const nums: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < parts.length; i++) {
    if (!/^\d+$/.test(parts[i])) return null;
    nums[i] = Number(parts[i]);
  }
  return nums;
}

export function isNewer(a: string, b: string): boolean {
  const x = parseSemver(a);
  const y = parseSemver(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i];
  }
  return false;
}

function isValidArtifact(file: unknown): file is { url: string; sha256: string } {
  if (!file || typeof file !== 'object') return false;
  const candidate = file as { url?: unknown; sha256?: unknown };
  return (
    typeof candidate.url === 'string' &&
    candidate.url.startsWith('https://') &&
    typeof candidate.sha256 === 'string' &&
    candidate.sha256.trim().length > 0
  );
}

export function pickUpdate(
  m: Manifest | null | undefined,
  running: string,
  nativeBuild: number,
  failed: string | null
): Update | null {
  if (!m || typeof m !== 'object' || typeof m.version !== 'string') return null;
  // A version that already failed and rolled back is never offered again.
  if (!isNewer(m.version, running) || m.version === failed) return null;
  const minNative =
    typeof m.minNativeVersionCode === 'number' && Number.isFinite(m.minNativeVersionCode)
      ? m.minNativeVersionCode
      : 0;
  const kind = nativeBuild < minNative ? 'apk' : 'web';
  const file = kind === 'apk' ? m.apk : m.bundle;
  if (!isValidArtifact(file)) return null;
  return {
    version: m.version,
    notes: typeof m.notes === 'string' ? m.notes : '',
    mandatory: Boolean(m.mandatory),
    kind,
    url: file.url,
    sha256: file.sha256,
  };
}
