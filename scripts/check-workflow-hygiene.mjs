#!/usr/bin/env bun
/**
 * Workflow hygiene — the three things GitHub defaults silently.
 *
 * A workflow can parse, pass zizmor, declare every secret it uses and name
 * every required check, and still contain a job that runs for six hours when
 * it wedges, a token scope that exists only in a repository settings page, or
 * a scheduled run that starts beside its own previous run. Those are
 * properties of the workflow's *shape*, so no existing gate sees them:
 *
 *   - `scripts/hooks/workflow-yaml.mjs` proves it parses and every `uses:` is
 *     pinned to a commit;
 *   - `scripts/check-workflows-security.mjs` proves it cannot be made to
 *     execute pull-request-controlled text;
 *   - `scripts/check-ci-env.mjs` proves the secrets and variables it names
 *     exist.
 *
 * What none of them answers is "is this job bounded, is its token grant in the
 * diff, and can two of these runs collide". That is this file.
 *
 * One workflow-shape rule deliberately lives elsewhere. That every workflow
 * which can apply migrations shares one `concurrency` group is a property of
 * a *pair* of files, so it is pinned in `ci-gate-wiring.test.ts` next to the
 * other cross-file wiring invariants rather than here; a per-file gate cannot
 * see it without naming `apply-migrations` in a general rule.
 *
 * ## 1. Every job declares a `timeout-minutes` below GitHub's default
 *
 * GitHub's default is **360 minutes**, so a job that never says otherwise is
 * allowed to hold a runner for six hours. A hung test, a `fetch` with no
 * timeout, a browser install waiting on a lock — each turns into six hours of
 * a runner, and the run finally reports `cancelled`, which reads like a
 * maintainer's decision rather than a failure. On a required check it is a
 * pull request blocked for six hours.
 *
 * The bound has to be a **literal**. A `${{ … }}` expression cannot be
 * evaluated here, and accepting one would move the only thing this gate
 * measures out of the file it can read. `360` is rejected on purpose: it is
 * the default, so declaring it changes nothing while looking like a bound.
 *
 * ## 2. Every workflow declares a top-level `permissions:`
 *
 * A job-level grant without a workflow-level one leaves every *other* job in
 * the file inheriting the repository default, and a repository default is a
 * settings page: not in a diff, not in review, and different on a fork (where
 * `GITHUB_TOKEN` is read-only regardless). `permissions: {}` is a legitimate
 * answer — the point is that the grant is written where it can be read.
 *
 * ## 3. `schedule` and `workflow_dispatch` declare a `concurrency:` group
 *
 * Neither trigger has a newer-run-wins rule or any run dedupe: a daily cron
 * that overruns its interval starts a second copy beside the first, and a
 * manually dispatched workflow can be started twice by two clicks. For
 * `apply-migrations-manual.yml` that is two clients applying the same
 * migrations at once — the applier is not a lock, so the workflow is.
 *
 * Deliberately **not** required for event-driven workflows. An `issues:`
 * handler must run once per event; a shared group would cancel one issue's
 * assignment so another could proceed, which is the opposite of the fix. The
 * rule is by trigger for that reason, not blanket.
 *
 * ## Exit codes, matching the other gates
 *
 *   0  every workflow satisfies all three properties
 *   1  findings — a job with no bound, an undeclared token scope, an
 *      unserialized unattended trigger, or a file that parses to something
 *      other than a mapping
 *   2  UNKNOWN — the directory is empty, or a workflow file cannot be read or
 *      parsed as YAML. A file that *does* parse, to something this gate cannot
 *      audit, is a finding rather than UNKNOWN: that is a defect in the file,
 *      not a limit on what the gate can see. A gate that cannot see the file
 *      it audits says so instead of reporting it clean.
 *
 * Usage: bun scripts/check-workflow-hygiene.mjs
 */

import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const WORKFLOW_DIR = '.github/workflows';

/** GitHub's documented default when a job declares no `timeout-minutes`. */
const DEFAULT_JOB_TIMEOUT_MINUTES = 360;

/** Triggers that fire on a clock or a click, with no dedupe of their own. */
const UNATTENDED_TRIGGERS = new Set(['schedule', 'workflow_dispatch']);

/**
 * The trigger names a workflow declares.
 *
 * `on:` is a string, a list **or** a mapping, and all three shapes appear in
 * GitHub's own examples. Reading only the mapping form would make the
 * concurrency rule skip an `on: [schedule, workflow_dispatch]` workflow
 * silently — a gate that reports success while measuring nothing.
 */
export function triggersOf(doc) {
  const on = doc?.on;
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.map(String);
  if (on && typeof on === 'object') return Object.keys(on);
  return [];
}

/**
 * A job's timeout finding, if it has one.
 *
 * A quoted number (`"10"`) is coerced rather than rejected: it is still a
 * literal bound a reader can see, and failing it would teach people that this
 * gate is pedantic about YAML quoting. Anything that is not a literal integer
 * — an expression, a float, a duration string — is reported, because the gate
 * cannot evaluate it.
 */
function timeoutFindings(file, id, declared) {
  const minutes =
    typeof declared === 'string' && /^\d+$/.test(declared) ? Number(declared) : declared;

  if (declared === undefined) {
    return [
      `${file} job \`${id}\` declares no \`timeout-minutes\`, so GitHub's ` +
        `${DEFAULT_JOB_TIMEOUT_MINUTES}-minute default applies: a wedged step holds a runner ` +
        'for six hours and the run reports `cancelled` rather than a failure',
    ];
  }

  if (!Number.isInteger(minutes) || minutes < 1 || minutes >= DEFAULT_JOB_TIMEOUT_MINUTES) {
    const why =
      minutes === DEFAULT_JOB_TIMEOUT_MINUTES
        ? `${DEFAULT_JOB_TIMEOUT_MINUTES} is GitHub's default, so the key bounds nothing`
        : 'a job bound must be a literal whole number of minutes in 1..359';
    return [`${file} job \`${id}\` sets \`timeout-minutes: ${JSON.stringify(declared)}\` — ${why}`];
  }

  return [];
}

/**
 * Whether a declared token scope is readable as a grant.
 *
 * GitHub accepts a scope mapping, or the literals `read-all` and `write-all`.
 * A bare `permissions:` key parses to `null` and grants nothing while reading
 * like a declaration; an array is not a grant at all. Both are reported, for
 * the same reason the key is required in the first place: the point is that
 * the scope can be read where it is reviewed.
 */
function permissionsDeclared(value) {
  if (typeof value === 'string') return value === 'read-all' || value === 'write-all';
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;

  // Every scope has to hold one of GitHub's three levels. The *keys* are not
  // checked against a list: that list grows, and GitHub rejects an unknown
  // scope when it parses the file. A `null` level is different — it is a scope
  // that reads as a grant and is not one, which is the case this rule is for.
  return Object.values(value).every(
    (level) => level === 'read' || level === 'write' || level === 'none'
  );
}

/**
 * Every finding across the parsed workflows.
 *
 * `workflows` is an array of `{ file, doc }`, where `doc` is the parsed YAML.
 * The result is strings rather than objects because it is a report a person
 * reads, and each line has to carry the file, the job and the fix.
 */
export function checkWorkflowHygiene(workflows) {
  const problems = [];

  for (const { file, doc } of workflows) {
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      problems.push(`${file} is not a YAML mapping, so this gate cannot read its shape`);
      continue;
    }

    if (!Object.hasOwn(doc, 'permissions')) {
      problems.push(
        `${file} declares no top-level \`permissions:\`, so every job's token scope is ` +
          'whatever the repository setting says — a value that is not in the diff and is ' +
          'read-only on a fork. Declare it, even as `permissions: {}`'
      );
    } else if (!permissionsDeclared(doc.permissions)) {
      problems.push(
        `${file} declares \`permissions: ${JSON.stringify(doc.permissions)}\`, which is not a ` +
          'grant GitHub accepts: use a scope mapping, `read-all` or `write-all`. A bare key ' +
          'grants nothing while reading as a declaration'
      );
    }

    const jobs = doc.jobs;
    if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) {
      problems.push(`${file} has no \`jobs:\` mapping, so this gate cannot read its shape`);
    } else {
      for (const [id, job] of Object.entries(jobs)) {
        if (!job || typeof job !== 'object' || Array.isArray(job)) {
          problems.push(`${file} job \`${id}\` is not a mapping, so this gate cannot read it`);
          continue;
        }
        // A job that *calls* a reusable workflow cannot declare a timeout:
        // GitHub's keyword list for that job shape is `uses`, `with`,
        // `secrets`, `strategy`, `needs`, `if`, `concurrency`, `permissions`
        // and `cache-mode`. Requiring one there would be a finding with no valid
        // fix, which is how a gate teaches people to bypass it — the called
        // workflow owns its own jobs and their bounds.
        if (job.uses !== undefined) continue;
        problems.push(...timeoutFindings(file, id, job['timeout-minutes']));
      }
    }

    const unattended = triggersOf(doc).filter((trigger) => UNATTENDED_TRIGGERS.has(trigger));
    if (unattended.length > 0 && !Object.hasOwn(doc, 'concurrency')) {
      problems.push(
        `${file} is triggered by ${unattended.join(' and ')} but declares no \`concurrency:\` ` +
          'group, so a second run can start beside the first: neither trigger dedupes or ' +
          'supersedes an older run on its own'
      );
    }
  }

  return problems;
}

async function loadWorkflows() {
  const directory = path.join(ROOT, WORKFLOW_DIR);
  const names = [];
  for await (const name of new Bun.Glob('*.{yml,yaml}').scan({ cwd: directory })) names.push(name);
  names.sort();

  if (names.length === 0) {
    console.error(`✖ UNKNOWN: no workflow files under ${WORKFLOW_DIR} — nothing was measured`);
    return null;
  }

  const workflows = [];
  for (const name of names) {
    const file = `${WORKFLOW_DIR}/${name}`;
    let text;
    try {
      text = await Bun.file(path.join(directory, name)).text();
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      console.error(`✖ UNKNOWN: cannot read ${file}: ${reason}`);
      return null;
    }
    try {
      workflows.push({ file, doc: Bun.YAML.parse(text) });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      console.error(`✖ UNKNOWN: ${file} is not parseable YAML: ${reason}`);
      return null;
    }
  }

  return workflows;
}

async function main() {
  const workflows = await loadWorkflows();
  if (workflows === null) return 2;

  const problems = checkWorkflowHygiene(workflows);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✖ ${problem}`);
    console.error(
      '\nAn unbounded job, a token scope that lives in a settings page and a scheduled run\n' +
        'that can overlap itself are all invisible in a green run. Fix the workflow, not\n' +
        'this gate: docs/workflow-security.md states the three rules and their reasons.'
    );
    return 1;
  }

  const jobs = workflows.reduce(
    (total, { doc }) => total + Object.keys(doc.jobs ?? {}).length,
    0
  );
  console.log(
    `✔ Workflow hygiene: ${workflows.length} workflows / ${jobs} jobs — job bounds, ` +
      'token scope and `schedule`/`workflow_dispatch` groups verified.'
  );
  return 0;
}

if (import.meta.main) process.exit(await main());
