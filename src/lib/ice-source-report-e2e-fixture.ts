import type { IceSourceReport } from './ice-crawl-types';
import { rankWebReports } from './ice-source-report-ranking';

/**
 * A deterministic source-report set for the throwaway E2E bundle.
 *
 * The web-report preview normally reads the service-role-backed crawl store.
 * CI deliberately does not give a fork PR that secret, so the preview would
 * render its unavailable state and the location-ranking browser assertion
 * could never pass. Local runs hid that mismatch because `.env.local` supplied
 * the secret. This fixture is part of the E2E build only (`NEXT_E2E_BUILD`),
 * never the production build, and keeps the real ranking code under test.
 */
const E2E_SOURCE_REPORTS: IceSourceReport[] = [
  {
    id: 'e2e-source-report-ca-sacramento',
    source_name: 'Sacramento Community News',
    source_url: 'https://example.org/e2e/sacramento-enforcement',
    source_title: 'Sacramento enforcement report',
    source_published_at: '2026-12-01T12:00:00.000Z',
    source_retrieved_at: '2026-12-01T12:05:00.000Z',
    title: 'Sacramento enforcement report',
    text_content: 'A city-level report used by the browser suite.',
    refined_text: null,
    refined_at: null,
    city: 'Sacramento',
    state_code: 'CA',
    kind: 'enforcement',
    extraction_method: 'feed',
    published_at: '2026-12-01T12:05:00.000Z',
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    summary: 'A city-level report used by the browser suite.',
    discovery_id: null,
  },
  {
    id: 'e2e-source-report-ca-oakland',
    source_name: 'Oakland Community News',
    source_url: 'https://example.org/e2e/oakland-detention',
    source_title: 'Oakland detention report',
    source_published_at: '2026-12-01T11:00:00.000Z',
    source_retrieved_at: '2026-12-01T11:05:00.000Z',
    title: 'Oakland detention report',
    text_content: 'A second California report used by the browser suite.',
    refined_text: null,
    refined_at: null,
    city: 'Oakland',
    state_code: 'CA',
    kind: 'detention',
    extraction_method: 'feed',
    published_at: '2026-12-01T11:05:00.000Z',
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    summary: 'A second California report used by the browser suite.',
    discovery_id: null,
  },
  {
    id: 'e2e-source-report-il-chicago',
    source_name: 'Chicago Community News',
    source_url: 'https://example.org/e2e/chicago-checkpoint',
    source_title: 'Chicago checkpoint report',
    source_published_at: '2026-12-01T10:00:00.000Z',
    source_retrieved_at: '2026-12-01T10:05:00.000Z',
    title: 'Chicago checkpoint report',
    text_content: 'An out-of-state report used by the browser suite.',
    refined_text: null,
    refined_at: null,
    city: 'Chicago',
    state_code: 'IL',
    kind: 'checkpoint',
    extraction_method: 'feed',
    published_at: '2026-12-01T10:05:00.000Z',
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    summary: 'An out-of-state report used by the browser suite.',
    discovery_id: null,
  },
];

export function e2eWebReports(place: { stateCode: string; city: string } | null) {
  const cityReports =
    place?.city !== undefined
      ? E2E_SOURCE_REPORTS.filter(
          (report) => report.state_code === place.stateCode && report.city === place.city
        )
      : [];
  const stateReports = place
    ? E2E_SOURCE_REPORTS.filter((report) => report.state_code === place.stateCode)
    : [];

  return {
    ...rankWebReports({ cityReports, stateReports, nationwide: E2E_SOURCE_REPORTS }),
    total: E2E_SOURCE_REPORTS.length,
    unavailable: false,
  };
}
