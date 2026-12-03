// Copy/paste routinely turns hyphens into typographic dashes and spaces into
// non-breaking space. The sanitizer must see the shapes a publisher actually
// supplies, not only ASCII.
const SEPARATOR_CLASS = '[\\s.\\-\\u2010\\u2011\\u2012\\u2013\\u2014\\u2015]';
const PHONE_NUMBER = new RegExp(
  `(?:\\+?1${SEPARATOR_CLASS}?)?(?:\\(\\d{3}\\)|\\d{3})${SEPARATOR_CLASS}?\\d{3}${SEPARATOR_CLASS}?\\d{4}\\b`,
  'g'
);
const EMAIL_ADDRESS = /[^\s@]+@[^\s@]+\.[a-z0-9-]+/gi;

function replaceContacts(value: string, phone: string, email: string) {
  // Email first: a numeric local part (916-555-1212@example.org) otherwise
  // loses its phone-shaped prefix before the email matcher sees the whole
  // address, leaving a malformed placeholder behind.
  return value.replace(EMAIL_ADDRESS, email).replace(PHONE_NUMBER, phone);
}

/** The one display sanitizer for phones and emails. */
export function redactSourceReportContacts(value: string) {
  return replaceContacts(value, '[phone number withheld]', '[email withheld]');
}

/** True when the sanitizer would change the value. */
export function sourceReportHasContacts(value: string) {
  return redactSourceReportContacts(value) !== value;
}

/** Remove contacts where a placeholder would corrupt structured text. */
export function removeSourceReportContacts(value: string) {
  return replaceContacts(value, ' ', ' ');
}
