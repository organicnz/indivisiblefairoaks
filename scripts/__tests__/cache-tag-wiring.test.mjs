// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeSources,
  scanTagCalls,
  tagTokens,
  TIME_ONLY_TAGS,
} from '../check-cache-tag-wiring.mjs';

const SCRIPT = 'scripts/check-cache-tag-wiring.mjs';

/** A `${...}` marker built without a literal placeholder, so fixtures read like source. */
const SLUG = '$' + '{slug}';

function analyze(files, options = { allowlist: {} }) {
  return analyzeSources(
    files.map(([path, source]) => ({ path, source })),
    options
  ).findings;
}

const READ = `
export async function getFaqs() {
  'use cache';
  cacheLife('hours');
  cacheTag('faqs');
  return [];
}
`;

let directory;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'cache-tag-wiring-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('scanTagCalls', () => {
  it('ignores a call written inside a string or a comment', () => {
    const source = [
      'const doc = "revalidateTag(\'faqs\')";',
      "const other = 'cacheTag(\"ghost\")';",
      "// revalidateTag('commented')",
      "cacheTag('real');",
    ].join('\n');

    const calls = scanTagCalls(source);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ callee: 'cacheTag', literals: ['real'] });
  });

  it('reads code calls after a URL string on the same line', () => {
    const source = "const u = 'https://example.com//x'; revalidateTag('events', { expire: 0 });";

    expect(scanTagCalls(source)).toEqual([
      { callee: 'revalidateTag', literals: ['events'], prefixes: [] },
    ]);
  });
});

describe('tagTokens', () => {
  it('reads literals, multiple arguments and template prefixes', () => {
    expect(tagTokens("'content', 'posts'")).toEqual({
      literals: ['content', 'posts'],
      prefixes: [],
    });
    expect(tagTokens(`'content', \`content-${SLUG}\``)).toEqual({
      literals: ['content'],
      prefixes: ['content-'],
    });
    expect(tagTokens('tag, profile')).toEqual({ literals: [], prefixes: [] });
  });

  it('ignores a literal that belongs to a nested call', () => {
    expect(tagTokens("tagFor('a')")).toEqual({ literals: [], prefixes: [] });
    expect(tagTokens("pick('a', 'b')")).toEqual({ literals: [], prefixes: [] });
  });
});

describe('cache-tag wiring', () => {
  it('passes when a producer has an invalidator', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      [
        'src/app/api/faqs/route.ts',
        "revalidateTag('faqs', { expire: 0 }); revalidatePath('/faqs');",
      ],
    ]);

    expect(findings).toEqual([]);
  });

  it('passes with updateTag as the invalidator', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      ['src/lib/actions/faqs.ts', "updateTag('faqs');"],
    ]);

    expect(findings).toEqual([]);
  });

  it('fails when the write invalidates only the path', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      ['src/app/api/faqs/route.ts', "revalidatePath('/faqs');"],
    ]);

    expect(findings).toEqual([
      { kind: 'uninvalidated', tag: 'faqs', files: ['src/lib/queries/civic.ts'] },
    ]);
  });

  it('is not fooled by an invalidation that only exists in a string', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      ['src/app/api/faqs/route.ts', 'const doc = "revalidateTag(\'faqs\', { expire: 0 })";'],
    ]);

    expect(findings.map((finding) => finding.kind)).toEqual(['uninvalidated']);
  });

  it('does not invent a producer from a string', () => {
    expect(analyze([['src/lib/docs.ts', 'const doc = "cacheTag(\'ghost\')";']])).toEqual([]);
  });

  it('does not count a commented-out invalidation', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      ['src/app/api/faqs/route.ts', "// revalidateTag('faqs', { expire: 0 })"],
    ]);

    expect(findings.map((finding) => finding.kind)).toEqual(['uninvalidated']);
  });

  it('accepts a reasoned time-only allowlist entry', () => {
    const findings = analyze([['src/lib/queries/gallery.ts', "cacheTag('gallery');"]], {
      allowlist: { gallery: 'Rows are written outside the app.' },
    });

    expect(findings).toEqual([]);
  });

  it('rejects a time-only entry with no reason', () => {
    const findings = analyze([['src/lib/queries/gallery.ts', "cacheTag('gallery');"]], {
      allowlist: { gallery: '   ' },
    });

    expect(findings.map((finding) => finding.kind).sort()).toEqual([
      'missing-reason',
      'uninvalidated',
    ]);
  });

  it('fails a stale allowlist entry so the exemption cannot outlive its reason', () => {
    const findings = analyze([['src/a.ts', "cacheTag('events');"]], {
      allowlist: { gallery: 'written outside the app' },
    });

    expect(findings).toContainEqual({ kind: 'stale-allowlist', tag: 'gallery' });
  });

  it('matches a dynamic producer to a dynamic invalidator by prefix', () => {
    const findings = analyze([
      ['src/lib/queries/content.ts', `cacheTag(\`content-${SLUG}\`);`],
      ['src/lib/actions/content.ts', `revalidateTag(\`content-${SLUG}\`, { expire: 0 });`],
    ]);

    expect(findings).toEqual([]);
  });

  it('fails a dynamic producer with no matching invalidator', () => {
    const findings = analyze([
      ['src/lib/queries/content.ts', `cacheTag(\`content-${SLUG}\`);`],
    ]);

    expect(findings).toEqual([
      { kind: 'uninvalidated', tag: 'content-*', files: ['src/lib/queries/content.ts'] },
    ]);
  });

  it('fails a producer whose tag is not statically readable', () => {
    expect(analyze([['src/lib/queries/x.ts', 'cacheTag(getTag());']])).toEqual([
      { kind: 'unverifiable', file: 'src/lib/queries/x.ts' },
    ]);
    expect(analyze([['src/lib/queries/x.ts', "cacheTag(tagFor('a'));"]])).toEqual([
      { kind: 'unverifiable', file: 'src/lib/queries/x.ts' },
    ]);
  });

  it('fails an invalidator that names no producer', () => {
    const findings = analyze([['src/lib/actions/x.ts', "revalidateTag('event', { expire: 0 });"]]);

    expect(findings).toEqual([{ kind: 'orphan', tag: 'event' }]);
  });

  it('keeps the repository allowlist intentional', () => {
    for (const [tag, reason] of Object.entries(TIME_ONLY_TAGS)) {
      expect(reason, `${tag} needs a reason`).toMatch(/\w/);
    }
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
    writeFileSync(join(directory, 'reads.ts'), "cacheTag('events');");
    writeFileSync(join(directory, 'writes.ts'), "revalidateTag('events', { expire: 0 });");

    const result = run(directory);

    expect(result.exitCode).toBe(0);
    expect(result.output).toContain('every cacheTag has an invalidator');
  });

  it('exits 1 and names the tag when an invalidator is missing', () => {
    writeFileSync(join(directory, 'reads.ts'), "cacheTag('faqs');");
    writeFileSync(join(directory, 'writes.ts'), "revalidatePath('/faqs');");

    const result = run(directory);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain("cacheTag('faqs') has no revalidateTag/updateTag invalidator");
  });
});
