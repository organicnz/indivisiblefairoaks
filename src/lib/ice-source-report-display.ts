import type { IceSourceReport } from '@/lib/ice-crawl-types';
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
  'Street addresses, ZIP codes, and contact details are withheld; business names may remain as published.';
const DIGEST_NOTE = `AI-generated digest grounded in the linked source. ${PRIVACY} It paraphrases the source and is not independently verified. Open the original for exact wording.`;
const DISCOVERY_NOTE = `AI-generated summary from the discovery pipeline, grounded in the linked source at ingestion. ${PRIVACY} It is not independently verified. Open the original for exact wording.`;

// The public archive is city-level. Source alerts can carry a house number and
// street, a cross street, a ZIP code, a tip line, or an email; those never
// belong in a rendered summary. The lookahead keeps a time such as "11 am on
// Main Street" from being treated as a house-number address.
const STREET_SUFFIX =
  '(?:street|st\\.?|avenue|ave\\.?|road|rd\\.?|boulevard|blvd\\.?|lane|ln\\.?|drive|dr\\.?|court|ct\\.?|way|highway|hwy\\.?|freeway|fwy\\.?|place|pl\\.?)';
const STREET_NAME_SUFFIX =
  'street|st\\.?|avenue|ave\\.?|road|rd\\.?|boulevard|blvd\\.?|lane|ln\\.?|drive|dr\\.?|court|ct\\.?|highway|hwy\\.?|freeway|fwy\\.?';
const STREET_WORD = "(?:[a-z0-9][\\w.'-]*\\s+){1,3}";

// A leading count is not a house number: "3 ICE agents were seen near Main
// Street" must stay a readable alert. The next-word guard rejects the common
// report nouns before the address pattern can swallow the sentence, and the
// between-words guard does the same for prose that starts with a color or size.
const HOUSE_NUMBER =
  /\b\d{1,6}[ \t]+(?!am\b|pm\b|people\b|person\b|agents?\b|officers?\b|deputies\b|troopers\b|police\b|ice\b|border\b|patrol\b|immigration\b|migrants?\b|men\b|women\b|children\b|individuals\b|arrests?\b|arrested\b|detained\b|stopped\b|pulled\b|driving\b|drivers?\b|vehicles?\b|cars?\b|trucks?\b|suvs?\b|vans?\b|parked\b|blocked\b|closed\b|gathered\b|protest(?:s|ers|ing)?\b|scene\b|area\b|were\b|was\b|are\b|is\b|be\b|been\b|being\b|seen\b|spotted\b|reported\b|say\b|said\b|says\b)([^,\n]{2,80})\b(?:street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?|lane|ln\.?|drive|dr\.?|court|ct\.?|way|highway|hwy\.?|freeway|fwy\.?|place|pl\.?)\b/iu;
const NON_STREET_WORDS =
  /\b(?:people|person|agents?|officers?|deputies|troopers|police|ice|border|patrol|immigration|migrants?|men|women|children|individuals|arrests?|arrested|detained|stopped|pulled|driving|drivers?|vehicles?|cars?|trucks?|suvs?|vans?|parked|blocked|closed|gathered|protest(?:s|ers|ing)?|scene|area|were|was|are|is|be|been|being|seen|spotted|reported|say|said|says|at|in|on|near|by|with|and|or|the|a|an|of|to|from|for|during|after|before|around|about|approximately)\b/i;
const LOCATION_PREPOSITION = 'corner of|on|at|near|along|off|onto|into|by|circling';
const CROSS_STREET = new RegExp(
  `\\b(${LOCATION_PREPOSITION})\\s+(?:(?:the|a|an)\\s+)?${STREET_WORD}${STREET_SUFFIX}\\s+(?:and|&|/)\\s+${STREET_WORD}${STREET_SUFFIX}\\b`,
  'giu'
);
// A suffix-less ordinal cross street, such as "5th and Main" or "corner of
// 5th and Main Street", is still a location and is withheld.
const NUMBERED_CROSS_STREET = new RegExp(
  `\\b(${LOCATION_PREPOSITION})\\s+(?:(?:the)\\s+)?(?:\\d{1,3}(?:st|nd|rd|th))\\s+(?:and|&|/)\\s+[a-z0-9][\\w.'-]*(?:\\s+[a-z0-9][\\w.'-]*)?(?:\\s+${STREET_SUFFIX})?\\b`,
  'giu'
);
// A lowercase cross street in the middle of a sentence is safe to match only
// at a sentence/time boundary, never after arbitrary prose. The capture keeps
// the boundary and replaces only the street names.
const CROSS_STREET_BOUNDARY = new RegExp(
  `(^|[.,;:]\\s+|\\b\\d{1,2}:\\d{2}(?:am|pm)?\\s+)((?:[a-z0-9][\\w.'-]*\\s+){1,3}${STREET_SUFFIX}\\s+(?:and|&|/)\\s+(?:[a-z0-9][\\w.'-]*\\s+){1,3}${STREET_SUFFIX})\\b`,
  'giu'
);
// A cross street without "near"/"on" and without a boundary starts at a
// capitalized proper name, so the pattern cannot swallow the prose before it
// as if it were a street name. This one is case-sensitive for the name but not
// the suffix.
const CAPITALIZED_STREET_SUFFIX =
  '(?:[Ss]treet|[Ss]t\\.?|[Aa]venue|[Aa]ve\\.?|[Rr]oad|[Rr]d\\.?|[Bb]oulevard|[Bb]lvd\\.?|[Ll]ane|[Ll]n\\.?|[Dd]rive|[Dd]r\\.?|[Cc]ourt|[Cc]t\\.?|[Ww]ay|[Hh]ighway|[Hh]wy\\.?|[Ff]reeway|[Ff]wy\\.?|[Pp]lace|[Pp]l\\.?)';
const CROSS_STREET_CAPITALIZED = new RegExp(
  `\\b(?:[A-Z][\\w.'-]*\\s+){1,3}${CAPITALIZED_STREET_SUFFIX}\\s+(?:and|&|/)\\s+(?:[A-Z][\\w.'-]*\\s+){1,3}${CAPITALIZED_STREET_SUFFIX}\\b`,
  'gu'
);
// A single street name after a location preposition. The narrower suffix list
// avoids turning "on my way" or "at my place" into a withheld address; the
// lookahead rejects a generic "on the street"; and the word guard stops a
// location phrase from swallowing prose such as "at a protest on Main Street".
const STREET_NAME_WORD =
  "(?!(?:on|at|near|along|off|onto|into|by|circling|were|was|are|is|be|been|being|seen|spotted|reported|say|said|says|people|person|agents?|officers?|deputies|troopers|police|ice|border|patrol|immigration|migrants?|men|women|children|individuals|arrests?|arrested|detained|stopped|pulled|driving|drivers?|vehicles?|cars?|trucks?|suvs?|vans?|parked|blocked|closed|gathered|protest(?:s|ers|ing)?|scene|area)\\b)[a-z0-9][\\w.'-]*\\s+";
const STREET_NAME = new RegExp(
  `\\b(${LOCATION_PREPOSITION})\\s+(?!(?:the|a|an)\\s+(?:${STREET_NAME_SUFFIX})\\b)(?:(?:the|a|an)\\s+)?(?:${STREET_NAME_WORD}){1,3}(?:${STREET_NAME_SUFFIX})\\b`,
  'giu'
);
const ZIP_CODE = /\b([A-Z]{2})[ \t]+\d{5}(?:-\d{4})?\b/giu;
const PHONE_NUMBER = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const EMAIL_ADDRESS = /[^\s@]+@[^\s@]+\.[a-z0-9-]+/gi;

function withholdHouseNumbers(value: string) {
  return value.replace(new RegExp(HOUSE_NUMBER.source, 'giu'), (match, between: string) =>
    NON_STREET_WORDS.test(between) ? match : '[street address withheld]'
  );
}

function withholdPrivateDetails(value: string) {
  return withholdHouseNumbers(value)
    .replace(CROSS_STREET, '$1 [street address withheld]')
    .replace(NUMBERED_CROSS_STREET, '$1 [street address withheld]')
    .replace(CROSS_STREET_BOUNDARY, '$1[street address withheld]')
    .replace(CROSS_STREET_CAPITALIZED, '[street address withheld]')
    .replace(STREET_NAME, '$1 [street address withheld]')
    .replace(ZIP_CODE, '$1 [ZIP code withheld]')
    .replace(PHONE_NUMBER, '[phone number withheld]')
    .replace(EMAIL_ADDRESS, '[email withheld]');
}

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
  const text = withholdPrivateDetails(value);
  if (meaningfulLength(text) < 8) return null;
  return { kind: 'digest', label: 'AI digest', note, text };
}

function sourceNote(sourceName: string, excerpt: boolean) {
  return `${excerpt ? 'Excerpt from the source summary' : 'Source summary'} published by ${sourceName}. ${PRIVACY} It is not independently verified. Open the original for ${
    excerpt ? 'the full account' : 'exact wording'
  }.`;
}

/**
 * Decide what the reading panel shows. There is exactly one rule: a validated
 * AI digest when the backend has stored one, otherwise the approved short-alert
 * publisher's own text. Full-page extracts are never rendered, and an unknown
 * feed shows nothing until admission has stored a digest for it.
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
    if (summary && summary.length >= 40) return digestBody(summary, DISCOVERY_NOTE);
    return null;
  }

  if (report.extraction_method !== 'feed' || !canRenderSourceSummary(report.source_url)) {
    return null;
  }

  const raw = normalizeSummaryText(report.text_content);
  if (!raw) return null;

  const safe = withholdPrivateDetails(raw);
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
