/**
 * Public source-report location and contact policy.
 *
 * A source report exists to tell somebody where an enforcement action was
 * seen. The previous projection withheld every street address, which left the
 * cards with only a city and no usable incident location. This module keeps
 * the most specific location the publisher supplied — a house number, a
 * street, or an intersection — and falls back to the city/state when the
 * source did not publish one. Phone numbers and email addresses remain
 * private.
 */

const STREET_SUFFIX =
  '(?:\\b(?:Street|St\\.?|Avenue|Ave\\.?|Road|Rd\\.?|Boulevard|Blvd\\.?|Lane|Ln\\.?|Drive|Dr\\.?|Court|Ct\\.?|Way|Place|Pl\\.?|Terrace|Ter\\.?|Trail|Trl\\.?|Circle|Cir\\.?|Parkway|Pkwy\\.?|Square|Sq\\.?|Highway|Hwy\\.?))';

// These words mean the match is prose, an agency, a count, or a date rather
// than a street. The pattern is deliberately a guard, not a redactor: the
// location is published on purpose.
const NON_ADDRESS_WORDS =
  /\b(?:people|person|members?|residents?|neighbors?|shoppers?|attendees?|crowd|community|events?|agents?|officers?|deputies|troopers|police|sheriff|ice|cbp|dhs|doj|fbi|border|patrol|immigration|migrants?|men|women|children|individuals|arrests?|arrested|detained|stopped|pulled|driving|drivers?|vehicles?|cars?|trucks?|suvs?|vans?|parked|blocked|closed|gathered|protest(?:s|ers|ing)?|scene|area|were|was|are|is|be|been|being|seen|spotted|reported|say|said|says|injured|injur(?:y|ies)|killed|killing|dead|deaths?|hurt|wounded|hospitalized|crash(?:ed|es)?|shooting|shot|fire|burned|struck|collision|emergency|responders?|paramedics?|ambulance|at|in|on|near|by|with|and|or|the|a|an|of|to|from|for|during|after|before|around|about|approximately|am|pm|noon|midnight|today|yesterday|tomorrow|tonight|morning|afternoon|evening|night|week|month|year|days?|weeks?|months?|years?|hours?|minutes?|seconds?|miles?|meters?|kilometers?|feet|blocks?|mph|km|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|election|elections|vote|voters|their|his|her|its|our|your|my|this|that|these|those|some|any|no|other|another|source|report|reports|update|updates|alert|alerts|breaking|news|call|called|calling|contact|phone|email|text|hotline|tipline|tacos?|vendors?|business(?:es)?|owners?)\b/i;

// The suffix makes a house path reliable even when the source is lowercase.
// The first-word guard still rejects "5 community members at Main Street" and
// similar prose.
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

// "at 123 Main" and "123 Main, Vista" are still exact locations when the
// publisher omitted a suffix. Capitalized names keep counts such as
// "12/1 taco vendors" from becoming an address.
const HOUSE_UNSUFFIXED = /\b(?:at|near|on)\s+(\d{1,5}\s+[A-Z][\w.'-]{2,})\b/gi;
const HOUSE_CITY = /\b(\d{1,5}\s+[A-Z][\w.'-]{2,})\s*,\s*[A-Z][\w.'-]+(?:\s+[A-Z]{2})?\b/gi;
const STANDALONE_HOUSE = /\b(\d{1,5}\s+[A-Z][\w.'-]{2,})\b/g;
// An intersection can be the whole headline: "Main and Oak closed". A bare
// pair of proper names is not enough — "Trump and Biden" must not become an
// exact intersection. A trailing incident cue, a suffix, or an ordinal makes
// the location explicit.
const STANDALONE_CROSS_STREET_CUE =
  /\b([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\s+(?:and|&)\s+([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\b(?=\s*(?:closed|blocked|shut|near|area|scene|intersection))\b/gi;
const STANDALONE_CROSS_STREET_ORDINAL =
  /\b([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\s+(?:and|&)\s+([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\b/gi;

// Copy/paste from a publisher routinely turns ASCII hyphens into typographic
// dashes (en, em, non-breaking) and spaces into non-breaking spaces. Keep the
// separator class Unicode-aware; otherwise the redactor misses the shapes a
// human is most likely to paste.
const PHONE_SEPARATOR = '[\\s.\\-\\u2010\\u2011\\u2012\\u2013\\u2014\\u2015]';
const PHONE_NUMBER = new RegExp(
  `(?:\\+?1${PHONE_SEPARATOR}?)?(?:\\(\\d{3}\\)|\\d{3})${PHONE_SEPARATOR}?\\d{3}${PHONE_SEPARATOR}?\\d{4}\\b`,
  'g'
);
const EMAIL_ADDRESS = /[^\s@]+@[^\s@]+\.[a-z0-9-]+/gi;

export type SourceReportLocation = {
  precision: 'exact' | 'street' | 'approximate' | 'unstated';
  /** The street, address, or intersection the source published, if any. */
  exact: string | null;
  /** City/state fallback, always safe to show when the source supplied it. */
  approximate: string | null;
};

type Rule = {
  pattern: RegExp;
  group?: number;
  mode: 'house' | 'intersection';
  validate?: (value: string) => boolean;
};

// Order is specificity: a house number or intersection anywhere in the text
// wins over a bare street name in a shorter title.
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
    // "Main and 5th" is an intersection; "Trump and Biden" is not.
    validate: (value) => /\d{1,3}(?:st|nd|rd|th)\b/i.test(value),
  },
];

function clean(value: string) {
  return value
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
    .trim()
    .slice(0, 160);
}

function acceptable(value: string, structural = false) {
  const probe = structural ? value.replace(/\b(?:and|&|at|near|on|corner of)\b/gi, ' ') : value;
  return probe.length > 1 && !NON_ADDRESS_WORDS.test(probe);
}

function acceptableHouse(value: string) {
  // The regex is case-insensitive so a lowercase publisher address still
  // resolves, which means the guard must look at the whole matched span rather
  // than only its first word: "3 injured near Main Street" otherwise becomes a
  // house on "injured near Main Street".
  const streetPart = value.replace(/^\d{1,5}\s+/, '');
  return value.length > 1 && Boolean(streetPart) && !NON_ADDRESS_WORDS.test(streetPart);
}

function acceptableStreet(value: string) {
  // A six-digit leading token is a case number, not a house number.
  return acceptable(value) && !/^\d{6,}\s/.test(value);
}

function findMatch(text: string, rule: Rule) {
  rule.pattern.lastIndex = 0;

  // A guarded regex can match prose before the real location in the same
  // string ("3 people were seen near Main Street"). Keep scanning until a
  // candidate passes the guard instead of giving up on the first match.
  let result = rule.pattern.exec(text);
  while (result) {
    const value = clean(result[rule.group ?? 0] ?? result[0]);
    const valid =
      rule.mode === 'house'
        ? acceptableHouse(value)
        : acceptable(value, rule.mode === 'intersection');
    if (valid && (!rule.validate || rule.validate(value))) {
      return value.replace(/^(?:at|near|on|corner of)\s+/i, '') || null;
    }
    if (result.index === rule.pattern.lastIndex) rule.pattern.lastIndex += 1;
    result = rule.pattern.exec(text);
  }

  return null;
}

function stripArea(
  value: string,
  city: string | null | undefined,
  state: string | null | undefined
) {
  const cleanCity = city ? redactSourceReportContacts(city).trim() : '';
  if (!cleanCity) return value;
  const cityPattern = cleanCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const statePattern = state?.trim()
    ? `(?:[,\\s]+${state.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})?`
    : '';
  return value.replace(new RegExp(`[,\\s]+${cityPattern}${statePattern}\\s*$`, 'i'), '').trim();
}

// A short street name can sit after prose: "event on Main Street" or
// "3 people were seen near Main Street". Walk backwards from each suffix and
// take the longest window that still passes the guard. For "Grove Florin Rd"
// that is the full two-word name; for the prose cases it is just "Main Street".
function streetOnly(text: string) {
  const suffixPattern = new RegExp(STREET_SUFFIX, 'gi');
  let suffix = suffixPattern.exec(text);
  while (suffix) {
    const words = text.slice(0, suffix.index).trim().split(/\s+/).filter(Boolean);
    for (let count = Math.min(3, words.length); count >= 1; count -= 1) {
      const value = clean(`${words.slice(-count).join(' ')} ${suffix[0]}`);
      if (acceptableStreet(value)) return value;
    }
    if (suffix.index === suffixPattern.lastIndex) suffixPattern.lastIndex += 1;
    suffix = suffixPattern.exec(text);
  }
  return null;
}

function exactLocation(candidates: string[]) {
  for (const rule of RULES) {
    for (const text of candidates) {
      const value = findMatch(text, rule);
      if (value) {
        return { text: value, precision: 'exact' as const };
      }
    }
  }

  for (const text of candidates) {
    const value = streetOnly(text);
    if (value) {
      // A suffix scan can recover a full house address whose first match was
      // rejected by a prose guard. It is still exact when it carries a house
      // number; a bare street stays a street-level approximation.
      return {
        text: value,
        precision: /^\d{1,5}\s/.test(value) ? ('exact' as const) : ('street' as const),
      };
    }
  }

  return null;
}

function approximateLocation(
  city: string | null | undefined,
  stateCode: string | null | undefined
) {
  const cleanCity = city?.normalize('NFKC').replace(/\s+/g, ' ').trim() ?? '';
  const cleanState = stateCode?.trim().toUpperCase() ?? '';
  const value = cleanCity && cleanState ? `${cleanCity}, ${cleanState}` : cleanCity || cleanState;
  return value ? redactSourceReportContacts(value) : null;
}

/**
 * Resolve the most specific location a source report gives us. The raw source
 * title is checked first because publishers often put the address there; the
 * raw body follows. The AI digest is deliberately excluded: a location line
 * must come from the publisher, not a model summary. A street with no house
 * number is a street-level approximation, not an exact address. A source with
 * no street detail still gets its city/state, and a source with neither is
 * explicitly unstated.
 */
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
    .map((value) => (value ? stripContacts(value) : value))
    .filter((value): value is string => Boolean(value));

  const found = exactLocation(candidates);
  const approximate = approximateLocation(input.city, input.state_code);
  const exact = found ? stripArea(found.text, input.city, input.state_code) : null;

  return {
    precision: found ? found.precision : approximate ? 'approximate' : 'unstated',
    exact: exact ? redactSourceReportContacts(exact) : null,
    approximate,
  };
}

/**
 * A location candidate must not carry contact details. Remove them before
 * extraction, not just before rendering: a phone tail can otherwise look like
 * a house number.
 */
function stripContacts(value: string) {
  return value.replace(PHONE_NUMBER, ' ').replace(EMAIL_ADDRESS, ' ');
}

/**
 * Contact details are not part of the incident location. Keep the published
 * address, street, intersection, and ZIP; remove phone numbers and emails.
 */
export function redactSourceReportContacts(value: string) {
  return value
    .replace(PHONE_NUMBER, '[phone number withheld]')
    .replace(EMAIL_ADDRESS, '[email withheld]');
}
