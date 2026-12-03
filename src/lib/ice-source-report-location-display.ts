/**
 * One sanitizer owns phone/email handling for every display boundary; one
 * extraction pass owns the location. House, intersection, street, then
 * city/state wins. The AI digest is never a location source.
 */

import type { IceSourceReport } from './ice-crawl-types';

const STREET_SUFFIX =
  '(?:\\b(?:Street|St\\.?|Avenue|Ave\\.?|Road|Rd\\.?|Boulevard|Blvd\\.?|Lane|Ln\\.?|Drive|Dr\\.?|Court|Ct\\.?|Way|Place|Pl\\.?|Terrace|Ter\\.?|Trail|Trl\\.?|Circle|Cir\\.?|Parkway|Pkwy\\.?|Square|Sq\\.?|Highway|Hwy\\.?))';

// Words that make a match prose, an agency, a count, or a date, not a street.
const NON_ADDRESS_WORDS =
  /\b(?:people|person|members?|residents?|neighbors?|shoppers?|attendees?|crowd|community|events?|agents?|officers?|deputies|troopers|police|sheriff|ice|cbp|dhs|doj|fbi|border|patrol|immigration|migrants?|men|women|children|individuals|arrests?|arrested|detained|stopped|pulled|driving|drivers?|vehicles?|cars?|trucks?|suvs?|vans?|parked|blocked|closed|gathered|protest(?:s|ers|ing)?|scene|area|were|was|are|is|be|been|being|seen|spotted|reported|say|said|says|injured|injur(?:y|ies)|killed|killing|dead|deaths?|hurt|wounded|hospitalized|crash(?:ed|es)?|shooting|shot|fire|burned|struck|collision|emergency|responders?|paramedics?|ambulance|at|in|on|near|by|with|and|or|the|a|an|of|to|from|for|during|after|before|around|about|approximately|am|pm|noon|midnight|today|yesterday|tomorrow|tonight|morning|afternoon|evening|night|week|month|year|days?|weeks?|months?|years?|hours?|minutes?|seconds?|miles?|meters?|kilometers?|feet|blocks?|mph|km|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|election|elections|vote|voters|their|his|her|its|our|your|my|this|that|these|those|some|any|no|other|another|source|report|reports|update|updates|alert|alerts|breaking|news|call|called|calling|contact|phone|email|text|hotline|tipline|tacos?|vendors?|business(?:es)?|owners?)\b/i;

const HOUSE_STREET = new RegExp(
  `\\b\\d{1,5}\\s+(?:[A-Z][\\w.'-]*\\s+){0,4}${STREET_SUFFIX}\\b`,
  'gi'
);
const INTERSECTION_SUFFIX = new RegExp(
  `\\b(?:[A-Z][\\w.'-]*\\s+){0,3}${STREET_SUFFIX}\\s+(?:and|&|/)\\s+(?:[A-Z][\\w.'-]*\\s+){0,3}${STREET_SUFFIX}\\b`,
  'gi'
);
const INTERSECTION_NAMED = new RegExp(
  `\\b(?:at|near|on|corner of)\\s+(?:the\\s+)?([A-Z][\\w.'-]*(?:\\s+${STREET_SUFFIX})?)\\s+(?:and|&)\\s+([A-Z][\\w.'-]*(?:\\s+${STREET_SUFFIX})?|\\d{1,3}(?:st|nd|rd|th))\\b`,
  'gi'
);
const HOUSE_UNSUFFIXED = /\b(?:at|near|on)\s+(\d{1,5}\s+[A-Z][\w.'-]{2,})\b/gi;
const HOUSE_CITY = /\b(\d{1,5}\s+[A-Z][\w.'-]{2,})\s*,\s*[A-Z][\w.'-]+(?:\s+[A-Z]{2})?\b/gi;
const STANDALONE_HOUSE = /\b(\d{1,5}\s+[A-Z][\w.'-]{2,})\b/g;
const STANDALONE_CROSS_STREET_CUE =
  /\b([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\s+(?:and|&)\s+([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\b(?=\s*(?:closed|blocked|shut|near|area|scene|intersection))\b/gi;
const STANDALONE_CROSS_STREET_ORDINAL =
  /\b([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\s+(?:and|&)\s+([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\b/gi;

type Rule = {
  pattern: RegExp;
  group?: number;
  mode: 'house' | 'intersection';
  validate?: (value: string) => boolean;
};

// Specificity order: a house or intersection anywhere wins over a bare street.
const RULES: Rule[] = [
  { pattern: HOUSE_STREET, mode: 'house' },
  { pattern: INTERSECTION_SUFFIX, mode: 'intersection' },
  { pattern: INTERSECTION_NAMED, mode: 'intersection' },
  { pattern: HOUSE_UNSUFFIXED, group: 1, mode: 'house' },
  { pattern: HOUSE_CITY, group: 1, mode: 'house' },
  { pattern: STANDALONE_HOUSE, group: 1, mode: 'house' },
  { pattern: STANDALONE_CROSS_STREET_CUE, mode: 'intersection' },
  {
    pattern: STANDALONE_CROSS_STREET_ORDINAL,
    mode: 'intersection',
    validate: (value) => /\d{1,3}(?:st|nd|rd|th)\b/i.test(value),
  },
];

// Copy/paste routinely turns hyphens into typographic dashes and spaces into
// non-breaking space. The sanitizer must see the shapes a publisher actually
// supplies, not only ASCII.
const SEPARATOR_CLASS = '[\\s.\\-\\u2010\\u2011\\u2012\\u2013\\u2014\\u2015]';
const PHONE_NUMBER = new RegExp(
  `(?:\\+?1${SEPARATOR_CLASS}?)?(?:\\(\\d{3}\\)|\\d{3})${SEPARATOR_CLASS}?\\d{3}${SEPARATOR_CLASS}?\\d{4}\\b`,
  'g'
);
const EMAIL_ADDRESS = /[^\s@]+@[^\s@]+\.[a-z0-9-]+/gi;

export type SourceReportLocation = {
  precision: 'exact' | 'street' | 'approximate' | 'unstated';
  /** The street, address, or intersection the source published, if any. */
  exact: string | null;
  /** City/state fallback, safe to show when the source supplied it. */
  approximate: string | null;
};

function replaceContacts(value: string, phone: string, email: string) {
  // Email first: a numeric local part (916-555-1212@example.org) otherwise
  // loses its phone-shaped prefix before the email matcher sees the whole
  // address, leaving a malformed placeholder behind.
  return value.replace(EMAIL_ADDRESS, email).replace(PHONE_NUMBER, phone);
}

function removeContacts(value: string) {
  return replaceContacts(value, ' ', ' ');
}

/** The one display sanitizer for phones and emails. */
export function redactSourceReportContacts(value: string) {
  return replaceContacts(value, '[phone number withheld]', '[email withheld]');
}

function clean(value: string) {
  return value
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
    .trim()
    .slice(0, 160);
}

function validAddress(value: string, structural = false) {
  const probe = structural ? value.replace(/\b(?:and|&|at|near|on|corner of)\b/gi, ' ') : value;
  return probe.length > 1 && !NON_ADDRESS_WORDS.test(probe);
}

function validHouse(value: string) {
  // The case-insensitive regex would otherwise turn "3 injured near Main
  // Street" into a house on "injured near Main Street".
  const streetPart = value.replace(/^\d{1,5}\s+/, '');
  return value.length > 1 && Boolean(streetPart) && !NON_ADDRESS_WORDS.test(streetPart);
}

function findLocation(candidates: string[]) {
  for (const text of candidates) {
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0;
      let match = rule.pattern.exec(text);
      while (match) {
        const value = clean(match[rule.group ?? 0] ?? match[0]);
        const valid =
          (!rule.validate || rule.validate(value)) &&
          (rule.mode === 'house' ? validHouse(value) : validAddress(value, true));
        if (valid) {
          const textValue = value.replace(/^(?:at|near|on|corner of)\s+/i, '');
          if (textValue) return { text: textValue, precision: 'exact' as const };
        }
        if (match.index === rule.pattern.lastIndex) rule.pattern.lastIndex += 1;
        match = rule.pattern.exec(text);
      }
    }
  }

  // The single suffix fallback; it also recovers lowercase houses.
  for (const text of candidates) {
    const suffixPattern = new RegExp(STREET_SUFFIX, 'gi');
    let suffix = suffixPattern.exec(text);
    while (suffix) {
      const words = text.slice(0, suffix.index).trim().split(/\s+/).filter(Boolean);
      for (let count = Math.min(3, words.length); count >= 1; count -= 1) {
        const value = clean(`${words.slice(-count).join(' ')} ${suffix[0]}`);
        if (validAddress(value) && !/^\d{6,}\s/.test(value)) {
          return /^\d{1,5}\s/.test(value)
            ? ({ text: value, precision: 'exact' } as const)
            : ({ text: value, precision: 'street' } as const);
        }
      }
      if (suffix.index === suffixPattern.lastIndex) suffixPattern.lastIndex += 1;
      suffix = suffixPattern.exec(text);
    }
  }
  return null;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripArea(
  value: string,
  city: string | null | undefined,
  state: string | null | undefined
) {
  const cleanCity = city ? redactSourceReportContacts(city).trim() : '';
  if (!cleanCity) return value;
  const statePart = state?.trim() ? `(?:[,\\s]+${escapeRegExp(state.trim())})?` : '';
  return value
    .replace(new RegExp(`[,\\s]+${escapeRegExp(cleanCity)}${statePart}\\s*$`, 'i'), '')
    .trim();
}

function cleanPlacePart(value: string) {
  return redactSourceReportContacts(value.normalize('NFKC').replace(/\s+/g, ' ').trim())
    .replace(/^[\s\-–—'.,]+|[\s\-–—'.,]+$/gu, '')
    .trim();
}

/** City/state fallback, or null when the publisher supplied neither. */
export function sourceReportPlace(
  city: string | null | undefined,
  stateCode: string | null | undefined
): string | null {
  const cleanCity = city ? cleanPlacePart(city) : '';
  const cleanState = stateCode ? cleanPlacePart(stateCode).toUpperCase() : '';
  return cleanCity && cleanState ? `${cleanCity}, ${cleanState}` : cleanCity || cleanState || null;
}

export function sourceReportPlaceLabel(city: string | null, stateCode: string | null): string {
  return sourceReportPlace(city, stateCode) ?? 'Location not stated';
}

/**
 * The public API and export surfaces are the same publication boundary as the
 * card. Keep every free-text field, not only the title/body, free of contacts.
 */
export function contactSafeSourceReport(report: IceSourceReport): IceSourceReport {
  const safe = (value: string | null) =>
    value === null ? null : redactSourceReportContacts(value);
  return {
    ...report,
    source_name: redactSourceReportContacts(report.source_name),
    source_title: safe(report.source_title),
    title: redactSourceReportContacts(report.title),
    text_content: redactSourceReportContacts(report.text_content),
    refined_text: safe(report.refined_text),
    city: safe(report.city),
    state_code: safe(report.state_code),
    summary: safe(report.summary),
  };
}

/** Resolution order: source title, title, body; never the AI digest. */
export function sourceReportIncidentLocation(input: {
  text_content?: string | null;
  /** Accepted for compatibility with stored rows, but never used for a location. */
  refined_text?: string | null;
  source_title?: string | null;
  title?: string | null;
  city?: string | null;
  state_code?: string | null;
}): SourceReportLocation {
  const candidates = [input.source_title, input.title, input.text_content]
    .map((value) => value?.normalize('NFKC').replace(/\s+/g, ' ').trim())
    .map((value) => (value ? removeContacts(value) : value))
    .filter((value): value is string => Boolean(value));

  const found = findLocation(candidates);
  const approximate = sourceReportPlace(input.city, input.state_code);
  const exact = found ? stripArea(found.text, input.city, input.state_code) : null;

  return {
    precision: found ? found.precision : approximate ? 'approximate' : 'unstated',
    exact: exact ? redactSourceReportContacts(exact) : null,
    approximate,
  };
}
