import { redactSourceReportContacts } from './ice-source-report-contact';

export function cleanSourceReportPlacePart(value: string) {
  return redactSourceReportContacts(value.normalize('NFKC').replace(/\s+/g, ' ').trim())
    .replace(/^[\s\-–—'.,]+|[\s\-–—'.,]+$/gu, '')
    .trim();
}

/** City/state fallback, or null when the publisher supplied neither. */
export function sourceReportPlace(
  city: string | null | undefined,
  stateCode: string | null | undefined
): string | null {
  const cleanCity = city ? cleanSourceReportPlacePart(city) : '';
  const cleanState = stateCode ? cleanSourceReportPlacePart(stateCode).toUpperCase() : '';
  return cleanCity && cleanState ? `${cleanCity}, ${cleanState}` : cleanCity || cleanState || null;
}

export function sourceReportPlaceLabel(city: string | null, stateCode: string | null): string {
  return sourceReportPlace(city, stateCode) ?? 'Location not stated';
}
