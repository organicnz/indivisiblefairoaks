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

import { GET } from '@/app/api/ice-source-reports/route';
import { createMockAdminClient } from '@/lib/__tests__/supabase-mock';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';

const PAST = '2020-01-01T00:00:00.000Z';

beforeEach(() => {
  routeStore.current = createMockAdminClient({
    ice_source_reports: {
      rows: [
        {
          id: 'route-contact-row',
          source_name: 'News desk 916–555–1212 tipline@example.org',
          source_url: 'https://www.stopice.net/?id=7&note=clean&note=tipline@example.org',
          source_title: 'Report 916‑555‑1212',
          source_published_at: null,
          source_retrieved_at: PAST,
          title: 'Call 916—555—1212',
          text_content: 'Call 916-555-1212 or email tipline@example.org.',
          city: 'Vista 916-555-1212',
          state_code: 'CA',
          kind: 'enforcement',
          extraction_method: 'feed',
          dedupe_key: 'route-contact-row',
          published_at: PAST,
          publication_status: 'published',
          provenance: 'crawl',
          rights_status: 'confirmed',
          refined_text: 'Digest 916-555-1212',
          refined_at: null,
        },
        {
          id: 'route-digest-row',
          source_name: 'Stop ICE Alerts Network',
          source_url: 'https://www.stopice.net/?alert=1',
          source_title: null,
          source_published_at: null,
          source_retrieved_at: PAST,
          title: 'Source report',
          text_content:
            'ICE Los Angeles arrested 12 people during an operation on Tuesday after a months-long investigation, the agency said.',
          city: 'Los Angeles',
          state_code: 'CA',
          kind: 'enforcement',
          extraction_method: 'feed',
          dedupe_key: 'route-digest-row',
          published_at: PAST,
          publication_status: 'published',
          provenance: 'crawl',
          rights_status: 'confirmed',
          refined_text:
            'Federal immigration agents detained 12 people in Los Angeles on Tuesday during an operation, officials said. Investigators described the operation as the result of a six-month inquiry. No one was injured in the arrests, the agency said.',
          refined_at: null,
        },
      ],
    },
  }) as unknown as IceCrawlStore;
});

describe('GET /api/ice-source-reports', () => {
  it('returns contact-safe report projections', async () => {
    const response = await GET(new Request('http://localhost/api/ice-source-reports'));
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      reports: Array<{
        id: string;
        source_name: string;
        source_title: string | null;
        title: string;
        text_content: string;
        refined_text: string | null;
        city: string | null;
        summary: string | null;
        description: {
          kind: 'digest' | 'source';
          label: string;
          note: string;
          text: string;
        } | null;
      }>;
    };
    const serialized = JSON.stringify(body);

    expect(body.reports[0]?.id).toBe('route-contact-row');
    expect(serialized).not.toContain('916–555–1212');
    expect(serialized).not.toContain('916‑555‑1212');
    expect(serialized).not.toContain('916—555—1212');
    expect(serialized).not.toContain('916-555-1212');
    expect(serialized).not.toContain('tipline@example.org');
    expect(serialized).toContain('https://www.stopice.net/?id=7');
    expect(serialized).toContain('[phone number withheld]');
    expect(serialized).toContain('[email withheld]');
    expect(body.reports[0]?.description?.kind).toBe('source');
    expect(body.reports[0]?.description?.text).toContain('[phone number withheld]');
    expect(body.reports[0]?.description?.text).toContain('[email withheld]');
    expect(JSON.stringify(body.reports[0]?.description)).not.toContain('tipline@example.org');
  });

  it('serves a stored digest as the description', async () => {
    const response = await GET(new Request('http://localhost/api/ice-source-reports?per_page=2'));
    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      reports: Array<{
        id: string;
        description: { kind: 'digest' | 'source'; label: string; text: string } | null;
      }>;
    };
    const digest = body.reports.find((report) => report.id === 'route-digest-row');

    expect(digest?.description?.kind).toBe('digest');
    expect(digest?.description?.label).toBe('AI digest');
    expect(digest?.description?.text).toContain('Federal immigration agents detained 12 people');
  });
});
