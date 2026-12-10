#!/usr/bin/env bun
/**
 * Every Markdown document this repository owns.
 *
 * Both documentation gates read the same tree, so the list of what counts as
 * documentation has one owner. The previous arrangement gave each script its
 * own targets, and they had already drifted apart: one included `CLAUDE.md`,
 * the other did not — and neither saw the README files under `src/`,
 * `benchmarks/`, `tools/` or `supabase/functions/`. A guard that says "any
 * document" has to mean the whole tree, not a hand-picked subset.
 *
 * Skipped directories are the ones this repository does not author or want
 * checked: dependencies, build output, the git store, and the two agent working
 * directories the runtime guard also ignores. `.agents/skills` is deliberately
 * NOT skipped: those documents describe this repository and are checked in.
 *
 * `.agents/tasks` is skipped for a different reason. Those files are dated
 * review records — a snapshot of the tree on the day they were written — so a
 * count in one is supposed to disagree with today's tree. Checking them would
 * force a rewrite of history to keep a current-day gate green.
 */
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

/** Directory names that are never documentation of this repository. */
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.kiro', 'scratch']);

/** Dated snapshots, not living documentation. */
const SKIP_PREFIXES = ['.agents/tasks/'];

/** Every authored Markdown file, relative to the repository root, sorted. */
export async function docFiles() {
  const glob = new Bun.Glob('**/*.md');
  const files = [];

  // `dot: true` matters: `.agents/skills` and `.github/ISSUE_TEMPLATE` are
  // authored documentation, and Bun's glob skips dot entries by default.
  for await (const rel of glob.scan({ cwd: ROOT, dot: true })) {
    if (rel.split('/').some((segment) => SKIP_DIRS.has(segment))) continue;
    if (SKIP_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue;
    files.push(rel);
  }

  return files.sort();
}
