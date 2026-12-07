import type { IceSourceReport } from './ice-crawl-types';
import { publicSourceReports } from './ice-source-report-publication';
import { rankWebReports } from './ice-source-report-ranking';
import type { WebReportsReader } from './ice-source-report-reader-contract';

/**
 * Deterministic source reports for the throwaway E2E bundle.
 *
 * `next.config.ts` aliases `@/lib/ice-source-report-reader` to this module only
 * when `NEXT_E2E_BUILD=true`. The production component never imports this
 * file, so Turbopack cannot put its fixture data or source map in a shipping
 * artifact. `scripts/check-e2e-fixture-bundle.mjs` enforces both directions.
 *
 * The normal preview reads a service-role-backed store. CI deliberately does
 * not give a fork PR that secret, so a real read would render the unavailable
 * state and the location-ranking browser assertion could never pass. The
 * fixture feeds the real ranking function, not a mock of it.
 */
function report(
  input: Pick<
    IceSourceReport,
    | 'id'
    | 'source_name'
    | 'source_url'
    | 'source_title'
    | 'source_published_at'
    | 'source_retrieved_at'
    | 'title'
    | 'text_content'
    | 'city'
    | 'state_code'
    | 'kind'
    | 'published_at'
  >
): IceSourceReport {
  return {
    ...input,
    refined_text: null,
    refined_at: null,
    extraction_method: 'feed',
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    summary: input.text_content,
    discovery_id: null,
  };
}

export const E2E_SOURCE_REPORTS: IceSourceReport[] = [
  report({
    id: 'e2e-source-report-ca-sacramento',
    source_name: 'Sacramento Community News — 916–555–1212',
    source_url: 'https://www.stopice.net/?alert=e2e-sacramento-enforcement',
    source_title: 'Sacramento enforcement report — call 916-555-1212',
    source_published_at: '2026-12-01T12:00:00.000Z',
    source_retrieved_at: '2026-12-01T12:05:00.000Z',
    title: 'Sacramento enforcement report — call 916-555-1212',
    text_content:
      'A report used by the browser suite. ICE agents were seen at 123 Main St, Sacramento, CA. Call 916-555-1212 or email tipline@example.org.',
    city: 'Sacramento',
    state_code: 'CA',
    kind: 'enforcement',
    published_at: '2026-12-01T12:05:00.000Z',
  }),
  report({
    id: 'e2e-source-report-ca-oakland',
    source_name: 'Oakland Community News',
    source_url: 'https://www.stopice.net/?alert=e2e-oakland-detention',
    source_title: 'Oakland detention report',
    source_published_at: '2026-12-01T11:00:00.000Z',
    source_retrieved_at: '2026-12-01T11:05:00.000Z',
    title: 'Oakland detention report',
    text_content:
      'A second California report used by the browser suite. ICE activity was reported near Main Street.',
    city: 'Oakland',
    state_code: 'CA',
    kind: 'detention',
    published_at: '2026-12-01T11:05:00.000Z',
  }),
  report({
    id: 'e2e-source-report-il-chicago',
    source_name: 'Chicago Community News',
    source_url: 'https://www.stopice.net/?alert=e2e-chicago-checkpoint',
    source_title: 'Chicago checkpoint report',
    source_published_at: '2026-12-01T10:00:00.000Z',
    source_retrieved_at: '2026-12-01T10:05:00.000Z',
    title: 'Chicago checkpoint report',
    text_content: 'An out-of-state report used by the browser suite.',
    city: 'Chicago',
    state_code: 'IL',
    kind: 'checkpoint',
    published_at: '2026-12-01T10:05:00.000Z',
  }),
];

const E2E_PUBLIC_SOURCE_REPORTS = publicSourceReports(E2E_SOURCE_REPORTS);

export const readWebReports: WebReportsReader = async (place) => {
  const cityReports = place?.city
    ? E2E_PUBLIC_SOURCE_REPORTS.filter(
        (report) => report.state_code === place.stateCode && report.city === place.city
      )
    : [];
  const stateReports = place
    ? E2E_PUBLIC_SOURCE_REPORTS.filter((report) => report.state_code === place.stateCode)
    : [];

  return {
    ...rankWebReports({ cityReports, stateReports, nationwide: E2E_PUBLIC_SOURCE_REPORTS }),
    total: E2E_PUBLIC_SOURCE_REPORTS.length,
    unavailable: false,
  };
};
