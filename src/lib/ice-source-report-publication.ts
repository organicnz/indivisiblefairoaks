import type { IceSourceReport } from './ice-crawl-types';
import { redactSourceReportContacts, sourceReportHasContacts } from './ice-source-report-contact';

/**
 * Publication is its own boundary: sanitize every free-text field and refuse a
 * source URL that still carries a contact rather than ship a broken link.
 */
export function contactSafeSourceUrl(value: string): string {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    if (url.username || url.password || sourceReportHasContacts(url.origin)) return '';

    for (const key of new Set(url.searchParams.keys())) {
      const values = url.searchParams.getAll(key);
      if (sourceReportHasContacts(key) || values.some(sourceReportHasContacts)) {
        url.searchParams.delete(key);
      }
    }
    const pathname = decodeURIComponent(url.pathname);
    const hash = decodeURIComponent(url.hash);
    url.hash = sourceReportHasContacts(hash) ? '' : url.hash;
    if (sourceReportHasContacts(pathname)) return url.origin;
    return url.toString();
  } catch {
    return '';
  }
}

export function contactSafeSourceReport(report: IceSourceReport): IceSourceReport {
  const safe = (value: string | null | undefined) =>
    value == null ? null : redactSourceReportContacts(value);
  return {
    ...report,
    source_name: redactSourceReportContacts(report.source_name),
    source_title: safe(report.source_title),
    source_url: contactSafeSourceUrl(report.source_url),
    title: redactSourceReportContacts(report.title),
    text_content: redactSourceReportContacts(report.text_content),
    refined_text: safe(report.refined_text),
    city: safe(report.city),
    state_code: safe(report.state_code),
    summary: safe(report.summary),
  };
}
