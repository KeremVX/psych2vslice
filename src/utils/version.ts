/** Oldest Polymod `api_version` that V-Slice (0.8.x) still loads. */
export const MIN_API_VERSION = '0.6.3';

/** Strict `major.minor.patch`, which is what V-Slice's semver parser expects in `_polymod_meta.json`. */
export const isVersion = (v: string): boolean => /^\d+\.\d+\.\d+$/.test(v);

const parts = (v: string): number[] => v.split('.').map(Number);

/** True when `version` (major.minor.patch) is older than `than`. */
export function olderThan(version: string, than: string = MIN_API_VERSION): boolean {
  const a = parts(version);
  const b = parts(than);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}

/** Message for an unusable `api_version`, or null when it is fine. */
export function apiVersionProblem(version: string): string | null {
  const v = version.trim();
  if (!isVersion(v)) return 'Use three numbers, like 0.8.0.';
  if (olderThan(v)) return `V-Slice refuses versions older than ${MIN_API_VERSION}.`;
  return null;
}
