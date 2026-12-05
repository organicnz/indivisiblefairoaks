export const RAPID_MAP_COVERAGE_KEY = 'ice-rapid-map-coverage-v1';

export type RapidMapCoveragePreference = 'near-me' | 'overview';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

export function parseRapidMapCoveragePreference(
  value: string | null
): RapidMapCoveragePreference | null {
  return value === 'near-me' || value === 'overview' ? value : null;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    // Storage can be blocked by the browser; the map still works without it.
    return null;
  }
}

export function readRapidMapCoveragePreference(
  storage: ReadableStorage | null = defaultStorage()
): RapidMapCoveragePreference | null {
  if (!storage) return null;
  try {
    return parseRapidMapCoveragePreference(storage.getItem(RAPID_MAP_COVERAGE_KEY));
  } catch {
    return null;
  }
}

export function writeRapidMapCoveragePreference(
  value: RapidMapCoveragePreference,
  storage: WritableStorage | null = defaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(RAPID_MAP_COVERAGE_KEY, value);
  } catch {
    // A private-mode quota failure must not stop the map from moving.
  }
}
