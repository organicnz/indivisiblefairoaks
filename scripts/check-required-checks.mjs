#!/usr/bin/env bun
/**
 * Required-check names, verified against the workflow jobs that define them.
 *
 * `docs/ci-separation-plan.md` §6 names the exact checks to require before
 * branch protection goes on. GitHub matches a required check by its **job
 * name** — not the job id, not the workflow — so a rename in a workflow, or a
 * typo in the document, produces a plan that names a check which never
 * reports. Nothing else notices: the run stays green, the workflow is valid,
 * and the gate the plan was built to make blocking blocks nothing.
 *
 * That is the same failure shape this repository keeps deleting — a control
 * that reports success while measuring nothing — so the list is parsed from
 * the prose rather than restated in a second place. A copy here would be a
 * second answer to the same question, and the one in this file would be the
 * one nobody updates.
 *
 * One-directional on purpose: the document decides *which* checks are
 * required, and this asserts each still resolves to a job with that name. It
 * does not require every job to be listed — jobs exist for many reasons that
 * have nothing to do with merging.
 *
 * Exit codes, matching the other gates:
 *   0  every documented name resolves to a job with that name
 *   1  drift — a documented check has no matching job name
 *   2  UNKNOWN — the document or a workflow could not be read or parsed
 *
 * Usage: bun scripts/check-required-checks.mjs
 */
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DOC = 'docs/ci-separation-plan.md';
const WORKFLOW_DIR = '.github/workflows';

/** The section heading, matched on its own words rather than a line number. */
const HEADING = /^### .*enable with exactly:?\s*$/;

/** `- \`Check name\` (\`ci.yml\` → \`job-id\`)` */
const ENTRY = /^- `([^`]+)` \(`([^`]+\.ya?ml)` → `([A-Za-z0-9_-]+)`\)$/;

/**
 * Parse the documented list.
 *
 * A list item that starts like an entry but does not parse is an error, not a
 * skip: silently ignoring it is how a renamed or reformatted check drops out
 * of the gate while the document still appears to name it.
 */
export function parseRequiredChecks(docText) {
  const lines = docText.split('\n');
  const start = lines.findIndex((line) => HEADING.test(line));
  if (start === -1) {
    return { entries: [], error: `could not find the "enable with exactly" heading in ${DOC}` };
  }

  const entries = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith('---') || /^## /.test(line)) break;
    if (!line.startsWith('- `')) continue;

    const match = line.match(ENTRY);
    if (!match) {
      return {
        entries: [],
        error:
          `${DOC}:${index + 1} is a list item this gate cannot read; expected ` +
          '"- `Check name` (`workflow.yml` → `job-id`)"',
      };
    }
    entries.push({ name: match[1], file: match[2], jobId: match[3], line: index + 1 });
  }

  if (entries.length === 0) {
    return {
      entries: [],
      error: `the required-check list under the "enable with exactly" heading in ${DOC} is empty`,
    };
  }
  return { entries, error: null };
}

/**
 * Compare the documented names with the parsed workflows.
 *
 * `workflows` maps a file name (`ci.yml`) to its parsed YAML, or to `null`
 * when the file the document names does not exist. A job without a `name:` is
 * a check named after its job id — GitHub's own fallback — so that is the
 * comparison, not a special case to report.
 */
export function verifyRequiredChecks(entries, workflows) {
  const problems = [];

  for (const entry of entries) {
    const where = `${DOC}:${entry.line}`;
    const file = `${WORKFLOW_DIR}/${entry.file}`;
    const workflow = workflows.get(entry.file);

    if (workflow === null || workflow === undefined) {
      problems.push(`${where} names ${file}, which does not exist`);
      continue;
    }

    const jobs = workflow.jobs ?? {};
    const job = jobs[entry.jobId];
    if (!job) {
      problems.push(
        `${where} requires "${entry.name}" from ${file} job \`${entry.jobId}\`, ` +
          'but that job id does not exist'
      );
      continue;
    }

    const actual = typeof job.name === 'string' ? job.name : entry.jobId;
    if (actual !== entry.name) {
      problems.push(
        `${where} requires "${entry.name}", but ${file} job \`${entry.jobId}\` ` +
          `is named "${actual}"`
      );
    }
  }

  return problems;
}

async function main() {
  let docText;
  try {
    docText = await Bun.file(path.join(ROOT, DOC)).text();
  } catch {
    console.error(`✖ UNKNOWN: cannot read ${DOC}`);
    return 2;
  }

  const { entries, error } = parseRequiredChecks(docText);
  if (error) {
    console.error(`✖ UNKNOWN: ${error}`);
    return 2;
  }

  const workflows = new Map();
  for (const file of new Set(entries.map((entry) => entry.file))) {
    const relative = `${WORKFLOW_DIR}/${file}`;
    let text;
    try {
      text = await Bun.file(path.join(ROOT, relative)).text();
    } catch {
      workflows.set(file, null);
      continue;
    }
    try {
      workflows.set(file, Bun.YAML.parse(text));
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      console.error(`✖ UNKNOWN: ${relative} is not parseable YAML: ${reason}`);
      return 2;
    }
  }

  const problems = verifyRequiredChecks(entries, workflows);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✖ ${problem}`);
    console.error(
      '\nA required check is matched by its job `name:`. Fix the document or the job, ' +
        'not this gate: renaming the job without the plan leaves the gate it was ' +
        'meant to make blocking with nothing to block.'
    );
    return 1;
  }

  console.log(`✔ Required checks: ${entries.length} documented names match a workflow job name.`);
  return 0;
}

if (import.meta.main) process.exit(await main());
