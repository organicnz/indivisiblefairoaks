// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  parseRequiredChecks,
  verifyRequiredChecks,
} from '../../../scripts/check-required-checks.mjs';

/**
 * The verifier is the only thing standing between a job rename and a
 * branch-protection plan that names a check GitHub never reports. These tests
 * pin the two directions that matter: a matching name passes, and a drifted
 * name fails with both names in the message so a reader can see what changed.
 */

const DOC = [
  '# CI separation plan',
  '',
  '### When those checks are green on `main`, enable with exactly:',
  '',
  '- `Lint & Types` (`ci.yml` → `lint`)',
  '- `Tests & Coverage` (`ci.yml` → `test`)',
  '',
  '**Not** `Next.js Build` — see §3.',
].join('\n');

const workflow = (jobs: Record<string, { name?: string }>) => ({ jobs });

describe('parseRequiredChecks', () => {
  it('reads the documented entries with their line numbers', () => {
    const { entries, error } = parseRequiredChecks(DOC);
    expect(error).toBeNull();
    expect(entries).toEqual([
      { name: 'Lint & Types', file: 'ci.yml', jobId: 'lint', line: 5 },
      { name: 'Tests & Coverage', file: 'ci.yml', jobId: 'test', line: 6 },
    ]);
  });

  it('fails on a list item it cannot read instead of skipping it', () => {
    const drifted = DOC.replace('(`ci.yml` → `lint`)', '(`ci.yml` - `lint`)');
    const { entries, error } = parseRequiredChecks(drifted);
    expect(entries).toEqual([]);
    expect(error).toContain('docs/ci-separation-plan.md:5');
    expect(error).toContain('`workflow.yml` → `job-id`');
  });

  it('fails when the heading that anchors the list is gone', () => {
    const { error } = parseRequiredChecks('# Plan\n\n- `Lint & Types` (`ci.yml` → `lint`)');
    expect(error).toContain('could not find the "enable with exactly" heading');
  });
});

describe('verifyRequiredChecks', () => {
  const { entries } = parseRequiredChecks(DOC);
  const workflows = new Map([
    [
      'ci.yml',
      workflow({
        lint: { name: 'Lint & Types' },
        test: { name: 'Tests & Coverage' },
      }),
    ],
  ]);

  it('passes when every documented name is a job name', () => {
    expect(verifyRequiredChecks(entries, workflows)).toEqual([]);
  });

  it('falls back to the job id when a job has no name, as GitHub does', () => {
    const bare = new Map([['ci.yml', workflow({ lint: {}, test: { name: 'Tests & Coverage' } })]]);
    const problems = verifyRequiredChecks(entries, bare);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('is named "lint"');
    expect(problems[0]).toContain('requires "Lint & Types"');
  });

  it('names both the documented check and the renamed job', () => {
    const renamed = new Map([
      [
        'ci.yml',
        workflow({
          lint: { name: 'Lint, types and audit' },
          test: { name: 'Tests & Coverage' },
        }),
      ],
    ]);
    const problems = verifyRequiredChecks(entries, renamed);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('docs/ci-separation-plan.md:5');
    expect(problems[0]).toContain('requires "Lint & Types"');
    expect(problems[0]).toContain('is named "Lint, types and audit"');
    expect(problems[0]).toContain('`lint`');
  });

  it('reports a job id that no longer exists', () => {
    const missing = new Map([['ci.yml', workflow({ test: { name: 'Tests & Coverage' } })]]);
    const problems = verifyRequiredChecks(entries, missing);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('job id does not exist');
    expect(problems[0]).toContain('`lint`');
  });

  it('reports a workflow the document names but the repository does not have', () => {
    const problems = verifyRequiredChecks(entries, new Map([['ci.yml', null]]));
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('.github/workflows/ci.yml, which does not exist');
  });
});
