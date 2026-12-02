import {
  ICE_INVARIANT_BASELINE,
  type IceInvariantCacheRow,
  type IceInvariantInput,
  type IceInvariantPage,
  type IceInvariantReport,
  type IceInvariantSource,
} from '@/lib/ice-invariant';

/**
 * A compact negative fixture can opt into the checked-in baseline instead of
 * duplicating thousands of report ids. Only the gate's inspected fields are
 * synthesized; the live path always uses the real Supabase rows.
 */
export type IceInvariantFixture = {
  extendsBaseline?: boolean;
  deletedBaselineIds?: readonly string[];
  publicPayload?: unknown;
  cacheRows?: readonly IceInvariantCacheRow[];
  sources?: readonly IceInvariantSource[];
  pages?: readonly IceInvariantPage[];
  reports?: readonly IceInvariantReport[];
};

export function baselineReports(): IceInvariantReport[] {
  const byId = new Map<string, IceInvariantReport>();

  for (const id of ICE_INVARIANT_BASELINE.publishedCommunityReportIds) {
    byId.set(id, {
      id,
      source_id: '11111111-1111-4111-8111-111111111111',
      page_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      source_url: 'https://stopice.net/?data=1',
      publication_status: 'published',
      provenance: 'community',
      source_name: 'Stop ICE Alerts Network',
    });
  }
  for (const id of ICE_INVARIANT_BASELINE.discoveryDraftIds) {
    byId.set(id, {
      id,
      source_id: '22222222-2222-4222-8222-222222222222',
      page_id: null,
      source_url: `https://independent.example/story-${id}`,
      publication_status: 'draft',
      provenance: 'discovery',
      source_name: 'Independent',
    });
  }
  for (const [outlet, ids] of Object.entries(ICE_INVARIANT_BASELINE.outletReportIds)) {
    for (const id of ids) {
      const existing = byId.get(id);
      if (existing) {
        byId.set(id, { ...existing, source_name: outlet });
      } else {
        byId.set(id, {
          id,
          source_id: '11111111-1111-4111-8111-111111111111',
          page_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          source_url: 'https://stopice.net/?data=1',
          publication_status: 'published',
          provenance: 'community',
          source_name: outlet,
        });
      }
    }
  }

  return [...byId.values()];
}

export function materializeIceInvariantFixture(fixture: IceInvariantFixture): IceInvariantInput {
  const deleted = new Set(fixture.deletedBaselineIds ?? []);
  const byId = new Map<string, IceInvariantReport>(
    baselineReports().map((report) => [report.id, report])
  );

  for (const report of fixture.reports ?? []) {
    if (!deleted.has(report.id)) byId.set(report.id, report);
  }

  return {
    publicPayload: fixture.publicPayload,
    cacheRows: fixture.cacheRows ?? [],
    sources: fixture.sources ?? [],
    pages: fixture.pages ?? [],
    reports: [...byId.values()].filter((report) => !deleted.has(report.id)),
  };
}
