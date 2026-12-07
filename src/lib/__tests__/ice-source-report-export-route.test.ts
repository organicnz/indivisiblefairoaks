// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const exportStore = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@/lib/ice-crawl-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ice-crawl-store')>();
  return { ...actual, getIceCrawlStore: () => exportStore.current };
});
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, connection: async () => undefined };
});

import { GET } from '@/app/api/ice-source-reports/export/route';
import { createMockAdminClient } from '@/lib/__tests__/supabase-mock';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';

const PAST = '2020-01-01T00:00:00.000Z';

function row(index: number) {
  return {
    id: `export-${String(index).padStart(4, '0')}`,
    source_name: index === 0 ? 'Example News 916–555–1212' : 'Example News',
    source_url:
      index === 0
        ? 'https://www.stopice.net/?note=clean&note=tipline@example.org'
        : 'https://example.com/ice',
    source_title: null,
    source_published_at: null,
    source_retrieved_at: PAST,
    title: `Report ${index}`,
    text_content:
      index === 0
        ? 'A source-attributed report. Call 916–555–1212 or email tipline@example.org.'
        : 'A source-attributed report about ICE enforcement activity.',
    city: 'Sacramento',
    state_code: 'CA',
    kind: 'enforcement',
    extraction_method: 'feed',
    dedupe_key: `export-${index}`,
    published_at: PAST,
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    refined_text: null,
    refined_at: null,
  };
}

beforeEach(() => {
  exportStore.current = createMockAdminClient({
    ice_source_reports: {
      rows: Array.from({ length: 1005 }, (_, index) => row(index)),
    },
  }) as unknown as IceCrawlStore;
});

describe('GET /api/ice-source-reports/export', () => {
  it('streams a 1,000-row chunk plus the remainder without an oversized id filter', async () => {
    const response = await GET(
      new Request('http://localhost/api/ice-source-reports/export?format=json')
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      total: number;
      reports: Array<{
        id: string;
        description: { kind: 'digest' | 'source'; label: string; text: string } | null;
      }>;
    };
    expect(body.total).toBe(1005);
    expect(body.reports).toHaveLength(1005);
    expect(body.reports[0]?.id).toBe('export-0000');
    expect(body.reports[1004]?.id).toBe('export-1004');
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('916–555–1212');
    expect(serialized).not.toContain('tipline@example.org');
    expect(serialized).toContain('[phone number withheld]');
    expect(serialized).toContain('[email withheld]');
    expect(body.reports[0]?.description?.kind).toBe('source');
    expect(body.reports[0]?.description?.text).toContain('[phone number withheld]');
    expect(JSON.stringify(body.reports[0]?.description)).not.toContain('tipline@example.org');
  });

  it('serves the description in the default XML export', async () => {
    const response = await GET(
      new Request('http://localhost/api/ice-source-reports/export?format=xml')
    );

    expect(response.status).toBe(200);
    const xml = await response.text();
    expect(xml).toContain('<description>');
    expect(xml).toContain('<label>Source summary</label>');
    expect(xml).toContain('[phone number withheld]');
    expect(xml).not.toContain('tipline@example.org');
  });
});
