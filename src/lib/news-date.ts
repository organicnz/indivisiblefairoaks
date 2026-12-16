/**
 * The one display-date formatter for blog/news, archive, search, article
 * detail and the content/bulletin authoring surfaces.
 *
 * It owns:
 * - validating a string or `Date` before formatting: missing, empty,
 *   whitespace-only or unparseable values return `null` instead of throwing or
 *   exposing the host's `Invalid Date` string;
 * - the three display shapes used by these surfaces: `short`
 *   (`Oct 10, 2026`), `long` (`October 10, 2026`) and `month-year`
 *   (`July 2026`);
 * - applying the optional locale and IANA time zone (`en-US` host locale unless
 *   overridden; a caller that omits the time zone keeps the host's local zone);
 * - reusing one `Intl.DateTimeFormat` per locale/style/time-zone combination.
 *
 * It does not own:
 * - fallback copy (`No date`, `Date not recorded`, `N/A`, `—`, or the legacy
 *   `Invalid Date` text). Each consumer keeps its own fallback;
 * - time-zone policy. Callers that need the chapter's Pacific clock pass
 *   `PACIFIC_TZ` from `@/lib/calendar-time`; archive/search surfaces that have
 *   always used the host zone omit it;
 * - timestamp selection, status rules or dateTime attributes
 *   (`NewsPostMeta`, `news-presentation`), markup, routes, data fetching,
 *   authorization or persistence;
 * - date-and-time or relative-time formatting (revision history, event
 *   calendar links and task due labels stay with their own helpers).
 */
export type NewsDateStyle = 'short' | 'long' | 'month-year';

export interface NewsDateFormatOptions {
  /** IANA time zone; omitted keeps the host's local zone. */
  timeZone?: string;
  /** BCP 47 locale; defaults to `en-US`. `null` keeps the host default locale. */
  locale?: string | null;
}

const NEWS_DATE_STYLES: Record<NewsDateStyle, Intl.DateTimeFormatOptions> = {
  short: { month: 'short', day: 'numeric', year: 'numeric' },
  long: { month: 'long', day: 'numeric', year: 'numeric' },
  'month-year': { month: 'long', year: 'numeric' },
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(style: NewsDateStyle, options: NewsDateFormatOptions): Intl.DateTimeFormat {
  const locale = options.locale === null ? undefined : (options.locale ?? 'en-US');
  const timeZone = options.timeZone;
  const key = `${locale ?? 'host'}\u0000${style}\u0000${timeZone ?? 'local'}`;
  const cached = formatterCache.get(key);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat(locale, {
    ...NEWS_DATE_STYLES[style],
    ...(timeZone ? { timeZone } : {}),
  });
  formatterCache.set(key, formatter);
  return formatter;
}

/**
 * Format a stored timestamp or `Date` in one of the shared display shapes.
 * Returns `null` for absent, empty or unparseable input; callers supply their
 * own fallback copy.
 */
export function formatNewsDate(
  value: string | Date | null | undefined,
  style: NewsDateStyle,
  options: NewsDateFormatOptions = {}
): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return formatterFor(style, options).format(date);
}
