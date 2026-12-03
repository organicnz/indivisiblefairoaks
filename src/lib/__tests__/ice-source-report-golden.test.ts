// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { containsRawContact } from '@/lib/__tests__/fixtures/ice-source-report-contact';
import { GOLDEN_CASES, type GoldenCase } from '@/lib/__tests__/fixtures/ice-source-report-golden';
import type { IceSourceExtractionMethod, IceSourceReportKind } from '@/lib/ice-crawl-types';
import { redactSourceReportContacts } from '@/lib/ice-source-report-contact';
import { sourceReportBody } from '@/lib/ice-source-report-display';
import { sourceReportIncidentLocation } from '@/lib/ice-source-report-location-display';
import { sourceReportPlaceLabel } from '@/lib/ice-source-report-place';
import { contactSafeSourceUrl } from '@/lib/ice-source-report-publication';
import {
  iceSourceReportCityLevelTitle,
  iceSourceReportDisplayTitle,
} from '@/lib/ice-source-report-search';

function reportInput(golden: GoldenCase) {
  return {
    ...golden.input,
    kind: golden.input.kind as IceSourceReportKind,
    extraction_method: golden.input.extraction_method as IceSourceExtractionMethod,
    refined_text: golden.input.refined_text ?? null,
    provenance: 'crawl' as const,
    summary: null,
  };
}

describe('source report golden corpus', () => {
  it.each(GOLDEN_CASES)('$id keeps the captured projection', (golden) => {
    const input = reportInput(golden);
    const body = sourceReportBody(input);
    const sourceName = redactSourceReportContacts(golden.input.source_name);
    const sourceUrl = contactSafeSourceUrl(golden.input.source_url);

    expect(sourceReportIncidentLocation(input)).toEqual(golden.location);
    expect(sourceReportPlaceLabel(golden.input.city, golden.input.state_code)).toBe(golden.place);
    expect(iceSourceReportDisplayTitle(input)).toBe(golden.displayTitle);
    expect(iceSourceReportCityLevelTitle(input)).toBe(golden.cityTitle);
    expect(sourceName).toBe(golden.sourceName);
    expect(sourceUrl).toBe(golden.sourceUrl ?? golden.input.source_url);
    expect(body).toEqual(golden.body);

    const projections = [
      golden.location.exact,
      golden.location.approximate,
      golden.place,
      golden.displayTitle,
      golden.cityTitle,
      sourceName,
      sourceUrl,
      body?.text,
      body?.note,
    ].filter((value): value is string => Boolean(value));

    for (const value of projections) {
      expect(containsRawContact(value), `${golden.id}: ${value}`).toBe(false);
    }
  });
});
