// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findViolations } from '../check-public-report-boundary.mjs';

const SCRIPT = 'scripts/check-public-report-boundary.mjs';

function analyze(files) {
  return findViolations(files.map(([path, source]) => ({ path, source })));
}

let directory;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'public-report-boundary-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('findViolations', () => {
  it('allows the store and the public boundary to name the raw readers', () => {
    const findings = analyze([
      ['src/lib/ice-crawl-store.ts', 'export async function getPublishedSourceReports() {}'],
      [
        'src/lib/ice-source-report-public-read.ts',
        'import { getPublishedSourceReports } from "./ice-crawl-store";',
      ],
    ]);

    expect(findings).toEqual([]);
  });

  it('flags a new consumer that imports a raw reader', () => {
    const source = [
      "import {",
      '  getIceCrawlStore,',
      '  getPublishedSourceReports,',
      "} from '@/lib/ice-crawl-store';",
    ].join('\n');

    expect(analyze([['src/app/api/ice-source-reports/new/route.ts', source]])).toEqual([
      {
        file: 'src/app/api/ice-source-reports/new/route.ts',
        name: 'getPublishedSourceReports',
        line: 3,
      },
    ]);
  });

  it('flags a property call on a namespace import', () => {
    const source =
      "export async function GET() { return store.getPublishedSourceReportCount(); }";

    expect(analyze([['src/app/api/x/route.ts', source]])).toEqual([
      { file: 'src/app/api/x/route.ts', name: 'getPublishedSourceReportCount', line: 1 },
    ]);
  });

  it('ignores a name that only appears in prose or a string', () => {
    const source = [
      '// getPublishedSourceReports is internal.',
      "const doc = 'getPublishedSourceReportCount';",
      'const html = `getPublishedSourceReports`;',
    ].join('\n');

    expect(analyze([['src/lib/doc.ts', source]])).toEqual([]);
  });

  it('flags a star re-export of the store', () => {
    expect(analyze([['src/lib/ice.ts', "export * from '@/lib/ice-crawl-store';"]])).toEqual([
      { file: 'src/lib/ice.ts', name: 'export * from ice-crawl-store', line: 1 },
    ]);
  });

  it('does not police tests', () => {
    const source = "import { getPublishedSourceReports } from '@/lib/ice-crawl-store';";

    expect(analyze([['src/lib/__tests__/store.test.ts', source]])).toEqual([]);
  });
});

describe('CLI', () => {
  function run(src) {
    const result = Bun.spawnSync({
      cmd: [process.execPath, SCRIPT, '--src', src],
      cwd: process.cwd(),
      stdout: 'pipe',
      stderr: 'pipe',
    });
    return {
      exitCode: result.exitCode,
      output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    };
  }

  it('exits 0 on a clean tree', () => {
    writeFileSync(
      join(directory, 'page.ts'),
      "import { getIceCrawlStore } from '@/lib/ice-crawl-store';"
    );

    const result = run(directory);

    expect(result.exitCode).toBe(0);
    expect(result.output).toContain('public source-report boundary holds');
  });

  it('exits 1 and names the file and line', () => {
    writeFileSync(
      join(directory, 'leak.ts'),
      "import { getPublishedSourceReports } from '@/lib/ice-crawl-store';"
    );

    const result = run(directory);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('getPublishedSourceReports');
    expect(result.output).toContain('leak.ts:1');
  });
});
