// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkWorkflowHygiene, triggersOf } from '../../../scripts/check-workflow-hygiene.mjs';

/**
 * The gate exists because three workflow properties are invisible in a green
 * run: a missing job timeout (GitHub then allows six hours), a missing
 * top-level `permissions:` (the token scope comes from a settings page), and a
 * missing `concurrency:` on a clock- or click-triggered workflow (two runs can
 * execute at once). These tests pin each rule and the negative that keeps the
 * concurrency rule from being a blanket requirement.
 */

const file = '.github/workflows/example.yml';

const workflow = (overrides: Record<string, unknown> = {}) => ({
  name: 'Example',
  on: { push: { branches: ['main'] } },
  permissions: { contents: 'read' },
  jobs: { lint: { 'timeout-minutes': 10 } },
  ...overrides,
});

/**
 * A `${{ … }}` expression, spelled without the adjacent `${` characters so the
 * lint rule that flags template placeholders in ordinary strings stays quiet
 * on the fixture. The gate has to reject this shape: an expression is a bound
 * it cannot evaluate, and one it cannot evaluate is one it cannot check.
 */
const EXPRESSION = `$${'{{ inputs.bound }}'}`;

const find = (doc: unknown) =>
  checkWorkflowHygiene([{ file, doc: doc as Record<string, unknown> }]);

describe('triggersOf', () => {
  it('reads the mapping, list and string forms', () => {
    expect(triggersOf({ on: { schedule: [{ cron: '17 5 * * *' }] } })).toEqual(['schedule']);
    expect(triggersOf({ on: ['push', 'workflow_dispatch'] })).toEqual([
      'push',
      'workflow_dispatch',
    ]);
    expect(triggersOf({ on: 'push' })).toEqual(['push']);
  });

  it('returns nothing when the workflow has no triggers', () => {
    expect(triggersOf({})).toEqual([]);
    expect(triggersOf({ on: null })).toEqual([]);
  });
});

describe('checkWorkflowHygiene', () => {
  it('passes a bounded workflow with a declared token scope', () => {
    expect(find(workflow())).toEqual([]);
  });

  it('accepts an empty permissions map, which is the tightest grant', () => {
    expect(find(workflow({ permissions: {} }))).toEqual([]);
  });

  it('accepts a quoted timeout, because it is still a literal bound', () => {
    expect(find(workflow({ jobs: { lint: { 'timeout-minutes': '10' } } }))).toEqual([]);
  });

  it('names the file and the job when a timeout is missing', () => {
    const problems = find(workflow({ jobs: { 'auto-assign': { 'runs-on': 'ubuntu-latest' } } }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(file);
    expect(problems[0]).toContain('`auto-assign`');
    expect(problems[0]).toContain('360');
  });

  it('rejects 360, because it is the default the key is meant to replace', () => {
    const problems = find(workflow({ jobs: { lint: { 'timeout-minutes': 360 } } }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('`lint`');
    expect(problems[0]).toContain('360');
  });

  it('exempts a job that calls a reusable workflow, which cannot declare a timeout', () => {
    // GitHub's keyword list for a `uses:` job has no `timeout-minutes`, so
    // asking for one would be a finding with no valid fix. The called workflow
    // owns its jobs and their bounds.
    expect(
      find(workflow({ jobs: { build: { uses: 'org/repo/.github/workflows/build.yml@main' } } }))
    ).toEqual([]);
  });

  it('rejects a bound the gate cannot evaluate', () => {
    const problems = find(workflow({ jobs: { lint: { 'timeout-minutes': EXPRESSION } } }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('literal whole number of minutes');
  });

  it('rejects a zero or negative bound', () => {
    expect(find(workflow({ jobs: { lint: { 'timeout-minutes': 0 } } }))).toHaveLength(1);
    expect(find(workflow({ jobs: { lint: { 'timeout-minutes': -5 } } }))).toHaveLength(1);
  });

  it('flags a workflow with no top-level permissions, even when every job is bounded', () => {
    const problems = find({
      name: 'Example',
      on: { push: { branches: ['main'] } },
      jobs: { lint: { 'timeout-minutes': 10 } },
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('top-level `permissions:`');
    expect(problems[0]).toContain('permissions: {}');
  });

  it('rejects a bare permissions key, which grants nothing while reading as a declaration', () => {
    const problems = find(workflow({ permissions: null }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('permissions: null');
  });

  it('rejects a scope whose level is not read, write or none', () => {
    expect(find(workflow({ permissions: { contents: null } }))).toHaveLength(1);
    expect(find(workflow({ permissions: { contents: 'read', issues: 'write' } }))).toEqual([]);
  });

  it('accepts the two GitHub literal scopes and rejects anything else', () => {
    expect(find(workflow({ permissions: 'read-all' }))).toEqual([]);
    expect(find(workflow({ permissions: 'write-all' }))).toEqual([]);
    expect(find(workflow({ permissions: [] }))).toHaveLength(1);
    expect(find(workflow({ permissions: 'none' }))).toHaveLength(1);
  });

  it('flags a scheduled workflow with no concurrency group', () => {
    const problems = find(
      workflow({
        on: { schedule: [{ cron: '17 5 * * *' }] },
        jobs: { freshness: { 'timeout-minutes': 10 } },
      })
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('triggered by schedule');
    expect(problems[0]).toContain('`concurrency:`');
  });

  it('flags a manually dispatched workflow with no concurrency group', () => {
    const problems = find(workflow({ on: { workflow_dispatch: null } }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('workflow_dispatch');
  });

  it('passes a scheduled workflow that declares a group', () => {
    expect(
      find(
        workflow({
          on: { schedule: [{ cron: '17 5 * * *' }] },
          concurrency: { group: 'freshness', 'cancel-in-progress': false },
        })
      )
    ).toEqual([]);
  });

  it('does not require concurrency on an event-driven workflow', () => {
    // An `issues:` handler runs once per issue. A shared group would cancel one
    // assignment so another could run, so the rule must not be blanket.
    expect(find(workflow({ on: { issues: { types: ['opened'] } } }))).toEqual([]);
  });

  it('does not let a job-level concurrency group satisfy the workflow rule', () => {
    // The group has to cover the whole workflow: a job-level one says nothing
    // about the other jobs, while a reader skimming the job would think the
    // workflow was serialized.
    const problems = find(
      workflow({
        on: { workflow_dispatch: null },
        jobs: {
          apply: {
            'timeout-minutes': 10,
            concurrency: { group: 'apply', 'cancel-in-progress': false },
          },
        },
      })
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('no `concurrency:` group');
  });

  it('reports a workflow it cannot read rather than calling it clean', () => {
    expect(find(null)).toHaveLength(1);
    expect(find(null)[0]).toContain('not a YAML mapping');
    expect(find([])).toHaveLength(1);
  });

  it('reports a job that is not a mapping', () => {
    const problems = find(workflow({ jobs: { lint: 'not-a-job' } }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('`lint` is not a mapping');
  });

  it('reports every finding in one pass instead of stopping at the first', () => {
    const problems = find({
      on: { schedule: [{ cron: '0 0 * * *' }] },
      jobs: { a: {}, b: { 'timeout-minutes': 360 } },
    });
    // no permissions, no concurrency, and two unbounded jobs
    expect(problems).toHaveLength(4);
  });
});
