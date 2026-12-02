import { compareCommunityPublishers } from '../../supabase/functions/_shared/ice-community-publishers';
import type { IceSourceReport } from './ice-crawl-types';

/**
 * Community publishers lead within each geographic tier. The sort is stable,
 * so the existing newest-first order inside each tier is preserved.
 */
export function prioritizeCommunityReports(reports: readonly IceSourceReport[]): IceSourceReport[] {
  return [...reports].sort((left, right) =>
    compareCommunityPublishers(left.source_url, right.source_url)
  );
}

/**
 * Compose the web-report preview from the visitor's city, state, and the
 * nationwide fallback. Local reports always lead; nationwide fills the rest.
 * Deduplicating by id prevents a state report from appearing twice when the
 * city query already returned it.
 */
export function rankWebReports({
  cityReports,
  stateReports,
  nationwide,
  limit = 12,
}: {
  cityReports: readonly IceSourceReport[];
  stateReports: readonly IceSourceReport[];
  nationwide: readonly IceSourceReport[];
  limit?: number;
}) {
  const local = [
    ...prioritizeCommunityReports(cityReports),
    ...prioritizeCommunityReports(stateReports),
  ];
  const merged = [
    ...new Map(
      [...local, ...prioritizeCommunityReports(nationwide)].map((report) => [report.id, report])
    ).values(),
  ].slice(0, Math.max(1, limit));

  return {
    reports: merged,
    localCount: new Set(local.map(({ id }) => id)).size,
  };
}
