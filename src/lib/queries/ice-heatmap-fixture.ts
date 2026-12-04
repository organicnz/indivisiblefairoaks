import type { HeatmapSnapshot } from '@/components/ice-alerts/types';
import snapshot from '@/data/ice-arrest-heatmap.json';

/**
 * The verified release snapshot, served by the deterministic e2e build.
 *
 * `/ice-alerts` reads its snapshot from Supabase on the server, and that query
 * is deliberately fatal: a partial or internally inconsistent release would
 * change every count, rank and share the map prints. The browser suite pins
 * exact release totals, so it cannot depend on whatever a configured database
 * happens to hold. A fresh checkout has no `.env.local` and builds against a
 * placeholder Supabase URL; CI is configured, but it serves the same fixture so
 * both runs test identical data. Without it, the fatal read threw and the
 * route's error boundary replaced the whole page with "Something Snapped" — 21
 * map tests failed before they reached the map.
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
