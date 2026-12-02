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
 * **The scan is position-aware, and that is load-bearing.** A regex over the
 * raw file counts `const doc = "revalidateTag('faqs')"` as an invalidation and
 * invents a producer for `"cacheTag('ghost')"`. Both were measured on an
 * earlier version of this script. It therefore walks the source once: strings
 * and comments are skipped wholesale, and only an identifier in code position
 * whose call arguments carry a top-level literal counts. A tag built by a
 * nested call (`cacheTag(tagFor('x'))`) is reported as unverifiable rather
 * than guessed at.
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

const CALLEES = new Set(['cacheTag', 'revalidateTag', 'updateTag']);

function isIdentifierStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentifierPart(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

/** Index just past the line comment that starts at `start`. */
function skipLineComment(source, start) {
  let i = start + 2;
  while (i < source.length && source[i] !== '\n') i++;
  return i;
}

/** Index just past the block comment that starts at `start`. */
function skipBlockComment(source, start) {
  let i = start + 2;
  while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
  return i + 2;
}

/** Index just past the `}` that closes a `${` expression opened at `i`. */
function skipTemplateExpression(source, i) {
  let depth = 1;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '"' || ch === "'" || ch === '`') {
      i = readLiteral(source, i).end;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      i = skipLineComment(source, i);
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i = skipBlockComment(source, i);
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

/**
 * The string or template literal starting at `start`.
 *
 * `value` is the literal text, with escapes resolved. A template keeps its
 * static text only; `interpolated` says whether a `${…}` was elided.
 */
function readLiteral(source, start) {
  const quote = source[start];
  let value = '';
  let interpolated = false;
  let i = start + 1;

  if (quote !== '`') {
    while (i < source.length) {
      if (source[i] === '\\') {
        value += source[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (source[i] === quote) return { end: i + 1, value, interpolated };
      value += source[i];
      i++;
    }
    return { end: source.length, value, interpolated };
  }

  while (i < source.length) {
    if (source[i] === '\\') {
      value += source[i + 1] ?? '';
      i += 2;
      continue;
    }
    if (source[i] === '`') return { end: i + 1, value, interpolated };
    if (source[i] === '$' && source[i + 1] === '{') {
      interpolated = true;
      i = skipTemplateExpression(source, i + 2);
      continue;
    }
    value += source[i];
    i++;
  }

  return { end: source.length, value, interpolated };
}

/** The argument source of a call whose opening `(` is at `openIndex`. */
function readCallArguments(source, openIndex) {
  let depth = 1;
  let i = openIndex + 1;
  const start = i;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '/' && source[i + 1] === '/') {
      i = skipLineComment(source, i);
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i = skipBlockComment(source, i);
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      i = readLiteral(source, i).end;
      continue;
    }

    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return { args: source.slice(start, i), end: i + 1 };
    }
    i++;
  }

  return null;
}

/**
 * The tag values in a call's argument source.
 *
 * Only depth-zero literals count: a string inside a nested call is that call's
 * argument, not this call's tag. A literal is an exact tag; a template
 * contributes its static prefix — `` `content-${slug}` `` is the family
 * `content-` — and a variable argument contributes nothing, because a tag that
 * cannot be read statically cannot be verified statically.
 */
export function tagTokens(argumentSource) {
  const literals = [];
  const prefixes = [];
  let depth = 0;
  let i = 0;

  while (i < argumentSource.length) {
    const ch = argumentSource[i];

    if (ch === '/' && argumentSource[i + 1] === '/') {
      i = skipLineComment(argumentSource, i);
      continue;
    }
    if (ch === '/' && argumentSource[i + 1] === '*') {
      i = skipBlockComment(argumentSource, i);
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const literal = readLiteral(argumentSource, i);
      if (depth === 0) {
        if (literal.interpolated) prefixes.push(literal.value);
        else literals.push(literal.value);
      }
      i = literal.end;
      continue;
    }

    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    i++;
  }

  return { literals, prefixes };
}

/**
 * Every `cacheTag`/`revalidateTag`/`updateTag` call that appears in code.
 *
 * Strings and comments are skipped as a whole, so a call written inside one is
 * invisible here — which is the point. A call inside a template's `${…}` is
 * also skipped: that is not a shape this repository uses, and guessing at it
 * would reintroduce the position-blindness this scanner exists to remove.
 */
export function scanTagCalls(source) {
  const calls = [];
  let i = 0;

  while (i < source.length) {
    const ch = source[i];

    if (ch === '/' && source[i + 1] === '/') {
      i = skipLineComment(source, i);
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i = skipBlockComment(source, i);
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      i = readLiteral(source, i).end;
      continue;
    }
    if (!isIdentifierStart(ch)) {
      i++;
      continue;
    }

    let j = i + 1;
    while (j < source.length && isIdentifierPart(source[j])) j++;
    const word = source.slice(i, j);

    if (!CALLEES.has(word)) {
      i = j;
      continue;
    }

    let k = j;
    while (k < source.length && /\s/.test(source[k])) k++;
    if (source[k] !== '(') {
      i = j;
      continue;
    }

    const call = readCallArguments(source, k);
    if (!call) {
      i = k + 1;
      continue;
    }

    calls.push({ callee: word, ...tagTokens(call.args) });
    i = call.end;
  }

  return calls;
}

function add(map, key, file) {
  const files = map.get(key) ?? new Set();
  files.add(file);
  map.set(key, files);
}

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
    for (const call of scanTagCalls(source)) {
      if (call.callee === 'cacheTag') {
        // A tag that cannot be read statically cannot be checked, so it is a
        // finding rather than a silent pass. Every current producer is a
        // literal or a template literal; keep it that way.
        if (call.literals.length === 0 && call.prefixes.length === 0) {
          findings.push({ kind: 'unverifiable', file });
          continue;
        }
        for (const tag of call.literals) add(producers, tag, file);
        for (const prefix of call.prefixes) add(dynamicProducers, prefix, file);
      } else {
        for (const tag of call.literals) invalidators.add(tag);
        for (const prefix of call.prefixes) dynamicInvalidators.add(prefix);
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

  return { findings, producers, dynamicProducers, invalidators, dynamicInvalidators };
}

/** Every non-test TypeScript source under `root`. */
export async function readSources(root = SRC_DIR, label = 'src') {
  const files = [];

  for await (const relative of new Bun.Glob('**/*.{ts,tsx}').scan({ cwd: root })) {
    const normalized = relative.split(path.sep).join('/');
    if (normalized.includes('__tests__/')) continue;
    if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(normalized)) continue;

    files.push({
      path: `${label}/${normalized}`,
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
    default:
      return `unknown finding: ${finding.kind}`;
  }
}

if (import.meta.main) {
  const flagIndex = process.argv.indexOf('--src');
  const customRoot = flagIndex >= 0 ? process.argv[flagIndex + 1] : undefined;
  const root = customRoot ? path.resolve(customRoot) : SRC_DIR;
  const label = customRoot ? path.basename(root) : 'src';

  // A custom tree is scanned on its own terms: the repository's time-only
  // exemptions describe this repository's tags, so applying them elsewhere
  // would report each one as stale.
  const allowlist = customRoot ? {} : TIME_ONLY_TAGS;
  const { findings } = analyzeSources(await readSources(root, label), { allowlist });

  if (findings.length === 0) {
    console.log(`Cache tag wiring: ${label} is clean — every cacheTag has an invalidator.`);
    process.exit(0);
  }

  console.error(`Cache tag wiring: ${findings.length} problem${findings.length === 1 ? '' : 's'}`);
  for (const finding of findings) console.error(`\n  ${describeFinding(finding)}`);
  process.exit(1);
}
