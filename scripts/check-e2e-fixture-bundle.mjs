#!/usr/bin/env bun
/**
 * Prove which build owns the E2E source-report fixture.
 *
 * The fixture is selected by a Turbopack alias in `next.config.ts`, so a build
 * can be green even if the alias silently stops applying: production would
 * compile the fixture into a chunk, or the E2E build would fall back to the
 * live reader and fail its location-ranking assertion. This guard reads the
 * emitted artifacts, not the config:
 *
 *   bun scripts/check-e2e-fixture-bundle.mjs production
 *   bun scripts/check-e2e-fixture-bundle.mjs e2e
 *
 * It checks both the chunk path and a fixture-only report id, because Turbopack
 * may inline a module under an unrelated chunk name. A missing `.next/BUILD_ID`
 * or an empty artifact set is a failure, not a clean bundle: a guard that
 * succeeds while inspecting nothing is the exact false green this exists to
 * prevent.
 */
import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

export const BUNDLE_ROOTS = ['.next/server', '.next/static', '.next/standalone'];
export const REQUIRED_ROOTS = ['.next/server', '.next/static'];
const PATH_MARKER = 'ice-source-report-e2e-fixture';
const CONTENT_MARKER = 'e2e-source-report-ca-sacramento';
const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.map', '.json', '.html', '.txt']);

async function filesUnder(dir) {
  const files = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

export async function inspectBundle({ mode, cwd = process.cwd() } = {}) {
  if (mode !== 'production' && mode !== 'e2e') {
    throw new Error('mode must be production or e2e');
  }

  const buildId = (
    await readFile(join(cwd, '.next/BUILD_ID'), 'utf8').catch(() => {
      throw new Error(`missing Next build at ${join(cwd, '.next/BUILD_ID')}`);
    })
  ).trim();
  if (!buildId) throw new Error(`empty Next build id at ${join(cwd, '.next/BUILD_ID')}`);

  const filesByRoot = new Map();
  for (const root of BUNDLE_ROOTS) filesByRoot.set(root, await filesUnder(join(cwd, root)));
  const files = [...filesByRoot.values()].flat();
  if (files.length === 0) throw new Error('no Next server, static or standalone artifacts found');
  for (const root of REQUIRED_ROOTS) {
    if (filesByRoot.get(root).length === 0) {
      throw new Error(`Next build is missing a non-empty ${root} artifact set`);
    }
  }

  const hits = [];
  for (const path of files) {
    const byPath = path.includes(PATH_MARKER);
    let byContent = false;
    if (!byPath && TEXT_EXTENSIONS.has(extname(path))) {
      byContent = (await readFile(path, 'utf8')).includes(CONTENT_MARKER);
    }
    if (byPath || byContent) hits.push(`${path}${byPath ? ' (path)' : ' (content)'}`);
  }

  if (mode === 'production' && hits.length > 0) {
    throw new Error(
      `production build contains the E2E source-report fixture:\n${hits
        .slice(0, 20)
        .map((hit) => `  ${hit}`)
        .join('\n')}${hits.length > 20 ? `\n  … ${hits.length - 20} more` : ''}`
    );
  }
  if (mode === 'e2e' && hits.length === 0) {
    throw new Error('E2E build does not contain the source-report fixture; the Turbopack alias did not resolve');
  }

  return { hits, artifactCount: files.length, buildId };
}

if (import.meta.main) {
  const mode = process.argv[2];
  try {
    const { hits, artifactCount } = await inspectBundle({ mode });
    console.log(
      mode === 'production'
        ? `✔ Production build contains no E2E source-report fixture (${artifactCount} artifacts)`
        : `✔ E2E build contains the source-report fixture (${hits.length} artifact(s))`
    );
  } catch (error) {
    console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
