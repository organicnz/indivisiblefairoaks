import type { IceSourceExtractionMethod } from '@/lib/ice-crawl-types';

/**
 * A feed record is rendered as source text only when its publisher is known to
 * publish short alerts rather than articles. Other feeds may carry
 * `content:encoded` and need a validated digest before any text is shown.
 *
 * Add a host here only after reviewing what its feed emits. This is the
 * boundary that keeps a future feed from turning the archive into a
 * republishing surface.
 */
const INLINE_SOURCE_SUMMARY_HOSTS = new Set(['stopice.net']);

/** A stand-alone community alert longer than this is shown as an excerpt. */
export const MAX_INLINE_SOURCE_SUMMARY_CHARS = 600;

export function sourceSummaryHost(sourceUrl: string) {
  try {
    const host = new URL(sourceUrl).hostname.toLowerCase();
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return '';
  }
}

export function canRenderSourceSummary(sourceUrl: string) {
  return INLINE_SOURCE_SUMMARY_HOSTS.has(sourceSummaryHost(sourceUrl));
}

/**
 * One rule decides whether admission has to spend a model call. A full-page
 * report always does; an approved short-alert feed does not; any other feed
 * does, because its text is not trusted to be a summary.
 */
export function needsSourceReportDigest(method: IceSourceExtractionMethod, sourceUrl: string) {
  if (method !== 'feed') return true;
  return !canRenderSourceSummary(sourceUrl);
}
