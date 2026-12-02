#!/usr/bin/env bun
/**
 * Cache-tag wiring guard.
 *
 * `cacheTag()` inside a `'use cache'` scope is one half of a contract: the
 * other half is a `revalidateTag`/`updateTag` call in every mutation that must
 * expire that entry. Nothing in the type system connects the two, and the
 * failure is silent in the worst way — the write returns 200, the admin sees
 * their change saved, and the public page keeps serving the old row until the
 * `cacheLife` profile expires.
 *
 * This is not hypothetical. `/api/faqs` and `/api/partners` wrote the row and
 * invalidated nothing while `getFaqs()` and `getPartners()` cached the read.
 * Each was invisible in review because the two halves live in different files.
 *
 * The rule: every tag passed to `cacheTag()` must be named by at least one
 * `revalidateTag()`/`updateTag()` call somewhere in `src/`, or be listed in
 * `TIME_ONLY_TAGS` with the reason time — not a mutation — is what refreshes
 * it. Two more checks keep the rule honest:
 *
 *   - an invalidator whose tag no `cacheTag()` produces is a typo or dead
 *     code, and it fails rather than sitting there looking like coverage;
 *   - an allowlist entry that no longer matches a producer fails until it is
 *     deleted, so an exemption cannot outlive its reason (the same ratchet as
 *     `vulnerabilities-baseline.json` and `migration-types-baseline.json`).
 *
 * Comments are stripped before scanning. A comment that mentions
 * `revalidateTag('faqs')` is prose, not a call, and counting it would let a
 * future edit satisfy the gate by describing the invalidation it removed.
 *
 * Static, token-free, and repository-wide, so it runs in the `Lint & Types`
 * job on fork pull requests too.
 */
import path from 'node:path';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(PROJECT_ROOT, 'src');

/**
 * Tags whose freshness is deliberately time-based.
 *
 * Every entry needs a reason. "It was noisy" is not a reason; the point of the
 * allowlist is that the absence of an invalidator is a decision that was made,
 * not a call that was forgotten.
 */
export const TIME_ONLY_TAGS = {
  gallery:
    'Gallery rows are written outside the app (Supabase Studio and migrations), so there is no request to hook; the `hours` profile is the freshness contract.',
  'legacy-archive':
    'Seeded by the one-way legacy import; a correction is a migration, not a runtime mutation.',
  'ice-source-reports':
    'Places are populated by the crawl pipeline on a schedule, and the `minutes` profile is its freshness contract; an in-app invalidator would cover one of several writers.',
  'ice-heatmap':
    'Reads an immutable release row; a new release is published out-of-band, and the `hours` profile is how the map picks it up.',
};

/** Tags are case-sensitive and short; a longer "tag" is a parsing mistake. */
const MAX_TAG_LENGTH = 96;

/**
 * Remove `//` and block comments while preserving strings and templates.
 *
 * A regex would corrupt the source: these files contain URLs in string
 * literals, and a naive `//` strip would delete the rest of such a line,
 * including a real call.
 */
export function stripComments(source) {
  let out = '';
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const end = skipString(source, i);
      out += source.slice(i, end);
      i = end;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/** Index just past the string or template literal that starts at `start`. */
function skipString(source, start) {
  const quote = source[start];
  let i = start + 1;

  if (quote !== '`') {
    while (i < source.length) {
      if (source[i] === '\\') {
        i += 2;
        continue;
      }
      if (source[i] === quote) return i + 1;
      i++;
    }
    return source.length;
  }

  while (i < source.length) {
    if (source[i] === '\\') {
      i += 2;
      continue;
    }
    if (source[i] === '`') return i + 1;
    if (source[i] === '$' && source[i + 1] === '{') {
      i = skipTemplateExpression(source, i + 2);
      continue;
    }
    i++;
  }

  return source.length;
}

/** Index just past the `}` that closes a `${` expression opened at `i`. */
function skipTemplateExpression(source, i) {
  let depth = 1;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipString(source, i);
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }

  return source.length;
}

/** The argument source of a call whose opening `(` is at `openIndex`. */
function readCallArguments(source, openIndex) {
  let depth = 1;
  let i = openIndex + 1;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipString(source, i);
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return source.slice(openIndex + 1, i);
    }
    i++;
  }

  return null;
}

/**
 * The tag values in a call's argument source.
 *
 * A literal is an exact tag. A template contributes its static prefix —
 * `` `content-${slug}` `` is the family `content-` — and a variable argument
 * contributes nothing, because a tag that cannot be read statically cannot be
 * verified statically.
 */
export function tagTokens(argumentSource) {
  const literals = [];
  const prefixes = [];
  let i = 0;

  while (i < argumentSource.length) {
    const ch = argumentSource[i];

    if (ch === "'" || ch === '"') {
      let value = '';
      let j = i + 1;
      while (j < argumentSource.length) {
        if (argumentSource[j] === '\\') {
          value += argumentSource[j + 1] ?? '';
          j += 2;
          continue;
        }
        if (argumentSource[j] === ch) break;
        value += argumentSource[j];
        j++;
      }
      literals.push(value);
      i = j + 1;
      continue;
    }

    if (ch === '`') {
      let prefix = '';
      let interpolated = false;
      let j = i + 1;
      while (j < argumentSource.length) {
        if (argumentSource[j] === '\\') {
          prefix += argumentSource[j + 1] ?? '';
          j += 2;
          continue;
        }
        if (argumentSource[j] === '`') {
          j++;
          break;
        }
        if (argumentSource[j] === '$' && argumentSource[j + 1] === '{') {
          interpolated = true;
          j = skipTemplateExpression(argumentSource, j + 2);
          continue;
        }
        prefix += argumentSource[j];
        j++;
      }
      if (interpolated) prefixes.push(prefix);
      else literals.push(prefix);
      i = j;
      continue;
    }

    i++;
  }

  return { literals, prefixes };
}

function add(map, key, file) {
  const files = map.get(key) ?? new Set();
  files.add(file);
  map.set(key, files);
}

const CALL_PATTERN = /\b(cacheTag|revalidateTag|updateTag)\s*\(/g;

/**
 * Analyze already-read sources.
 *
 * `files` is `[{ path, source }]`, where `path` is display-relative. The
 * function is pure so the guard's rules can be tested on fixtures instead of
 * on the repository's current state.
 */
export function analyzeSources(files, { allowlist = TIME_ONLY_TAGS } = {}) {
  const producers = new Map();
  const dynamicProducers = new Map();
  const invalidators = new Set();
  const dynamicInvalidators = new Set();
  const findings = [];

  for (const { path: file, source } of files) {
    const code = stripComments(source);

    for (const match of code.matchAll(CALL_PATTERN)) {
      const callee = match[1];
      const args = readCallArguments(code, match.index + match[0].length - 1);
      if (args === null) continue;

      const { literals, prefixes } = tagTokens(args);

      if (callee === 'cacheTag') {
        // A tag that cannot be read statically cannot be checked, so it is a
        // finding rather than a silent pass. Every current producer is a
        // literal or a template literal; keep it that way.
        if (literals.length === 0 && prefixes.length === 0) {
          findings.push({ kind: 'unverifiable', file });
          continue;
        }
        for (const tag of literals) add(producers, tag, file);
        for (const prefix of prefixes) add(dynamicProducers, prefix, file);
      } else {
        for (const tag of literals) invalidators.add(tag);
        for (const prefix of prefixes) dynamicInvalidators.add(prefix);
      }
    }
  }

  for (const [tag, files] of [...producers].sort(([a], [b]) => a.localeCompare(b))) {
    if (invalidators.has(tag)) continue;
    if (allowlist[tag]?.trim()) continue;
    findings.push({ kind: 'uninvalidated', tag, files: [...files].sort() });
  }

  for (const [prefix, files] of [...dynamicProducers].sort(([a], [b]) => a.localeCompare(b))) {
    if (dynamicInvalidators.has(prefix)) continue;
    if (allowlist[`${prefix}*`]?.trim()) continue;
    findings.push({ kind: 'uninvalidated', tag: `${prefix}*`, files: [...files].sort() });
  }

  for (const tag of [...invalidators].sort()) {
    if (producers.has(tag)) continue;
    if ([...dynamicProducers.keys()].some((prefix) => tag.startsWith(prefix))) continue;
    findings.push({ kind: 'orphan', tag });
  }

  for (const prefix of [...dynamicInvalidators].sort()) {
    if (dynamicProducers.has(prefix)) continue;
    findings.push({ kind: 'orphan', tag: `${prefix}*` });
  }

  for (const [tag, reason] of Object.entries(allowlist)) {
    const base = tag.endsWith('*') ? tag.slice(0, -1) : tag;
    const used = producers.has(base) || dynamicProducers.has(base);
    if (!used) {
      findings.push({ kind: 'stale-allowlist', tag });
      continue;
    }
    if (!reason?.trim()) findings.push({ kind: 'missing-reason', tag });
  }

  for (const [tag] of [...producers, ...dynamicProducers]) {
    if (tag.length > MAX_TAG_LENGTH) findings.push({ kind: 'implausible-tag', tag });
  }

  return { findings, producers, dynamicProducers, invalidators, dynamicInvalidators };
}

/** Every non-test TypeScript source under `src/`. */
export async function readSources(root = SRC_DIR) {
  const files = [];

  for await (const relative of new Bun.Glob('**/*.{ts,tsx}').scan({ cwd: root })) {
    const normalized = relative.split(path.sep).join('/');
    if (normalized.includes('/__tests__/')) continue;
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(normalized)) continue;

    files.push({
      path: `src/${normalized}`,
      source: await Bun.file(path.join(root, relative)).text(),
    });
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}

function describeFinding(finding) {
  switch (finding.kind) {
    case 'uninvalidated':
      return [
        `cacheTag('${finding.tag}') has no revalidateTag/updateTag invalidator`,
        `      produced by ${finding.files.join(', ')}`,
        '      add the invalidation beside the write, or a TIME_ONLY_TAGS entry with the reason',
      ].join('\n');
    case 'orphan':
      return [
        `revalidateTag/updateTag('${finding.tag}') names a tag no cacheTag produces`,
        '      this is a typo or dead code; fix the name or delete the call',
      ].join('\n');
    case 'stale-allowlist':
      return [
        `TIME_ONLY_TAGS lists '${finding.tag}' but no cacheTag produces it`,
        '      delete the allowlist entry so the exemption cannot outlive its reason',
      ].join('\n');
    case 'missing-reason':
      return `TIME_ONLY_TAGS entry '${finding.tag}' has no reason`;
    case 'unverifiable':
      return [
        `cacheTag() takes a value this guard cannot read at ${finding.file}`,
        '      pass string literals or a template literal so the tag can be checked',
      ].join('\n');
    case 'implausible-tag':
      return `tag '${finding.tag.slice(0, MAX_TAG_LENGTH)}…' is implausibly long; check the parsing`;
    default:
      return `unknown finding: ${finding.kind}`;
  }
}

if (import.meta.main) {
  const { findings } = analyzeSources(await readSources());

  if (findings.length === 0) {
    console.log('Cache tag wiring: every cacheTag has an invalidator or a reasoned time-only entry.');
    process.exit(0);
  }

  console.error(`Cache tag wiring: ${findings.length} problem${findings.length === 1 ? '' : 's'}`);
  for (const finding of findings) console.error(`\n  ${describeFinding(finding)}`);
  process.exit(1);
}
