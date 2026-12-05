// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

const SHARED_POLICY = 'supabase/functions/_shared/ice-source-policy.ts';
const API_ROUTE = 'src/app/api/data-points/route.ts';
const SURFACES = [
  { name: 'Next query layer', path: 'src/lib/queries/civic.ts' },
  { name: 'browser query layer', path: 'src/lib/queries/civic-client.ts' },
  { name: 'data-points API', path: API_ROUTE },
  { name: 'data-points edge function', path: 'supabase/functions/data-points/index.ts' },
  { name: 'WALL-E chat hydration', path: 'supabase/functions/wall-e-chat/index.ts' },
  { name: 'WALL-E snapshot refresh', path: 'supabase/functions/walle-refresh/index.ts' },
] as const;

describe('retired official-copy policy wiring', () => {
  it('defines the predicate and public projection once, in the shared policy', () => {
    const shared = read(SHARED_POLICY);

    expect(shared.match(/export function isRetiredFederalCopyKey/g)).toHaveLength(1);
    expect(shared.match(/export function projectPublicDataPoints/g)).toHaveLength(1);
    expect(shared).toMatch(/RETIRED_OFFICIAL_COPY_PREFIXES\.some/);
    expect(shared).not.toContain('RETIRED_FEDERAL_COPY_KEYS');
  });

  it.each(SURFACES)('$name consumes the shared projection', ({ path }) => {
    const source = read(path);

    expect(source).toContain('projectPublicDataPoints');
    expect(source).toContain('_shared/ice-source-policy');
    expect(source).not.toMatch(/(?:export\s+)?function\s+projectPublic(?:DataPoints|Rows)\b/);
    expect(source).not.toContain('Object.fromEntries');
    expect(source).not.toMatch(/!\s*isRetiredFederalCopyKey/);

    // The API route needs the predicate for its write guard. Read surfaces
    // must not import it and filter rows themselves; they project.
    if (path !== API_ROUTE) {
      expect(source).not.toContain('isRetiredFederalCopyKey');
    }
  });

  it('makes cleanup select its rows by prefix instead of fetching the table', () => {
    const cleanup = read('scripts/cleanup-federal-ice-records.mjs');

    expect(cleanup).toContain('RETIRED_OFFICIAL_COPY_PREFIXES');
    expect(cleanup).not.toContain('RETIRED_FEDERAL_COPY_KEYS');
    expect(cleanup).toContain("fetchByPrefix('data_points'");
    expect(cleanup).not.toMatch(/fetchAll\(\s*'data_points'/);
    expect(cleanup).toMatch(/\.like\(\s*column\s*,\s*`\$\{prefix\}%`\s*\)/);
  });
});
