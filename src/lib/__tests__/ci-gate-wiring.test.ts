// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { runText } from '../../../scripts/bun-exec.mjs';
import {
  CUSTOM_SELF_HOSTED_LABELS,
  HOSTED_EXCEPTION_JOBS,
  POOL_ADMITTED_EVENTS,
} from '../../../scripts/self-hosted-runner-labels.mjs';

/**
 * Gate wiring is easy to break silently: renaming a script leaves a workflow
 * pointing at a path that no longer exists, adding a check without wiring it
 * leaves a gate that never runs, and a copy-pasted `env:` block can hand the
 * Supabase token to a step that was supposed to be token-free.
 *
 * The sources are parsed rather than restated. A test that hard-coded the
 * current list of scripts would pass after a rename that broke both the gate
 * and the test's copy of the answer.
 *
 * "Gate" here means a GitHub Actions workflow or a lefthook command. A
 * `package.json` script is a convenience entry point, not a gate: nothing runs
 * it unless a workflow or hook does.
 */

const ROOT = process.cwd();
const WORKFLOW_DIR = `${ROOT}/.github/workflows`;
const LEFTHOOK = `${ROOT}/lefthook.yml`;
const SCRIPT_DIR = `${ROOT}/scripts`;

/** A `bun scripts/...` command, including the `bun --bun` form. */
const BUN_SCRIPT = /\bbun(?:\s+--bun)?\s+(scripts\/[A-Za-z0-9_./-]+)/g;

/** A check script invoked through Bun. */
const CHECK_INVOCATION = /\bbun(?:\s+--bun)?\s+scripts\/(check-[A-Za-z0-9_.-]+\.mjs)\b/g;

/** The two scripts that may hold a Supabase access token in the schema gate. */
const HOSTED_CHECKS = ['scripts/check-migrations.mjs', 'scripts/check-schema-hygiene.mjs'];

const TOKEN_NAME = /SUPABASE_(?:READ_ONLY_)?ACCESS_TOKEN/;

/** Labels actionlint knows for a self-hosted Linux runner; anything else is a custom pool label. */
const BUILTIN_RUNNER_LABELS = new Set([
  'self-hosted',
  'linux',
  'x64',
  'arm',
  'arm64',
  'macos',
  'windows',
]);

/** Jobs allowed on hosted images because their trigger is not pool-admitted. */
const hostedExceptionJobsFor = (file: string): readonly string[] =>
  (HOSTED_EXCEPTION_JOBS as Record<string, readonly string[]>)[file] ?? [];

type WorkflowStep = {
  name?: string;
  run?: string;
  env?: Record<string, unknown>;
  with?: Record<string, unknown>;
  [key: string]: unknown;
};

type WorkflowJob = {
  env?: Record<string, unknown>;
  steps?: WorkflowStep[];
  [key: string]: unknown;
};

type Workflow = {
  env?: Record<string, unknown>;
  jobs?: Record<string, WorkflowJob>;
  [key: string]: unknown;
};

type LocatedStep = {
  file: string;
  jobId: string;
  job: WorkflowJob;
  step: WorkflowStep;
  index: number;
};

type LoadedWorkflow = {
  file: string;
  workflow: Workflow;
  steps: LocatedStep[];
};

/**
 * Every `run:` string in a parsed YAML document. Recursing rather than reading
 * the raw file is what keeps comments out of the scan: a comment mentioning a
 * script is not a step that runs it.
 */
function collectRunBlocks(value: unknown): string[] {
  const runs: string[] = [];

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    if (!node || typeof node !== 'object') return;

    for (const [key, child] of Object.entries(node)) {
      if (key === 'run' && typeof child === 'string') runs.push(child);
      else walk(child);
    }
  };

  walk(value);
  return runs;
}

/** Ignore whole-line shell comments so a commented command is not wiring. */
function commandLines(runs: string[]): string[] {
  return runs.flatMap((run) => run.split('\n').filter((line) => !line.trimStart().startsWith('#')));
}

function referencedScripts(runs: string[]): Set<string> {
  const scripts = new Set<string>();
  for (const run of runs) {
    for (const match of run.matchAll(BUN_SCRIPT)) scripts.add(match[1]);
  }
  return scripts;
}

function invokedChecks(runs: string[]): Set<string> {
  const checks = new Set<string>();
  for (const run of runs) {
    for (const match of run.matchAll(CHECK_INVOCATION)) checks.add(`scripts/${match[1]}`);
  }
  return checks;
}

function envMentionsToken(env: Record<string, unknown> | undefined): boolean {
  if (!env) return false;
  return Object.entries(env).some(([key, value]) => {
    return TOKEN_NAME.test(key) || TOKEN_NAME.test(String(value));
  });
}

/** A token in `env`, `with`, or a command still means the step receives it. */
function mentionsToken(step: WorkflowStep): boolean {
  if (envMentionsToken(step.env) || envMentionsToken(step.with)) return true;
  return commandLines([step.run ?? '']).some((line) => TOKEN_NAME.test(line));
}

function hostedCheckIn(step: WorkflowStep): string | undefined {
  return HOSTED_CHECKS.find((script) => step.run?.includes(script));
}

/** The workflow-level `concurrency` block, when it is declared in mapping form. */
function concurrencyOf(workflow: Workflow): {
  group?: unknown;
  'cancel-in-progress'?: unknown;
} {
  const block = workflow.concurrency;
  if (!block || typeof block !== 'object') return {};
  return block as { group?: unknown; 'cancel-in-progress'?: unknown };
}

/** Event names from the parsed workflow `on:` block. */
function workflowEvents(workflow: Workflow): string[] {
  const trigger = workflow['on'];
  if (typeof trigger === 'string') return [trigger];
  if (Array.isArray(trigger)) {
    return trigger.filter((event): event is string => typeof event === 'string');
  }
  if (trigger && typeof trigger === 'object') return Object.keys(trigger);
  return [];
}

/** Literal runner labels; a dynamic expression is not a label. */
function runnerLabels(job: WorkflowJob | undefined): string[] {
  const runsOn = job?.['runs-on'];
  if (typeof runsOn === 'string') return [runsOn];
  if (Array.isArray(runsOn)) {
    return runsOn.filter((label): label is string => typeof label === 'string');
  }
  return [];
}

const workflowFiles: string[] = [];
for await (const file of new Bun.Glob('*.{yml,yaml}').scan({ cwd: WORKFLOW_DIR })) {
  workflowFiles.push(file);
}
workflowFiles.sort();

const workflows: LoadedWorkflow[] = [];
for (const file of workflowFiles) {
  const workflow = Bun.YAML.parse(await Bun.file(`${WORKFLOW_DIR}/${file}`).text()) as Workflow;
  const steps: LocatedStep[] = [];

  for (const [jobId, job] of Object.entries(workflow.jobs ?? {})) {
    (job.steps ?? []).forEach((step, index) => {
      steps.push({ file, jobId, job, step, index });
    });
  }

  workflows.push({ file, workflow, steps });
}

const lefthook = Bun.YAML.parse(await Bun.file(LEFTHOOK).text());
const workflowRuns = workflows.flatMap(({ workflow }) => collectRunBlocks(workflow));
const gateRuns = commandLines([...workflowRuns, ...collectRunBlocks(lefthook)]);

/**
 * Workflows that own the schema gate. `ci.yml` is included even though it is
 * token-free, so a credential added there fails too. Any workflow invoking a
 * hosted check is included, which keeps a new schema gate from escaping the
 * rule; delivery, freshness and reconciliation workflows do not invoke either
 * hosted check and are deliberately out of scope.
 */
const tokenScope = workflows.filter(
  ({ file, steps }) =>
    file === 'ci.yml' || steps.some(({ step }) => hostedCheckIn(step) !== undefined)
);

/** The file names tracked in the commit the test is running against. */
const headFiles = new Set(
  runText(['git', 'ls-tree', '-r', '--name-only', 'HEAD']).split('\n').filter(Boolean)
);

const checkScripts: string[] = [];
for await (const file of new Bun.Glob('check-*.mjs').scan({ cwd: SCRIPT_DIR })) {
  checkScripts.push(`scripts/${file}`);
}
checkScripts.sort();

/**
 * Everything the change-scope pattern must treat as runtime: the check scripts
 * plus the hook gates and the e2e mock server. The pattern is `scripts/`, so a
 * narrowing to `scripts/check-` would pass a test that only looked at
 * `check-*.mjs` while letting a hook change skip its own gate.
 */
const runtimeScripts: string[] = [...checkScripts];
for await (const file of new Bun.Glob('*.mjs').scan({ cwd: `${SCRIPT_DIR}/hooks` })) {
  runtimeScripts.push(`scripts/hooks/${file}`);
}
runtimeScripts.push('scripts/mock-notify-contact.mjs');
runtimeScripts.sort();

describe('CI gate wiring', () => {
  it('keeps every bun script referenced by a workflow present at HEAD', () => {
    const referenced = referencedScripts(commandLines(workflowRuns));
    expect(referenced.size).toBeGreaterThan(0);

    const missing = [...referenced].filter((path) => !headFiles.has(path)).sort();
    expect(missing, 'workflow references a script that does not exist at HEAD').toEqual([]);
  });

  it('wires every check script into at least one gate', () => {
    expect(checkScripts.length).toBeGreaterThan(0);

    const invoked = invokedChecks(gateRuns);
    const unwired = checkScripts.filter((script) => !invoked.has(script));
    expect(unwired, 'check script is not invoked by a workflow or lefthook').toEqual([]);
  });

  it('runs the heavy jobs when a gate script changes', async () => {
    const ci = await Bun.file(`${WORKFLOW_DIR}/ci.yml`).text();
    const pattern = ci.match(/grep -qE '([^']+)'/)?.[1];
    expect(pattern, 'ci.yml has no change-scope pattern').toBeTruthy();

    const runtimePattern = new RegExp(pattern ?? '');
    const skipped = runtimeScripts.filter((script) => !runtimePattern.test(script));
    expect(skipped, 'changing this script would skip the job that runs it').toEqual([]);
  });

  it('gives SUPABASE_ACCESS_TOKEN only to the two hosted schema checks', () => {
    const findings: string[] = [];

    for (const { file, workflow, steps } of tokenScope) {
      if (envMentionsToken(workflow.env)) findings.push(`${file}: workflow-level env`);
      for (const [jobId, job] of Object.entries(workflow.jobs ?? {})) {
        if (envMentionsToken(job.env)) findings.push(`${file}:${jobId}: job-level env`);
      }
      for (const { jobId, step, index } of steps) {
        if (!mentionsToken(step)) continue;
        if (hostedCheckIn(step)) continue;
        findings.push(`${file}:${jobId}: step ${index + 1} (${step.name ?? 'unnamed'})`);
      }
    }

    expect(findings, 'a non-hosted schema step receives SUPABASE_ACCESS_TOKEN').toEqual([]);

    const trusted = workflows.find(({ file }) => file === 'schema-check-trusted.yml');
    if (!trusted) throw new Error('schema-check-trusted.yml must exist');

    const tokenSteps = trusted.steps.filter(({ step }) => mentionsToken(step));
    expect(tokenSteps).toHaveLength(2);
    expect(tokenSteps.map(({ step }) => hostedCheckIn(step)).sort()).toEqual(
      [...HOSTED_CHECKS].sort()
    );
  });

  it('serializes every workflow that can apply migrations under one group', () => {
    const appliers = workflows.filter(({ steps }) =>
      steps.some(({ step }) => (step.run ?? '').includes('scripts/apply-migrations.mjs'))
    );
    expect(appliers.map(({ file }) => file).sort()).toEqual([
      'apply-migrations-manual.yml',
      'supabase.yml',
    ]);

    // Concurrency groups are repository-wide, and two different names never
    // serialize each other. `apply-migrations-manual.yml` exists for the case
    // where `supabase.yml` is stuck, so with separate names they could apply
    // the same pending set at once — the applier is not a lock. A shared name
    // is the only thing that makes the two runs mutually exclusive.
    const groups = new Set(appliers.map(({ workflow }) => concurrencyOf(workflow).group));
    expect([...groups], 'two workflows can apply migrations concurrently').toHaveLength(1);
    expect([...groups][0]).toBe('supabase-migrations');

    for (const { file, workflow } of appliers) {
      expect(
        concurrencyOf(workflow)['cancel-in-progress'],
        `${file} must not cancel a migration apply mid-flight`
      ).toBe(false);
    }
  });

  it('runs delivery on the self-hosted pool with hosted exceptions for unsupported events', async () => {
    const customLabels = new Set(CUSTOM_SELF_HOSTED_LABELS.map((label) => label.toLowerCase()));
    const usedCustomLabels = new Set<string>();
    const findings: string[] = [];
    const admittedEvents = new Set(POOL_ADMITTED_EVENTS);

    for (const { file, workflow } of workflows) {
      const events = workflowEvents(workflow);
      const unadmitted = events.filter((event) => !admittedEvents.has(event));
      const exceptionIds = hostedExceptionJobsFor(file);
      const jobIds = Object.keys(workflow.jobs ?? {});
      if (events.length === 0) {
        findings.push(`${file}: no trigger events parsed`);
      } else if (unadmitted.length > 0) {
        if (jobIds.length === 0 || !jobIds.every((id) => exceptionIds.includes(id))) {
          findings.push(
            `${file}: trigger(s) ${unadmitted.join(', ')} are not admitted by the ghrunner pool`
          );
        }
      } else if (exceptionIds.length > 0) {
        findings.push(`${file}: hosted exception declared for events the pool admits`);
      }
    }

    for (const [file, jobIds] of Object.entries(HOSTED_EXCEPTION_JOBS)) {
      const loaded = workflows.find((entry) => entry.file === file);
      if (!loaded) {
        findings.push(`${file}: missing workflow`);
        continue;
      }
      const source = await Bun.file(`${WORKFLOW_DIR}/${file}`).text();
      expect(source, `${file} must document why it stays hosted`).toContain(
        'GitHub-hosted by exception'
      );
      for (const id of jobIds) {
        const job = loaded.workflow.jobs?.[id];
        if (!job) {
          findings.push(`${file}:${id}: missing hosted-exception job`);
          continue;
        }
        if (runnerLabels(job).join(',') !== 'ubuntu-latest') {
          findings.push(`${file}:${id}: hosted exception must use ubuntu-latest`);
        }
      }
    }

    for (const { file, workflow } of workflows) {
      for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
        if (hostedExceptionJobsFor(file).includes(id)) continue;

        if (file === 'runner-health.yml') {
          // Discovery and probes add optional pool labels through expressions;
          // their base selector must still be the self-hosted pool.
          if (!String(job['runs-on']).includes('self-hosted')) {
            findings.push(`${file}:${id}: must stay on the self-hosted pool`);
          }
          continue;
        }

        const labels = runnerLabels(job);
        if (labels.length === 0) {
          findings.push(`${file}:${id}: non-literal runs-on`);
          continue;
        }
        const lowered = labels.map((label) => label.toLowerCase());
        if (!lowered.includes('self-hosted') || !lowered.includes('linux')) {
          findings.push(`${file}:${id}: ${labels.join(', ')} is not a self-hosted Linux selector`);
        }
        for (const [index, label] of labels.entries()) {
          const key = lowered[index];
          if (BUILTIN_RUNNER_LABELS.has(key)) continue;
          if (!customLabels.has(key)) {
            findings.push(`${file}:${id}: undeclared custom label "${label}"`);
          } else {
            usedCustomLabels.add(key);
          }
        }
      }
    }
    expect(findings, 'a workflow has a hosted or undeclared runner label').toEqual([]);

    // Every reviewed custom label must be requested somewhere, so the allowlist
    // cannot rot into accepting labels no workflow measures any more.
    expect([...usedCustomLabels].sort()).toEqual([...customLabels].sort());

    const ci = workflows.find(({ file }) => file === 'ci.yml');
    if (!ci) throw new Error('ci.yml must exist');
    const ciJobs = ci.workflow.jobs ?? {};

    expect(
      runnerLabels(ciJobs.lint),
      'Lint & Types must exercise linux-arm64 on the ram-4g tier'
    ).toEqual(['self-hosted', 'Linux', 'ARM64', 'ram-4g']);
    for (const id of ['changes', 'security', 'schema-pr-checks', 'build-e2e']) {
      expect(runnerLabels(ciJobs[id]), `ci.yml:${id} must be a light pool job`).toEqual([
        'self-hosted',
        'Linux',
      ]);
    }
    for (const id of ['test', 'build', 'build-e2e-build', 'build-e2e-test']) {
      expect(runnerLabels(ciJobs[id]), `ci.yml:${id} must request the ram-4g tier`).toEqual([
        'self-hosted',
        'Linux',
        'ram-4g',
      ]);
    }

    // Every non-CI, non-exception job is a light pool job; a new heavy job needs
    // its measurement and this test updated together.
    for (const { file, workflow } of workflows) {
      if (file === 'ci.yml' || file === 'runner-health.yml') continue;
      for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
        if (hostedExceptionJobsFor(file).includes(id)) continue;
        expect(runnerLabels(job), `${file}:${id} must use the light pool selector`).toEqual([
          'self-hosted',
          'Linux',
        ]);
      }
    }

    // Pool runners are ephemeral: cache steps must stay skipped there.
    for (const { jobId, step } of ci.steps) {
      if (!String(step.uses ?? '').startsWith('actions/cache@')) continue;
      expect(step.if, `ci.yml:${jobId} cache ${step.name ?? ''} must be hosted-only`).toBe(
        "runner.environment == 'github-hosted'"
      );
    }

    // The pool image carries Chromium's shared libraries; apt installs are
    // neither needed nor possible for its unprivileged runner user.
    const install = ci.steps.find(({ step }) => step.name === 'Install Playwright browsers');
    expect(install?.step.run, 'Playwright must install Chromium from the installed CLI').toContain(
      'node_modules/@playwright/test/cli.js install chromium'
    );
    expect(install?.step.run, 'Playwright must not call --with-deps on the pool').not.toContain(
      '--with-deps'
    );
  });

  it('gates ICE pipeline freshness in the watchdog, not the migration delivery job', () => {
    // Per step, not over the joined file: a joined string would pass if one
    // step used each flag, and it pins line layout rather than the invocation.
    const healthRunsOf = (file: string): string[] => {
      const loaded = workflows.find((entry) => entry.file === file);
      if (!loaded) throw new Error(`${file} must exist`);
      return loaded.steps
        .map(({ step }) => step.run ?? '')
        .filter((run) => run.includes('check-ice-scan-health.mjs'));
    };

    // The delivery job ships the schedule. Freshness depends on production
    // answering the scheduled HTTP call, so gating on it there would leave
    // `Migration History` (a `workflow_run` on a successful Supabase run)
    // unrun for every migration while production is blocked. The manual
    // applier is the same repair path and must not be red for that outage.
    for (const file of ['supabase.yml', 'apply-migrations-manual.yml']) {
      const runs = healthRunsOf(file);
      expect(runs, `${file} must report the health once`).toHaveLength(1);
      expect(runs[0], `${file} must not gate on pipeline freshness`).toContain('--install-only');
      expect(runs[0], `${file} must not gate on pipeline freshness`).not.toContain(
        '--require-runs'
      );
    }

    // The gate moved rather than disappeared: the 20-minute watchdog still
    // fails on freshness with the explicit crawl and discovery windows.
    const watchdog = healthRunsOf('ice-scan-watchdog.yml');
    expect(watchdog).toHaveLength(1);
    expect(watchdog[0]).toContain('--require-runs');
    expect(watchdog[0]).toContain('--crawl-age-min 45');
    expect(watchdog[0]).toContain('--discovery-age-min 60');
  });

  it('hands stale generated types to the owner as an artifact', () => {
    for (const file of ['supabase.yml', 'supabase-type-freshness.yml']) {
      const loaded = workflows.find((entry) => entry.file === file);
      if (!loaded) throw new Error(`${file} must exist`);

      // A runner cannot push the fix, so the failure must carry the exact
      // generated bytes; otherwise remediation needs the Management API token
      // the check just said was missing.
      const check = loaded.steps.find(({ step }) =>
        (step.run ?? '').includes('check-supabase-types.mjs')
      );
      expect(check?.step.env?.GENERATED_TYPES_OUT, `${file} must ask for the file`).toBeTruthy();

      const upload = loaded.steps.find(
        ({ step }) => step.name === 'Upload the freshly generated types when they are stale'
      );
      expect(upload, `${file} must upload the generated file`).toBeDefined();
      expect(upload?.step.if, `${file} must upload only on failure`).toBe('failure()');
      expect(upload?.step.with?.name).toBe('supabase-types-generated');
    }
  });

  it('keeps current runner docs aligned with the self-hosted pool topology', async () => {
    const retired = /\b(?:frontend-runner|backend-runner)\b/;
    for (const file of [
      'README.md',
      'AGENTS.md',
      'docs/DELIVERABLES_SUMMARY.md',
      'docs/ci-separation-plan.md',
    ]) {
      const text = await Bun.file(`${ROOT}/${file}`).text();
      expect(text, `${file} still names a retired runner label`).not.toMatch(retired);
    }

    const runnerLine = (await Bun.file(`${ROOT}/README.md`).text())
      .split('\n')
      .find((line) => line.includes('**Runner**'));
    expect(runnerLine, 'README.md must have a Runner bullet').toBeTruthy();
    expect(runnerLine).toContain('self-hosted');
    expect(runnerLine, 'README.md must name the ram-4g tier').toContain('ram-4g');
    expect(runnerLine, 'README.md must name the hosted event exceptions').toContain(
      'schema-check-trusted.yml'
    );
    expect(runnerLine, 'README.md still advertises the retired hosted ARM64 image').not.toContain(
      'ubuntu-24.04-arm'
    );

    const runnersDoc = await Bun.file(`${ROOT}/docs/ci-runners.md`).text();
    expect(runnersDoc, 'docs/ci-runners.md must describe the pool selector').toContain(
      '[self-hosted, Linux, ram-4g]'
    );
    expect(runnersDoc, 'docs/ci-runners.md still says delivery is hosted-only').not.toMatch(
      /Every delivery workflow runs on GitHub-hosted/
    );
    expect(runnersDoc, 'docs/ci-runners.md must name the actionlint label allowlist').toContain(
      'CUSTOM_SELF_HOSTED_LABELS'
    );

    const agents = await Bun.file(`${ROOT}/AGENTS.md`).text();
    expect(agents, 'AGENTS.md must describe the self-hosted pool').toContain(
      'self-hosted ghrunner pool'
    );
    expect(agents, 'AGENTS.md still claims the fleet has zero runners').not.toContain(
      'zero registered runners'
    );
  });
});
