// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  parseRapidMapCoveragePreference,
  RAPID_MAP_COVERAGE_KEY,
  readRapidMapCoveragePreference,
  writeRapidMapCoveragePreference,
} from '@/components/ice-alerts/rapid-map-coverage';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    value: (key: string) => values.get(key) ?? null,
  };
}

describe('rapid map coverage preference', () => {
  it('accepts only the two explicit choices', () => {
    expect(parseRapidMapCoveragePreference('near-me')).toBe('near-me');
    expect(parseRapidMapCoveragePreference('overview')).toBe('overview');
    expect(parseRapidMapCoveragePreference('')).toBeNull();
    expect(parseRapidMapCoveragePreference('local')).toBeNull();
    expect(parseRapidMapCoveragePreference(null)).toBeNull();
  });

  it('round-trips a choice through storage', () => {
    const storage = memoryStorage();

    writeRapidMapCoveragePreference('overview', storage);

    expect(storage.value(RAPID_MAP_COVERAGE_KEY)).toBe('overview');
    expect(readRapidMapCoveragePreference(storage)).toBe('overview');
  });

  it('treats missing, invalid, or blocked storage as no preference', () => {
    expect(readRapidMapCoveragePreference(memoryStorage())).toBeNull();
    expect(
      readRapidMapCoveragePreference(memoryStorage({ [RAPID_MAP_COVERAGE_KEY]: 'somewhere' }))
    ).toBeNull();

    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readRapidMapCoveragePreference(blocked)).toBeNull();
    expect(() => writeRapidMapCoveragePreference('near-me', blocked)).not.toThrow();
  });
});
