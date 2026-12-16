// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dateLabel } from '@/components/archive/archive-format';

describe('archive dateLabel', () => {
  it('formats a valid capture date in the long en-US shape', () => {
    expect(dateLabel('2026-10-01T12:00:00.000Z')).toBe('October 1, 2026');
  });

  it('keeps Date not recorded for absent, empty and invalid dates', () => {
    expect(dateLabel(null)).toBe('Date not recorded');
    expect(dateLabel('')).toBe('Date not recorded');
    expect(dateLabel('not-a-date')).toBe('Date not recorded');
  });
});
