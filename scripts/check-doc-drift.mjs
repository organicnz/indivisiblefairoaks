#!/usr/bin/env bun
/**
 * Deleted-editor-names documentation gate.
 *
 * The preview unification (`18af31de`) deleted `ContentPreview`, moved the
 * bulletin card behind a per-type renderer, and collapsed four reader booleans
 * into one `reader` field. The codebase moved; prose is where the old names
 * survive. A document that says "the ContentPreview dialog" now points at a
 * file that does not exist, and the reader cannot tell an outdated sentence
 * from a current one.
 *
 * This gate fails when any Markdown document mentions one of those names. It
 * is deliberately strict: no exemption, no allowlist. An explanatory
 * historical note is what `git log` is for, and an exemption mechanism is how
 * a strict gate becomes a gate with holes. If a sentence needs to discuss the
 * change, describe the behaviour ("the shared preview shell") rather than the
 * identifier that no longer exists.
 *
 * The list of stale names lives here and nowhere else. Do not repeat it in a
 * document, or this guard will — correctly — fail on that document.
 *
 * The regexes carry a self-check. A pattern is only as good as its last
 * edit: a `\b` added in the wrong place, or a pattern that silently stopped
 * matching after a refactor, would leave the gate green forever. Each entry
 * names samples it must match and samples it must not, and the guard refuses
 * to scan if either list is wrong.
 *
 * Usage: bun scripts/check-doc-drift.mjs
 * Exit code 0 = no stale editor name appears, 1 = a name does or a pattern is broken.
 */
import { docFiles } from './doc-files.mjs';

/**
 * Identifiers the code no longer has.
 *
 * Each pattern matches the identifier as a word prefix, so `ContentPreview`
 * and `ContentPreviewProps` are both caught. The `article` entry is the one
 * that needs care: the noun is ordinary English, so only its flag shapes
 * match — a qualified `article` member and the flag/field/property words.
 */
const STALE_NAMES = [
  {
    pattern: /\bContentPreview\w*/g,
    matches: ['ContentPreview', 'ContentPreviewProps'],
    ignores: ['EditorPreview', 'the preview shell'],
    what: 'the deleted preview component',
    fix: 'describe EditorPreview (src/components/admin/editorial/EditorPreview.tsx)',
  },
  {
    pattern: /\bNewsletterPreviewCard\w*/g,
    matches: ['NewsletterPreviewCard', 'NewsletterPreviewCardProps'],
    ignores: ['NewsletterPreview', 'previews/newsletter'],
    what: 'the renamed bulletin card',
    fix: 'describe src/lib/content-types/previews/newsletter.tsx',
  },
  {
    pattern: /\bshowPublishedDate\w*/g,
    matches: ['showPublishedDate'],
    ignores: ['published date'],
    what: 'a removed reader flag',
    fix: "use contentTypeModule(type).reader === 'article'",
  },
  {
    pattern: /\bshowBackLink\w*/g,
    matches: ['showBackLink'],
    ignores: ['back link'],
    what: 'a removed reader flag',
    fix: "use contentTypeModule(type).reader === 'article'",
  },
  {
    pattern: /\bpriorityHero\w*/g,
    matches: ['priorityHero'],
    ignores: ['hero priority'],
    what: 'a removed reader flag',
    fix: "use contentTypeModule(type).reader === 'article'",
  },
  {
    pattern:
      /\b(?:ContentTypeModule|typeModule|module)\.article\b|\barticle:\s*(?:true|false)\b|\barticle\b(?=`?\s+(?:boolean|flag|field|property)\b)/g,
    matches: [
      'typeModule.article',
      'ContentTypeModule.article',
      'article: true',
      'article flag',
      'the `article` field',
    ],
    ignores: ['an article about voting', 'article metadata', 'readArticle'],
    what: 'a removed reader flag',
    fix: "use contentTypeModule(type).reader === 'article'",
  },
];

/** Every match of one stale entry in a line. */
function staleMatches(text, stale) {
  const pattern = new RegExp(stale.pattern.source, 'g');
  const found = [];
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    found.push(match[0]);
  }
  return found;
}

/**
 * Prove each pattern still catches what it is for, and still ignores the
 * neighbouring words it must not fire on. A broken pattern is a gate defect,
 * not a documentation defect, so it fails before any file is read.
 */
function selfCheck() {
  const broken = [];
  for (const stale of STALE_NAMES) {
    for (const sample of stale.matches) {
      if (staleMatches(sample, stale).length === 0) {
        broken.push(`  ✖ pattern for ${stale.what} does not match its own sample: ${sample}`);
      }
    }
    for (const sample of stale.ignores) {
      if (staleMatches(sample, stale).length > 0) {
        broken.push(`  ✖ pattern for ${stale.what} fires on a legitimate phrase: ${sample}`);
      }
    }
  }
  return broken;
}

const patternProblems = selfCheck();
if (patternProblems.length > 0) {
  console.log('\n✖ Documentation-drift guard is broken:\n');
  for (const problem of patternProblems) console.log(problem);
  console.log('');
  process.exit(1);
}

const files = await docFiles();
const failures = [];

for (const file of files) {
  const text = await Bun.file(file).text();
  const lines = text.split('\n');

  for (let i = 0; i < lines.length; i++) {
    for (const stale of STALE_NAMES) {
      for (const found of staleMatches(lines[i], stale)) {
        failures.push(`  ✖ ${file}:${i + 1} — \`${found}\` is ${stale.what}; ${stale.fix}`);
      }
    }
  }
}

if (failures.length > 0) {
  console.log('\n✖ Markdown names a deleted editor surface:\n');
  for (const failure of failures) console.log(failure);
  console.log('');
  process.exit(1);
}

console.log(
  `✔ Editor documentation: ${files.length} Markdown files name no deleted preview component or removed reader flag`
);
