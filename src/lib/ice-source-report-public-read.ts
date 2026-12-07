import {
  getIceCrawlStore,
  getPublishedSourceReportCount,
  getPublishedSourceReports,
  type IceCrawlStore,
} from './ice-crawl-store';
import { type PublicSourceReport, publicSourceReports } from './ice-source-report-publication';
import type { IceSourceReportFilters } from './ice-source-report-search';

export type PublicSourceReportReader = {
  /** Public, contact-safe rows with a ready-to-render description. */
  rows: (
    limit: number,
    offset?: number,
    filters?: IceSourceReportFilters
  ) => Promise<PublicSourceReport[]>;
  count: (filters?: IceSourceReportFilters) => Promise<number>;
};

/**
 * The only public read boundary for source-report rows. Every consumer that
 * can reach a client or an export goes through this reader; the projection is
 * applied inside `rows()` so an unprojected row cannot be returned by the
 * public paths. The store argument exists for tests and for callers that
 * already resolved the store; production callers use the default.
 */
export function getPublicSourceReportReader(
  store: IceCrawlStore | null = getIceCrawlStore()
): PublicSourceReportReader | null {
  if (!store) return null;

  return {
    async rows(limit, offset = 0, filters) {
      return publicSourceReports(await getPublishedSourceReports(store, limit, offset, filters));
    },
    count(filters) {
      return getPublishedSourceReportCount(store, filters);
    },
  };
}
