// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PACIFIC_TZ } from '@/lib/calendar-time';
import { formatNewsDate } from '@/lib/news-date';

describe('formatNewsDate', () => {
  const instant = '2026-10-10T12:00:00.000Z';

  it('formats the three shared display shapes in en-US', () => {
    expect(formatNewsDate(instant, 'short', { timeZone: 'UTC' })).toBe('Oct 10, 2026');
    expect(formatNewsDate(instant, 'long', { timeZone: 'UTC' })).toBe('October 10, 2026');
    expect(formatNewsDate(instant, 'month-year', { timeZone: 'UTC' })).toBe('October 2026');
  });

  it('applies the caller-selected Pacific time zone across a day boundary', () => {
    const latePacificEvening = '2026-10-10T02:00:00.000Z';

    expect(formatNewsDate(latePacificEvening, 'short', { timeZone: PACIFIC_TZ })).toBe(
      'Oct 9, 2026'
    );
    expect(formatNewsDate(latePacificEvening, 'long', { timeZone: PACIFIC_TZ })).toBe(
      'October 9, 2026'
    );
    expect(formatNewsDate(latePacificEvening, 'short', { timeZone: 'UTC' })).toBe('Oct 10, 2026');
  });

  it('applies the Pacific time zone across a year boundary for issue labels', () => {
    const newYearUtc = '2027-01-01T06:00:00.000Z';

    expect(formatNewsDate(newYearUtc, 'month-year', { timeZone: PACIFIC_TZ })).toBe(
      'December 2026'
    );
    expect(formatNewsDate(newYearUtc, 'month-year', { timeZone: 'UTC' })).toBe('January 2027');
  });

  it('defaults to en-US, accepts a locale override, and keeps the host locale for null', () => {
    expect(formatNewsDate(instant, 'short', { timeZone: 'UTC' })).toBe('Oct 10, 2026');
    expect(formatNewsDate(instant, 'long', { locale: 'en-GB', timeZone: 'UTC' })).toBe(
      '10 October 2026'
    );

    const hostFormatted = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(instant));
    expect(formatNewsDate(instant, 'short', { locale: null, timeZone: 'UTC' })).toBe(hostFormatted);
  });

  it('keeps the host-local zone when no time zone is supplied', () => {
    const hostFormatted = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(instant));
    expect(formatNewsDate(instant, 'short')).toBe(hostFormatted);
  });

  it('accepts Date values and rejects invalid Date values', () => {
    expect(formatNewsDate(new Date(instant), 'short', { timeZone: 'UTC' })).toBe('Oct 10, 2026');
    expect(formatNewsDate(new Date('not-a-date'), 'short', { timeZone: 'UTC' })).toBeNull();
  });

  it('returns null for absent, empty and unparseable input', () => {
    expect(formatNewsDate(null, 'short')).toBeNull();
    expect(formatNewsDate(undefined, 'short')).toBeNull();
    expect(formatNewsDate('', 'short')).toBeNull();
    expect(formatNewsDate('   ', 'short')).toBeNull();
    expect(formatNewsDate('not-a-date', 'short')).toBeNull();
    expect(formatNewsDate('not-a-date', 'long')).toBeNull();
    expect(formatNewsDate('not-a-date', 'month-year')).toBeNull();
  });
});
