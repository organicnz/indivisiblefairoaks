import type { IceSourceReport } from './ice-crawl-types';
import { E2E_SOURCE_REPORTS } from './ice-source-report-e2e-fixture';
import { publicSourceReports } from './ice-source-report-publication';
import type { IceSourceReportFilters } from './ice-source-report-search';

export const PER_PAGE = 20;

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function readPage(params: Record<string, string | string[] | undefined>) {
  const raw = params.page;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function matches(report: IceSourceReport, filters: IceSourceReportFilters) {
  const query = filters.query.toLowerCase();
  const text = `${report.title} ${report.text_content ?? ''}`.toLowerCase();
  return (
    (!query || text.includes(query)) &&
    (filters.kind === 'all' || report.kind === filters.kind) &&
    (!filters.stateCode || report.state_code === filters.stateCode) &&
    (!filters.city || report.city?.toLowerCase() === filters.city.toLowerCase())
  );
}

/**
 * E2E-only replacement for the archive query. The live archive is a
 * service-role read, so a fork without that secret renders an empty page; the
 * fixture keeps the same card component and location/contact projections
 * browser-testable. `next.config.ts` aliases the query module only when
 * `NEXT_E2E_BUILD=true`.
 */
export async function readArchive(page: number, filters: IceSourceReportFilters) {
  // Filter raw rows so search still matches the stored text, then project once
  // before anything can reach the same card component the live archive uses.
  const reports = publicSourceReports(
    E2E_SOURCE_REPORTS.filter((report) => matches(report, filters))
  );
  const total = reports.length;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  const current = Math.min(page, totalPages);

  return {
    reports: reports.slice((current - 1) * PER_PAGE, current * PER_PAGE),
    total,
    totalPages,
    current,
  };
}
