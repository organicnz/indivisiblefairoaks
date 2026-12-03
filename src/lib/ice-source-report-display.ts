import type { IceSourceReport } from '@/lib/ice-crawl-types';
import { redactSourceReportContacts } from '@/lib/ice-source-report-location-display';
import {
  canRenderSourceSummary,
  MAX_INLINE_SOURCE_SUMMARY_CHARS,
} from '@/lib/ice-source-report-policy';
import { isSafeSourceDigest } from '../../supabase/functions/_shared/ice-digest';

export type SourceReportBody = {
  kind: 'digest' | 'source';
  label: 'AI digest' | 'Source summary' | 'Source excerpt';
  note: string;
  text: string;
};

export type SourceReportBodyInput = Pick<
  IceSourceReport,
  | 'text_content'
  | 'refined_text'
  | 'extraction_method'
  | 'source_url'
  | 'source_name'
  | 'provenance'
  | 'summary'
>;

const PRIVACY =
  'The incident location is shown as published by the source; phone numbers and email addresses are withheld. Business names may remain as published.';
const DIGEST_NOTE = `AI-generated digest grounded in the linked source. ${PRIVACY} It paraphrases the source and is not independently verified. Open the original for exact wording.`;
const DISCOVERY_NOTE = `AI-generated summary from the discovery pipeline, grounded in the linked source at ingestion. ${PRIVACY} It is not independently verified. Open the original for exact wording.`;

function meaningfulLength(value: string) {
  return value.replace(/\[[^\]]*withheld\]/gi, '').replace(/[^a-z0-9]+/gi, '').length;
}

function normalizeSummaryText(value: string) {
  return value
    .normalize('NFKC')
    .replace(/\bhttps?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sourceExcerpt(value: string) {
  const cut = value.slice(0, MAX_INLINE_SOURCE_SUMMARY_CHARS);
  return `${cut.replace(/\s+\S*$/, '').trimEnd()}…`;
}

function digestBody(value: string, note: string): SourceReportBody | null {
  const text = redactSourceReportContacts(value);
  if (meaningfulLength(text) < 8) return null;
  return { kind: 'digest', label: 'AI digest', note, text };
}

/**
 * Discovery summaries are generated with `mode: 'refine'` at intake, so the
 * copy check cannot be repeated against the attributed wrapper. Still enforce
 * the transport-level safety the display owns: a real summary, no markup, no
 * link. This keeps a manually repaired or older row from putting either into
 * the reading panel.
 */
function isDisplayableDiscoverySummary(value: string) {
  return value.length >= 40 && !/https?:\/\/|www\./i.test(value) && !/[<>]/.test(value);
}

function sourceNote(sourceName: string, excerpt: boolean) {
  const safeName = redactSourceReportContacts(sourceName);
  return `${excerpt ? 'Excerpt from the source summary' : 'Source summary'} published by ${safeName}. ${PRIVACY} It is not independently verified. Open the original for ${
    excerpt ? 'the full account' : 'exact wording'
  }.`;
}

/**
 * Decide what the reading panel shows. There is exactly one rule: a validated
 * AI digest when the backend has stored one, otherwise the approved short-alert
 * publisher's own text. Phone numbers and emails are removed, while the
 * published incident location is kept.
 *
 * Discovery rows are the exception to the copy check: their summary was
 * generated with `mode: 'refine'` and `rejectInvalidDigest` against the
 * original page at intake, so re-running the copy check against this attributed
 * wrapper would always reject a safe summary.
 */
export function sourceReportBody(report: SourceReportBodyInput): SourceReportBody | null {
  const digest = report.refined_text?.trim();
  if (digest && isSafeSourceDigest(report.text_content, digest)) {
    return digestBody(digest, DIGEST_NOTE);
  }

  if (report.provenance === 'discovery') {
    const summary = report.summary?.trim();
    if (summary && isDisplayableDiscoverySummary(summary)) {
      return digestBody(summary, DISCOVERY_NOTE);
    }
    return null;
  }

  if (report.extraction_method !== 'feed' || !canRenderSourceSummary(report.source_url)) {
    return null;
  }

  const raw = normalizeSummaryText(report.text_content);
  if (!raw) return null;

  const safe = redactSourceReportContacts(raw);
  const excerpt = raw.length > MAX_INLINE_SOURCE_SUMMARY_CHARS;
  const text = excerpt ? sourceExcerpt(safe) : safe;
  if (meaningfulLength(text) < 8) return null;

  return {
    kind: 'source',
    label: excerpt ? 'Source excerpt' : 'Source summary',
    note: sourceNote(report.source_name, excerpt),
    text,
  };
}
