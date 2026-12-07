// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const publicStore = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@/lib/ice-crawl-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ice-crawl-store')>();
  return { ...actual, getIceCrawlStore: () => publicStore.current };
});
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, connection: async () => undefined };
});

import { GET as getReportsExport } from '@/app/api/ice-source-reports/export/route';
import { GET as getReports } from '@/app/api/ice-source-reports/route';
import { GET as getSummary } from '@/app/api/ice-source-reports/summary/route';
import { readArchive } from '@/components/ice-alerts/web-reports/web-reports-query';
import { createMockAdminClient } from '@/lib/__tests__/supabase-mock';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';
import { getPublicSourceReportReader } from '@/lib/ice-source-report-public-read';
import type { PublicSourceReport } from '@/lib/ice-source-report-publication';
import { readWebReports } from '@/lib/ice-source-report-reader';

const PAST = '2020-01-01T00:00:00.000Z';
const RAW_PHONE = '916-555-1212';
const RAW_EMAIL = 'tipline@example.org';

beforeEach(() => {
  publicStore.current = createMockAdminClient({
    ice_source_reports: {
      rows: [
        {
          id: 'consumer-contact-row',
          source_name: 'News desk 916–555–1212 tipline@example.org',
          source_url: 'https://www.stopice.net/?id=7&note=clean&note=tipline@example.org',
          source_title: 'Report 916‑555‑1212',
          source_published_at: null,
          source_retrieved_at: PAST,
          title: 'Call 916—555—1212',
          text_content: 'Call 916-555-1212 or email tipline@example.org.',
          city: 'Vista',
          state_code: 'CA',
          kind: 'enforcement',
          extraction_method: 'feed',
          dedupe_key: 'consumer-contact-row',
          published_at: PAST,
          publication_status: 'published',
          provenance: 'crawl',
          rights_status: 'confirmed',
          refined_text: 'Digest 916-555-1212',
          refined_at: null,
        },
      ],
    },
  }) as unknown as IceCrawlStore;
});

function expectProjected(label: string, reports: PublicSourceReport[]) {
  expect(reports.length, label).toBeGreaterThan(0);
  const serialized = JSON.stringify(reports);
  expect(serialized, label).not.toContain(RAW_PHONE);
  expect(serialized, label).not.toContain(RAW_EMAIL);
  for (const report of reports) {
    expect(report.description, label).not.toBeNull();
    expect(report.description?.text, label).toContain('[phone number withheld]');
    expect(report.source_name, label).toContain('[phone number withheld]');
  }
}

describe('public source-report consumers', () => {
  it('serves only projected rows through every public consumer', async () => {
    const reader = getPublicSourceReportReader();
    if (!reader) throw new Error('expected the public source-report reader');
    expectProjected('reader', await reader.rows(20));

    const homepage = await readWebReports(null);
    expectProjected('homepage', homepage.reports);

    const archive = await readArchive(1, {
      query: '',
      kind: 'all',
      stateCode: '',
      city: '',
    });
    expectProjected('archive', archive.reports);

    const listResponse = await getReports(
      new Request('http://localhost/api/ice-source-reports?per_page=20')
    );
    expect(listResponse.status).toBe(200);
    const list = (await listResponse.json()) as { reports: PublicSourceReport[] };
    expectProjected('json list', list.reports);

    const jsonExportResponse = await getReportsExport(
      new Request('http://localhost/api/ice-source-reports/export?format=json')
    );
    expect(jsonExportResponse.status).toBe(200);
    const exported = (await jsonExportResponse.json()) as { reports: PublicSourceReport[] };
    expectProjected('json export', exported.reports);

    const xmlExportResponse = await getReportsExport(
      new Request('http://localhost/api/ice-source-reports/export?format=xml')
    );
    expect(xmlExportResponse.status).toBe(200);
    const xml = await xmlExportResponse.text();
    expect(xml).not.toContain(RAW_PHONE);
    expect(xml).not.toContain(RAW_EMAIL);
    expect(xml).toContain('[phone number withheld]');
    expect(xml).toContain('<description>');

    const summaryResponse = await getSummary(
      new Request('http://localhost/api/ice-source-reports/summary?city=Vista&state=CA')
    );
    expect(summaryResponse.status).toBe(200);
    const summary = await summaryResponse.json();
    expect(JSON.stringify(summary)).not.toContain(RAW_PHONE);
    expect(JSON.stringify(summary)).not.toContain(RAW_EMAIL);
    expect(summary.recent[0].sourceName).toContain('[phone number withheld]');
    expect(summary.recent[0].sourceUrl).not.toContain(RAW_EMAIL);
  });
});
