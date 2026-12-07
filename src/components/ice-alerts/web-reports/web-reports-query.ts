import { getPublicSourceReportReader } from '@/lib/ice-source-report-public-read';
import type { PublicSourceReport } from '@/lib/ice-source-report-publication';
import type { IceSourceReportFilters } from '@/lib/ice-source-report-search';

export const PER_PAGE = 20;

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function readPage(params: Record<string, string | string[] | undefined>) {
  const raw = params.page;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export async function readArchive(page: number, filters: IceSourceReportFilters) {
  const reader = getPublicSourceReportReader();
  if (!reader) {
    return { reports: [] as PublicSourceReport[], total: 0, totalPages: 1, current: 1 };
  }
  try {
    const total = await reader.count(filters);
    const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
    const current = Math.min(page, totalPages);
    const reports = await reader.rows(PER_PAGE, (current - 1) * PER_PAGE, filters);
    return { reports, total, totalPages, current };
  } catch {
    return { reports: [] as PublicSourceReport[], total: 0, totalPages: 1, current: 1 };
  }
}
