#!/usr/bin/env bun
/**
 * Public source-report read-boundary guard.
 *
 * The archive, homepage, JSON feed, city summary, JSON/XML exports, and the
 * data page all read report rows through `getPublicSourceReportReader()`,
 * which applies the contact-safe projection and materializes the `description`
 * once. The store's raw readers still exist because the boundary module and
 * the admin preview use them, but nothing in the type system stops a new
 * consumer from importing them directly — and a raw row is exactly the
 * contact-bearing shape the boundary was built to keep off the wire.
 *
 * This gate makes the boundary explicit: outside the store and the reader
 * module, `src/` may not name `getPublishedSourceReports` or
 * `getPublishedSourceReportCount`, and may not star-re-export the store.
 *
 * The scan blanks comments and string literals first, so prose that names a
 * reader (and a module specifier, which is itself a string) does not count as
 * use. Blanking preserves offsets, so a violation reports the line a reviewer
 * can open.
 *
 * Usage: bun scripts/check-public-report-boundary.mjs [--src <dir>]
 * Exit code 0 = the boundary holds, 1 = a raw reader escaped it.
 */
import path from 'node:path';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_SRC_DIR = path.join(PROJECT_ROOT, 'src');

export const RAW_READERS = ['getPublishedSourceReports', 'getPublishedSourceReportCount'];

/**
 * The only modules allowed to name a raw reader: the definitions themselves,
 * and the projected boundary every public consumer uses.
 */
export const BOUNDARY_FILES = new Set([
  'src/lib/ice-crawl-store.ts',
  'src/lib/ice-source-report-public-read.ts',
]);

export function isTestFile(file) {
  return /(^|\/)__tests__\//.test(file) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file);
}

/**
 * Blank comments and string/template literals, preserving length and newlines.
 * A regex literal is left alone; treating `/` as division is harmless here
 * because the identifiers this gate looks for are never regex syntax.
 */
export function stripCommentsAndStrings(source) {
  const out = Array.from({ length: source.length }, () => ' ');
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        out[i] = ' ';
        i += 1;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      out[i] = ' ';
      out[i + 1] = ' ';
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        out[i] = source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < source.length) {
        out[i] = ' ';
        out[i + 1] = ' ';
        i += 2;
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      out[i] = ' ';
      i += 1;
      while (i < source.length) {
        if (source[i] === '\\') {
          out[i] = ' ';
          i += 1;
          if (i < source.length) {
            out[i] = source[i] === '\n' ? '\n' : ' ';
            i += 1;
          }
          continue;
        }
        if (source[i] === ch) {
          out[i] = ' ';
          i += 1;
          break;
        }
        out[i] = source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    out[i] = ch;
    i += 1;
  }

  return out.join('');
}

function lineAt(source, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (source[i] === '\n') line += 1;
  }
  return line;
}

export function findViolations(files) {
  const findings = [];

  for (const file of files) {
    const relative = file.path.split(path.sep).join('/');
    if (isTestFile(relative) || BOUNDARY_FILES.has(relative)) continue;

    const code = stripCommentsAndStrings(file.source);
    for (const name of RAW_READERS) {
      for (const match of code.matchAll(new RegExp(`\\b${name}\\b`, 'g'))) {
        findings.push({ file: relative, name, line: lineAt(code, match.index) });
      }
    }

    const starReexport = /export\s+\*\s+from\s+['"][^'"]*ice-crawl-store['"]/.exec(file.source);
    if (starReexport) {
      findings.push({
        file: relative,
        name: 'export * from ice-crawl-store',
        line: lineAt(file.source, starReexport.index),
      });
    }
  }

  return findings.sort(
    (a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.name.localeCompare(b.name)
  );
}

async function readSources(dir) {
  const root = path.resolve(dir);
  const files = [];

  for await (const entry of new Bun.Glob('**/*.{ts,tsx}').scan({ cwd: root })) {
    const absolute = path.join(root, entry);
    files.push({
      path: path.relative(PROJECT_ROOT, absolute).split(path.sep).join('/'),
      source: await Bun.file(absolute).text(),
    });
  }

  return files.sort((a, b) => a.path.localeCompare(b.path));
}

async function main(argv) {
  const flag = argv.indexOf('--src');
  const dir = flag === -1 ? DEFAULT_SRC_DIR : argv[flag + 1];
  if (!dir) {
    console.error('check-public-report-boundary: --src needs a directory');
    return 2;
  }

  const files = await readSources(dir);
  const findings = findViolations(files);

  if (findings.length === 0) {
    console.log(
      `✔ public source-report boundary holds (${files.length} files; raw readers confined to ${BOUNDARY_FILES.size} modules)`
    );
    return 0;
  }

  console.error(
    `✖ ${findings.length} raw source-report reader reference(s) outside the boundary:`
  );
  for (const finding of findings) {
    console.error(`  ${finding.file}:${finding.line}  ${finding.name}`);
  }
  console.error('');
  console.error('Read public rows through `getPublicSourceReportReader()` in');
  console.error('`src/lib/ice-source-report-public-read.ts`; it applies the contact-safe');
  console.error('projection once. Raw store readers belong to the store and that module.');
  return 1;
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2)));
}
