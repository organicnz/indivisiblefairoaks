import type { HeatmapSnapshot } from '@/components/ice-alerts/types';
import snapshot from '@/data/ice-arrest-heatmap.json';

/**
 * The verified release snapshot, served by the self-contained e2e build.
 *
 * `/ice-alerts` reads its snapshot from Supabase on the server, and that query
 * is deliberately fatal: a partial or internally inconsistent release would
 * change every count, rank and share the map prints. The browser suite is built
 * for a fresh checkout with no `.env.local` and runs on a placeholder Supabase
 * URL, so the read cannot succeed there — the route's error boundary replaced
 * the whole page with "Something Snapped" and 21 map tests failed before they
 * reached the map.
 *
 * `src/data/ice-arrest-heatmap.json` is the release fixture the Supabase
 * migration is generated from and `ice-heatmap-data.test.ts` verifies. Using it
 * here makes the e2e page assert the real 8,599-city release instead of a
 * hand-written subset, and keeps the totals the specs pin (760,248 mapped
 * records, Conroe 29,537).
 *
 * The query takes this branch only when `NEXT_E2E_BUILD=true`; production still
 * reads the database. That mirrors the other e2e-only fixtures
 * (`getAllPublishedSlugs` and the image loader) rather than teaching the route
 * to tolerate a broken release in production.
 */
export const iceHeatmapFixtureSnapshot = snapshot satisfies HeatmapSnapshot;
