#!/usr/bin/env bun
/**
 * Keep every Bun consumer on one released version.
 *
 * The gate used to install the mutable `canary` channel. A canary asset can be
 * missing while a release is being published, which failed otherwise-green
 * shards before they ran a test, and the channel's contents change without a
 * commit. `setup-bun` resolves a strict version such as `1.4.5` to the
 * immutable `bun-v1.4.5` release instead.
 *
 * This guard is static and token-free: it reads `.mise.toml`, `package.json`,
 * the Containerfile and every workflow. CI has enough conditional YAML that a
 * text parser is deliberate here; a future `with:` block that omits the
 * version still has to pass this check.
 */
import { readdir, readFile } from 'node:fs/promises';

export const BUN_PIN = '1.4.5';

export function findBunProblems({ packageJson, mise, containerfile, workflows }) {
  const problems = [];
  const engines = packageJson.engines?.bun;
  if (engines !== BUN_PIN) {
    problems.push(`package.json engines.bun (${engines ?? 'missing'}) is not exactly ${BUN_PIN}`);
  }

  if (
    !new RegExp(`^"npm:bun"\\s*=\\s*"${BUN_PIN.replaceAll('.', '\\.')}"$`, 'm').test(mise)
  ) {
    problems.push(`.mise.toml does not pin "npm:bun" = "${BUN_PIN}"`);
  }

  for (const match of containerfile.matchAll(/^FROM\s+docker\.io\/oven\/bun:([^\s]+)/gm)) {
    if (match[1] !== BUN_PIN) {
      problems.push(`Containerfile uses oven/bun:${match[1]}, expected ${BUN_PIN}`);
    }
  }

  for (const [file, source] of Object.entries(workflows)) {
    for (const match of source.matchAll(/^\s*BUN_VERSION:\s*["']?([^"'\s#]+)/gm)) {
      if (match[1] !== BUN_PIN) {
        problems.push(`${file} declares BUN_VERSION ${match[1]}, expected ${BUN_PIN}`);
      }
    }
    const envSection = source.match(/^env:\n((?:[ \t]+.*\n|\n)*)/m)?.[1] ?? '';
    const hasTopLevelPin = new RegExp(
      `^[ \\t]+BUN_VERSION:\\s*["']?${BUN_PIN.replaceAll('.', '\\.')}["']?\\s*$`,
      'm'
    ).test(envSection);

    // Inspect the lines that follow each setup-bun action. This catches a
    // wrong literal or a different expression even when the file also declares
    // the correct BUN_VERSION somewhere else.
    for (const match of source.matchAll(/uses:\s*oven-sh\/setup-bun@[^\n]+/g)) {
      // Stop at the next workflow step. Looking a fixed number of characters
      // ahead let a later step's `bun-version` satisfy an earlier step that
      // omitted one entirely.
      const rest = source.slice(match.index);
      const nextStep = rest.slice(1).search(/\n\s*-\s+(?:name|uses|run|with|id):/);
      const step = nextStep === -1 ? rest : rest.slice(0, nextStep + 1);
      const version = step.match(/\n\s*bun-version:\s*(.+)/)?.[1];
      const value = version?.trim().replace(/^["']|["']$/g, '');
      if (value === '${{ env.BUN_VERSION }}' && !hasTopLevelPin) {
        problems.push(
          `${file} uses env.BUN_VERSION without a top-level ${BUN_PIN} declaration`
        );
      } else if (value !== BUN_PIN && value !== '${{ env.BUN_VERSION }}') {
        problems.push(`${file} installs Bun '${value ?? 'nothing'}', expected ${BUN_PIN}`);
      }
    }
    if (/bun-version:\s*["']?canary/.test(source)) {
      problems.push(`${file} still installs the mutable canary channel`);
    }
  }

  return problems;
}

if (import.meta.main) {
  const workflowDir = '.github/workflows';
  const files = (await readdir(workflowDir)).filter((file) => file.endsWith('.yml')).sort();
  const workflows = Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [file, await readFile(`${workflowDir}/${file}`, 'utf8')])
    )
  );
  const problems = findBunProblems({
    packageJson: JSON.parse(await readFile('package.json', 'utf8')),
    mise: await readFile('.mise.toml', 'utf8'),
    containerfile: await readFile('Containerfile', 'utf8'),
    workflows,
  });

  if (problems.length > 0) {
    console.error(`✖ Bun version drift (${problems.length}):`);
    for (const problem of problems) console.error(`  • ${problem}`);
    process.exit(1);
  }
  console.log(`✔ Bun ${BUN_PIN} is pinned across mise, package engines, Containerfile and workflows`);
}
