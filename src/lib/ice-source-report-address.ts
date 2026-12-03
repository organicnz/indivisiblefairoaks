/**
 * One address policy for every public source-report surface.
 *
 * The body projection and the headline projection used to own separate street
 * regexes. The headline copy was narrower, so `123 Oak Terrace`, `Main and Oak`
 * and `5th and Main` could render in a card title even though the same text was
 * withheld from its body. Keep the matcher here so a new suffix or cross-street
 * form cannot fix one surface while leaving the other exposed.
 */

const STREET_SUFFIX =
  '(?:street|st\\.?|avenue|ave\\.?|road|rd\\.?|boulevard|blvd\\.?|lane|ln\\.?|drive|dr\\.?|court|ct\\.?|way|place|pl\\.?|terrace|ter\\.?|trail|trl\\.?|circle|cir\\.?|parkway|pkwy\\.?|square|sq\\.?|highway|hwy\\.?|freeway|fwy\\.?)';
const STREET_NAME_SUFFIX =
  'street|st\\.?|avenue|ave\\.?|road|rd\\.?|boulevard|blvd\\.?|lane|ln\\.?|drive|dr\\.?|court|ct\\.?|way|place|pl\\.?|terrace|ter\\.?|trail|trl\\.?|circle|cir\\.?|parkway|pkwy\\.?|square|sq\\.?|highway|hwy\\.?|freeway|fwy\\.?';
const STREET_WORD = "(?:[a-z0-9][\\w.'-]*\\s+){1,3}";

// A leading count is not a house number: "3 ICE agents were seen near Main
// Street" must stay a readable alert. The next-word guard rejects the common
// report nouns before the address pattern can swallow the sentence, and the
// between-words guard does the same for prose that starts with a color or size.
const HOUSE_NUMBER =
  /\b\d{1,6}[ \t]+(?!am\b|pm\b|people\b|person\b|agents?\b|officers?\b|deputies\b|troopers\b|police\b|ice\b|border\b|patrol\b|immigration\b|migrants?\b|men\b|women\b|children\b|individuals\b|arrests?\b|arrested\b|detained\b|stopped\b|pulled\b|driving\b|drivers?\b|vehicles?\b|cars?\b|trucks?\b|suvs?\b|vans?\b|parked\b|blocked\b|closed\b|gathered\b|protest(?:s|ers|ing)?\b|scene\b|area\b|were\b|was\b|are\b|is\b|be\b|been\b|being\b|seen\b|spotted\b|reported\b|say\b|said\b|says\b)([^,\n]{2,80})\b(?:street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?|lane|ln\.?|drive|dr\.?|court|ct\.?|way|place|pl\.?|terrace|ter\.?|trail|trl\.?|circle|cir\.?|parkway|pkwy\.?|square|sq\.?|highway|hwy\.?|freeway|fwy\.?)\b/iu;
// A suffix-less house number is still a house number when it follows a
// location preposition: "at 123 Main". The name guard keeps counts and times
// such as "at 12 noon" from being treated as an address.
const HOUSE_NUMBER_UNSUFFIXED = /\b(at|near|on|in)[ \t]+\d{1,6}[ \t]+([A-Za-z][\w.'-]{2,})\b/giu;
// A comma followed by a city is enough context without a preposition:
// "123 Main, Vista". The name guard keeps dates and counts out.
const HOUSE_NUMBER_CITY =
  /\b\d{1,6}\s+([A-Za-z][\w.'-]{2,})\s*,\s*[A-Za-z][\w.'-]+(?:\s+[A-Za-z]{2})?\b/gi;
const NON_ADDRESS_NAME =
  /^(?:am|pm|noon|midnight|today|yesterday|tomorrow|tonight|morning|afternoon|evening|night|week|month|year|days?|weeks?|months?|years?|hours?|minutes?|seconds?|miles?|meters?|kilometers?|feet|blocks?|mph|km|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|election|elections|vote|voters|primary|general|midterm|president|presidential|congress|senate|senator|representative|governor|mayor|administration|department|agency|court|judge|justice|bill|law|policy|budget|report|reports|update|news|community|city|county|state|nation|national|federal|local|public|officials|government|residents|workers|students|families)$/i;
const NON_STREET_WORDS =
  /\b(?:people|person|agents?|officers?|deputies|troopers|police|sheriff|ice|cbp|dhs|doj|fbi|border|patrol|immigration|migrants?|men|women|children|individuals|arrests?|arrested|detained|stopped|pulled|driving|drivers?|vehicles?|cars?|trucks?|suvs?|vans?|parked|blocked|closed|gathered|protest(?:s|ers|ing)?|scene|area|were|was|are|is|be|been|being|seen|spotted|reported|say|said|says|at|in|on|near|by|with|and|or|the|a|an|of|to|from|for|during|after|before|around|about|approximately)\b/i;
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
  '(?:[Ss]treet|[Ss]t\\.?|[Aa]venue|[Aa]ve\\.?|[Rr]oad|[Rr]d\\.?|[Bb]oulevard|[Bb]lvd\\.?|[Ll]ane|[Ll]n\\.?|[Dd]rive|[Dd]r\\.?|[Cc]ourt|[Cc]t\\.?|[Ww]ay|[Pp]lace|[Pp]l\\.?|[Tt]errace|[Tt]er\\.?|[Tt]rail|[Tt]rl\\.?|[Cc]ircle|[Cc]ir\\.?|[Pp]arkway|[Pp]kwy\\.?|[Ss]quare|[Ss]q\\.?|[Hh]ighway|[Hh]wy\\.?|[Ff]reeway|[Ff]wy\\.?)';
const CROSS_STREET_CAPITALIZED = new RegExp(
  `\\b(?:[A-Z][\\w.'-]*\\s+){1,3}${CAPITALIZED_STREET_SUFFIX}\\s+(?:and|&|/)\\s+(?:[A-Z][\\w.'-]*\\s+){1,3}${CAPITALIZED_STREET_SUFFIX}\\b`,
  'gu'
);
// Named cross streets often omit both suffixes: "near Main and Oak",
// "at Main & Oak", "at Main and 5th". The negative lookahead keeps an agency
// pair such as "ICE and CBP" from being mistaken for a location.
const CROSS_STREET_NAME =
  "(?!(?:ice|cbp|dhs|doj|fbi|police|sheriff|border|patrol|agents?|officers?|deputies|troopers|people|person)\\b)[A-Z][\\w.'-]*";
const CROSS_STREET_PART = `(?:${CROSS_STREET_NAME}(?:\\s+${STREET_SUFFIX})?|\\d{1,3}(?:st|nd|rd|th)(?:\\s+${STREET_SUFFIX})?)`;
const CROSS_STREET_PAIR = new RegExp(
  `\\b(${LOCATION_PREPOSITION})\\s+(?:(?:the)\\s+)?${CROSS_STREET_PART}\\s+(?:and|&|/)\\s+${CROSS_STREET_PART}\\b`,
  'gu'
);
// A single street name after a location preposition. The narrower suffix list
// avoids turning "on my way" or "at my place" into a withheld address; the
// lookahead rejects a generic "on the street"; and the word guard stops a
// location phrase from swallowing prose such as "at a protest on Main Street".
const STREET_NAME_WORD =
  "(?!(?:on|at|near|along|off|onto|into|by|circling|were|was|are|is|be|been|being|seen|spotted|reported|say|said|says|people|person|agents?|officers?|deputies|troopers|police|sheriff|ice|cbp|border|patrol|immigration|migrants?|men|women|children|individuals|arrests?|arrested|detained|stopped|pulled|driving|drivers?|vehicles?|cars?|trucks?|suvs?|vans?|parked|blocked|closed|gathered|protest(?:s|ers|ing)?|scene|area|my|your|our|their|his|her|its|this|that|these|those|some|any|every|another)\\b)[a-z0-9][\\w.'-]*\\s+";
const STREET_NAME = new RegExp(
  `\\b(${LOCATION_PREPOSITION})\\s+(?!(?:the|a|an)\\s+(?:${STREET_NAME_SUFFIX})\\b)(?:(?:the|a|an)\\s+)?(?:${STREET_NAME_WORD}){1,3}(?:${STREET_NAME_SUFFIX})\\b`,
  'giu'
);
// A headline can be just the street: "Main Street", with no preposition.
// This is a title/body form, not a generic phrase, and the suffix must be a
// real street suffix.
const STANDALONE_STREET = new RegExp(
  `\\b(?:[A-Z][\\w.'-]*\\s+){1,3}(?:${CAPITALIZED_STREET_SUFFIX})\\b`,
  'gu'
);
// A pair with no preposition or suffix is still an intersection: "Main and
// Oak closed". Guards keep agency pairs ("ICE and CBP") and ordinary dates or
// counts out of the address policy.
const STANDALONE_CROSS_STREET =
  /\b([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\s+(?:and|&)\s+([A-Z][\w.'-]*|\d{1,3}(?:st|nd|rd|th))\b/g;
// A standalone house number and name: "ICE closed 123 Main". This is the last
// form with no preposition, suffix or comma to anchor it; the name guard is the
// only thing that keeps counts and dates readable.
const STANDALONE_HOUSE_NUMBER = /\b\d{1,6}\s+([A-Z][\w.'-]{2,})\b/g;
const ZIP_CODE = /\b([A-Z]{2})[ \t]+\d{5}(?:-\d{4})?\b/giu;
// A bare five-digit ZIP is still a ZIP when the publisher omits the state:
// "Vista 92083" and "Fort Myers 33916" both need the same treatment.
const BARE_ZIP_CODE = /\b\d{5}(?:-\d{4})?\b/g;
const PHONE_NUMBER = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
const EMAIL_ADDRESS = /[^\s@]+@[^\s@]+\.[a-z0-9-]+/gi;

function withholdHouseNumbers(value: string) {
  return value.replace(new RegExp(HOUSE_NUMBER.source, 'giu'), (match, between: string) =>
    NON_STREET_WORDS.test(between) ? match : '[street address withheld]'
  );
}

/** Replace street-level details in a public report body or title. */
export function withholdStreetLevelDetails(value: string) {
  return withholdHouseNumbers(value)
    .replace(CROSS_STREET, '$1 [street address withheld]')
    .replace(NUMBERED_CROSS_STREET, '$1 [street address withheld]')
    .replace(CROSS_STREET_BOUNDARY, '$1[street address withheld]')
    .replace(CROSS_STREET_CAPITALIZED, '[street address withheld]')
    .replace(CROSS_STREET_PAIR, '$1 [street address withheld]')
    .replace(STREET_NAME, '$1 [street address withheld]')
    .replace(HOUSE_NUMBER_UNSUFFIXED, (match, preposition: string, name: string) =>
      NON_STREET_WORDS.test(name) || NON_ADDRESS_NAME.test(name)
        ? match
        : `${preposition} [street address withheld]`
    )
    .replace(HOUSE_NUMBER_CITY, (match, name: string) =>
      NON_STREET_WORDS.test(name) || NON_ADDRESS_NAME.test(name)
        ? match
        : '[street address withheld]'
    )
    .replace(STANDALONE_CROSS_STREET, (match, left: string, right: string) =>
      NON_STREET_WORDS.test(left) ||
      NON_STREET_WORDS.test(right) ||
      NON_ADDRESS_NAME.test(left) ||
      NON_ADDRESS_NAME.test(right)
        ? match
        : '[street address withheld]'
    )
    .replace(STANDALONE_STREET, '[street address withheld]')
    .replace(STANDALONE_HOUSE_NUMBER, (match, name: string) =>
      NON_STREET_WORDS.test(name) || NON_ADDRESS_NAME.test(name)
        ? match
        : '[street address withheld]'
    )
    .replace(ZIP_CODE, '$1 [ZIP code withheld]')
    .replace(BARE_ZIP_CODE, '[ZIP code withheld]')
    .replace(PHONE_NUMBER, '[phone number withheld]')
    .replace(EMAIL_ADDRESS, '[email withheld]');
}

/** True when the text contains anything the public address policy withholds. */
export function containsStreetLevelLocation(value: string) {
  return withholdStreetLevelDetails(value) !== value;
}
