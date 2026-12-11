// @vitest-environment node

/**
 * Fixture-driven regression suite for `scripts/check-data-points.mjs`.
 *
 * The shared-copy check exists because a `<DataPoint>` fallback held in a
 * module is invisible to a literal scan. These tests build a temporary repo
 * with its own migrations, copy module and consumers, then run the real guard
 * against it. A guard change that stops resolving a shape, or stops comparing
 * the module value with the seed, fails here rather than in production copy.
 *
 * Vitest discovers this file under `scripts/__tests__/`, so the standard
 * `bun run test` command and the pre-push `tests` hook both run it.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../bun-exec.mjs';

const GUARD = join(import.meta.dirname, '..', 'check-data-points.mjs');
const BODY = 'src/components/newsletters/NewsletterCardBody.tsx';
const COPY = 'src/components/newsletters/newsletter-card-copy.ts';
const OTHER_COPY = 'src/components/newsletters/other-copy.ts';

const SEED = `INSERT INTO public.data_points (key, group_name, label, value)
VALUES
  ('news.bulletin_tag', 'news', 'News Bulletin Tag', 'Chapter Bulletin'),
  ('news.read_bulletin', 'news', 'News Read Button', 'Read Full Issue')
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  label = EXCLUDED.label,
  group_name = EXCLUDED.group_name,
  updated_at = now();
`;

const COPY_SOURCE = `export const NEWSLETTER_CARD_COPY = {
  tag: 'Chapter Bulletin',
  readFullIssue: 'Read Full Issue',
} as const;
`;

const OTHER_COPY_SOURCE = `export const NEWSLETTER_CARD_COPY = {
  tag: 'Chapter Bulletin',
  readFullIssue: 'Read Full Issue',
} as const;
`;

const FOOTER = `import { DataPoint } from '@/components/ui/DataPoint';
import { NEWSLETTER_CARD_COPY } from './newsletter-card-copy';

export function NewsletterCardFooter() {
  return (
    <DataPoint name="news.read_bulletin" as="span">
      {NEWSLETTER_CARD_COPY.readFullIssue}
    </DataPoint>
  );
}
`;

const DETAIL = `import { NEWSLETTER_CARD_COPY } from '@/components/newsletters/newsletter-card-copy';

export function newsletterEyebrow(tag: string) {
  return tag && tag.trim() !== '' ? tag : NEWSLETTER_CARD_COPY.tag;
}
`;

const EMPTY_BASELINE = `{
  "acceptedUnread": {},
  "acceptedUnseededReads": {},
  "acceptedMismatches": {}
}
`;

/**
 * The card body under test. `importLine` chooses the module, `prelude` adds a
 * destructure or alias, and `child` is the DataPoint fallback.
 */
function bodySource({
  importLine = "import { NEWSLETTER_CARD_COPY } from './newsletter-card-copy';",
  prelude = '',
  child = '{NEWSLETTER_CARD_COPY.tag}',
} = {}) {
  return `import { DataPoint } from '@/components/ui/DataPoint';
${importLine}

export function NewsletterCardBody({ label }: { label?: string }) {
${prelude}  return (
    <DataPoint name="news.bulletin_tag" as="span">
      ${child}
    </DataPoint>
  );
}
`;
}

let root;

async function write(relative, contents) {
  await Bun.write(join(root, relative), contents);
}

function guard() {
  return run([process.execPath, GUARD, '--root', root]);
}

async function writeDetail() {
  await write('src/app/newsletters/[slug]/page.tsx', DETAIL);
}

function output(result) {
  return `${result.stdout}\n${result.stderr}`;
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'data-points-guard-'));
  await write('supabase/migrations/20261211000000_seed_bulletin.sql', SEED);
  await write('scripts/data-points-baseline.json', EMPTY_BASELINE);
  await write(COPY, COPY_SOURCE);
  await write(BODY, bodySource());
  await write('src/components/newsletters/NewsletterCardFooter.tsx', FOOTER);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('shared-copy fallbacks', () => {
  it('passes when both constants resolve through their import', () => {
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
    expect(result.stdout).toContain('2 shared copy constant(s) equal');
  });

  it('passes an aliased import', async () => {
    await write(
      BODY,
      bodySource({
        importLine:
          "import { NEWSLETTER_CARD_COPY as BULLETIN_COPY } from './newsletter-card-copy';",
        child: '{BULLETIN_COPY.tag}',
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
  });

  it('passes a destructured property', async () => {
    await write(
      BODY,
      bodySource({
        prelude: '  const { tag: cardTag } = NEWSLETTER_CARD_COPY;\n',
        child: '{cardTag}',
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
  });

  it('passes bracket access', async () => {
    await write(BODY, bodySource({ child: "{NEWSLETTER_CARD_COPY['tag']}" }));
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
  });

  it('passes an object alias of the module', async () => {
    await write(
      BODY,
      bodySource({
        prelude: '  const COPY = NEWSLETTER_CARD_COPY;\n',
        child: '{COPY.tag}',
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
  });

  it('keeps a binding alive when the card uses a literal and the detail page reads it', async () => {
    // The card no longer paints the constant, but the detail page still does.
    // Removing the binding now would stop checking the detail page fallback.
    await write(BODY, bodySource({ child: 'Chapter Bulletin' }));
    await writeDetail();
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
    expect(output(result)).not.toContain('binding is unused');
  });

  it('ignores a local dynamic child while the detail page keeps the binding alive', async () => {
    await write(BODY, bodySource({ child: '{label}' }));
    await writeDetail();
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
    expect(output(result)).not.toContain('binding is unused');
  });
});

describe('shared-copy bypasses', () => {
  it('fails when the module value drifts from its seed', async () => {
    await write(COPY, COPY_SOURCE.replace("tag: 'Chapter Bulletin'", "tag: 'Chapter bulletin'"));
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('fallback disagrees with its seed');
    expect(output(result)).toContain('news.bulletin_tag');
  });

  it('fails when a same-named constant comes from another module', async () => {
    await write(OTHER_COPY, OTHER_COPY_SOURCE);
    await write(
      BODY,
      bodySource({
        importLine: "import { NEWSLETTER_CARD_COPY } from './other-copy';",
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
    expect(output(result)).toContain('matches no SHARED_COPY_BINDINGS entry');
  });

  it('fails when an object alias comes from another module', async () => {
    await write(OTHER_COPY, OTHER_COPY_SOURCE);
    await write(
      BODY,
      bodySource({
        importLine: "import { NEWSLETTER_CARD_COPY } from './other-copy';",
        prelude: '  const COPY = NEWSLETTER_CARD_COPY;\n',
        child: '{COPY.tag}',
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
  });

  it('fails when a namespace import hides the constant', async () => {
    await write(OTHER_COPY, OTHER_COPY_SOURCE);
    await write(
      BODY,
      bodySource({
        importLine: "import * as OTHER from './other-copy';",
        child: '{OTHER.NEWSLETTER_CARD_COPY.tag}',
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
  });

  it('fails when a destructured property comes from another module', async () => {
    await write(OTHER_COPY, OTHER_COPY_SOURCE);
    await write(
      BODY,
      bodySource({
        importLine: "import { NEWSLETTER_CARD_COPY as OTHER_COPY } from './other-copy';",
        prelude: '  const { tag } = OTHER_COPY;\n',
        child: '{tag}',
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
  });

  it('fails when bracket access comes from another module', async () => {
    await write(OTHER_COPY, OTHER_COPY_SOURCE);
    await write(
      BODY,
      bodySource({
        importLine: "import { NEWSLETTER_CARD_COPY as OTHER_COPY } from './other-copy';",
        child: "{OTHER_COPY['tag']}",
      })
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
  });

  it('fails when the constant is wrapped in a call', async () => {
    await write(BODY, bodySource({ child: '{String(NEWSLETTER_CARD_COPY.tag)}' }));
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
  });

  it('fails when the constant is mixed with literal text', async () => {
    await write(BODY, bodySource({ child: '{NEWSLETTER_CARD_COPY.tag} bulletin' }));
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('shared copy fallback cannot be checked');
  });

  it('ignores a commented-out seed update', async () => {
    await write(
      'supabase/migrations/20261211000000_seed_bulletin.sql',
      `${SEED.replace("'Read Full Issue'", "'Request Full Issue'")}
-- UPDATE public.data_points
-- SET value = 'Read Full Issue'
-- WHERE key = 'news.read_bulletin';
`
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(1);
    expect(output(result)).toContain('news.read_bulletin');
    expect(output(result)).toContain('fallback disagrees with its seed');
  });

  it('reads a live single-key seed update', async () => {
    await write(
      'supabase/migrations/20261211000000_seed_bulletin.sql',
      `${SEED.replace("'Read Full Issue'", "'Request Full Issue'")}
UPDATE public.data_points
SET value = 'Read Full Issue'
WHERE key = 'news.read_bulletin';
`
    );
    const result = guard();
    expect(result.exitCode, output(result)).toBe(0);
  });
});

describe('shipped bulletin surfaces', () => {
  it('paint each fallback from one direct property reference', async () => {
    // The guard can resolve aliases, destructures and bracket access, but the
    // shipped card uses the direct form. A refactor to another shape must fail
    // here, so it is a deliberate change and the guard tests are reviewed too.
    const body = await Bun.file(
      join(import.meta.dirname, '../../src/components/newsletters/NewsletterCardBody.tsx')
    ).text();
    const footer = await Bun.file(
      join(import.meta.dirname, '../../src/components/newsletters/NewsletterCardFooter.tsx')
    ).text();
    expect(body).toMatch(
      /<DataPoint name="news\.bulletin_tag"[\s\S]*?\{NEWSLETTER_CARD_COPY\.tag\}/
    );
    expect(footer).toMatch(
      /<DataPoint name="news\.read_bulletin"[\s\S]*?\{NEWSLETTER_CARD_COPY\.readFullIssue\}/
    );
  });
});
