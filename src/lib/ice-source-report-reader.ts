import {
  getIceCrawlStore,
  getPublishedSourceReportCount,
  getPublishedSourceReports,
} from './ice-crawl-store';
import { rankWebReports } from './ice-source-report-ranking';
import type { WebReportsReader } from './ice-source-report-reader-contract';

/**
 * Read the public source-report preview from the crawl store.
 *
 * The E2E build does not compile this module: `next.config.ts` aliases
 * `@/lib/ice-source-report-reader` to the fixture reader for that build only.
 * Keeping the production reader behind its own module means the browser
 * suite's fixture has no branch, dynamic import, or marker in the shipping
 * module graph.
 */
export const readWebReports: WebReportsReader = async (place) => {
  const store = getIceCrawlStore();
  if (!store) return { reports: [], total: 0, unavailable: true, localCount: 0 };
  try {
    const [nationwide, total, stateReports, cityReports] = await Promise.all([
      getPublishedSourceReports(store),
      getPublishedSourceReportCount(store),
      place ? getPublishedSourceReports(store, 12, 0, { ...place, city: '' }) : [],
      place?.city ? getPublishedSourceReports(store, 12, 0, place) : [],
    ]);
    return {
      ...rankWebReports({ cityReports, stateReports, nationwide }),
      total,
      unavailable: false,
    };
  } catch {
    return { reports: [], total: 0, unavailable: true, localCount: 0 };
  }
};
