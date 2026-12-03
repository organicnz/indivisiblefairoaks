import fc from 'fast-check';
import { sourceReportHasContacts } from '@/lib/ice-source-report-contact';

/**
 * Shared contact corpus for the source-report privacy suites. ASCII, en dash,
 * em dash, non-breaking hyphen, and non-breaking space all appear in copied
 * publisher copy, so a suite that only generates ASCII hyphens is not a
 * privacy test.
 */
export const CONTACT_SEPARATORS = ['-', '–', '—', '‑', '\u00a0', '.', ' '] as const;

export const CONTACT_PHONES = [
  '916-555-1212',
  '916–555–1212',
  '916—555—1212',
  '916‑555‑1212',
  '916\u00a0555\u00a01212',
  '+1 (916) 555-1212',
] as const;

export function contactArb() {
  const area = fc.integer({ min: 200, max: 999 });
  const exchange = fc.integer({ min: 200, max: 999 });
  const line = fc.integer({ min: 0, max: 9999 }).map((value) => String(value).padStart(4, '0'));
  const separator = fc.constantFrom(...CONTACT_SEPARATORS);

  return fc.oneof(
    fc.emailAddress(),
    fc.tuple(separator, area, exchange, line).map(([separator, area, exchange, line]) => {
      return `${area}${separator}${exchange}${separator}${line}`;
    }),
    fc.tuple(separator, area, exchange, line).map(([separator, area, exchange, line]) => {
      return `+1 (${area})${separator}${exchange}${separator}${line}`;
    })
  );
}

/** True when the shared sanitizer would still find a raw phone number or email. */
export function containsRawContact(value: string) {
  return sourceReportHasContacts(value);
}
