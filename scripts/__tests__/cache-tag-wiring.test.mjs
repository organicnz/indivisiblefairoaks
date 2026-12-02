// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  analyzeSources,
  stripComments,
  tagTokens,
  TIME_ONLY_TAGS,
} from '../check-cache-tag-wiring.mjs';

function analyze(files, options = { allowlist: {} }) {
  return analyzeSources(
    files.map(([path, source]) => ({ path, source })),
    options
  ).findings;
}

/** A `${...}` marker without a literal placeholder, so fixtures read like source. */
const SLUG = '$' + '{slug}';

const READ = `
export async function getFaqs() {
  'use cache';
  cacheLife('hours');
  cacheTag('faqs');
  return [];
}
`;

describe('stripComments', () => {
  it('removes line and block comments without touching strings', () => {
    const source = [
      "const url = 'https://example.com/a//b';",
      '// cacheTag("commented-out")',
      '/* revalidateTag("also-commented") */',
      "cacheTag('real');",
    ].join('\n');

    const stripped = stripComments(source);

    expect(stripped).toContain("'https://example.com/a//b'");
    expect(stripped).not.toContain('commented-out');
    expect(stripped).not.toContain('also-commented');
    expect(stripped).toContain("cacheTag('real')");
  });

  it('handles a template expression containing a nested string', () => {
    const source = `cacheTag(\`content-${'$' + '{slug + \'-x\'}'}\`); // trailing`;

    expect(stripComments(source)).toContain('cacheTag(`content-${slug');
    expect(stripComments(source)).not.toContain('trailing');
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

  it('fails when the write invalidates only the path', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      ['src/app/api/faqs/route.ts', "revalidatePath('/faqs');"],
    ]);

    expect(findings).toEqual([
      { kind: 'uninvalidated', tag: 'faqs', files: ['src/lib/queries/civic.ts'] },
    ]);
  });

  it('does not count a commented-out invalidation', () => {
    const findings = analyze([
      ['src/lib/queries/civic.ts', READ],
      ['src/app/api/faqs/route.ts', "// revalidateTag('faqs', { expire: 0 })"],
    ]);

    expect(findings.map((finding) => finding.kind)).toEqual(['uninvalidated']);
  });

  it('accepts a reasoned time-only allowlist entry', () => {
    const findings = analyze(
      [['src/lib/queries/gallery.ts', "cacheTag('gallery');"]],
      { allowlist: { gallery: 'Rows are written outside the app.' } }
    );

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
    const findings = analyze([['src/lib/queries/content.ts', `cacheTag(\`content-${SLUG}\`);`]]);

    expect(findings).toEqual([
      { kind: 'uninvalidated', tag: 'content-*', files: ['src/lib/queries/content.ts'] },
    ]);
  });

  it('fails a producer whose tag is not statically readable', () => {
    const findings = analyze([['src/lib/queries/x.ts', 'cacheTag(tag);']]);

    expect(findings).toEqual([{ kind: 'unverifiable', file: 'src/lib/queries/x.ts' }]);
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
