// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const routeStore = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@/lib/ice-crawl-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ice-crawl-store')>();
  return { ...actual, getIceCrawlStore: () => routeStore.current };
});
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, connection: async () => undefined };
});

import { GET } from '@/app/api/ice-source-reports/summary/route';
import { createMockAdminClient } from '@/lib/__tests__/supabase-mock';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';

const PAST = '2020-01-01T00:00:00.000Z';

function contactRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'summary-contact-row',
    source_name: 'News desk 916–555–1212 tipline@example.org',
    source_url: 'https://example.com/ice?note=clean&note=tipline@example.org&id=7',
    source_title: null,
    source_published_at: null,
    source_retrieved_at: PAST,
    title: 'Source report: unknown location',
    text_content: 'Call 916-555-1212.',
    city: 'Vista',
    state_code: 'CA',
    kind: 'enforcement',
    extraction_method: 'feed',
    dedupe_key: 'summary-contact-row',
    published_at: PAST,
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    refined_text: null,
    refined_at: null,
    ...overrides,
  };
}

function storeWith(rows: ReturnType<typeof contactRow>[]) {
  return createMockAdminClient({ ice_source_reports: { rows } }) as unknown as IceCrawlStore;
}

beforeEach(() => {
  routeStore.current = storeWith([contactRow()]);
});

describe('GET /api/ice-source-reports/summary', () => {
  it('sanitizes the public source name and source URL', async () => {
    const response = await GET(
      new Request('http://localhost/api/ice-source-reports/summary?city=Vista&state=CA')
    );
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      total: number;
      recent: Array<{ sourceName: string; sourceUrl: string; displayTitle: string }>;
    };
    const serialized = JSON.stringify(body);

    expect(body.total).toBe(1);
    expect(body.recent[0]?.sourceUrl).toBe('https://example.com/ice?id=7');
    expect(serialized).not.toContain('916–555–1212');
    expect(serialized).not.toContain('tipline@example.org');
    expect(serialized).toContain('[phone number withheld]');
    expect(serialized).toContain('[email withheld]');
  });

  it('reduces a pathname-contact source URL to its origin', async () => {
    routeStore.current = storeWith([
      contactRow({
        id: 'summary-path-contact-row',
        dedupe_key: 'summary-path-contact-row',
        source_url: 'https://example.com/916-555-1212?note=clean&id=7',
      }),
    ]);

    const response = await GET(
      new Request('http://localhost/api/ice-source-reports/summary?city=Vista&state=CA')
    );
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      total: number;
      recent: Array<{ sourceName: string; sourceUrl: string; displayTitle: string }>;
    };

    expect(body.total).toBe(1);
    expect(body.recent[0]?.sourceUrl).toBe('https://example.com');
    expect(JSON.stringify(body)).not.toContain('916-555-1212');
    expect(body.recent[0]?.sourceName).toContain('[phone number withheld]');
  });
});
