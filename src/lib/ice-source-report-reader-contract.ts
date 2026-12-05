import type { IceSourceReport } from './ice-crawl-types';
import type { IceSourceReportFilters } from './ice-source-report-search';

export type WebReportsResult = {
  reports: IceSourceReport[];
  total: number;
  unavailable: boolean;
  localCount: number;
};

/**
 * The interface both reader implementations satisfy. `next.config.ts`
 * substitutes the E2E implementation at build time, so the compiler cannot
 * compare the two directly; this type is the contract that keeps them in step.
 */
export type WebReportsReader = (place: IceSourceReportFilters | null) => Promise<WebReportsResult>;
