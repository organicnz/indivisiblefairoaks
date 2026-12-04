import type { HeatmapSnapshot } from '@/components/ice-alerts/types';

/**
 * Production stand-in for the e2e release fixture.
 *
 * `next.config.ts` aliases `@/lib/queries/ice-heatmap-fixture` here in every
 * build that is not the e2e bundle, so the 853 KB release JSON never enters a
 * deployed server chunk. The only reader is `getIceHeatmapSnapshot`'s
 * `NEXT_E2E_BUILD` branch, which is false in production and never touches this
 * value; the proxy makes a mistaken use fail loudly instead of serving `null`.
 */
export const iceHeatmapFixtureSnapshot = new Proxy({} as HeatmapSnapshot, {
  get() {
    throw new Error('The ICE heat-map fixture is not available in production builds.');
  },
});
