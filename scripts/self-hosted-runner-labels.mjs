/**
 * Self-hosted runner policy shared by the semantic gate and the wiring test.
 *
 * `POOL_ADMITTED_EVENTS` is the ghrunner pool's admission list; a workflow
 * triggered by anything else must keep its jobs on GitHub-hosted runners.
 * `HOSTED_EXCEPTION_JOBS` names those jobs, and `ci-gate-wiring.test.ts` fails
 * if a workflow uses a non-admitted trigger without an exception or declares
 * an exception for an admitted trigger.
 *
 * Custom self-hosted runner labels requested by this repository's workflows.
 *
 * The ghrunner pool derives resource-class labels (`ram-Ng`) at admission time
 * from each host's live headroom. actionlint cannot know those labels, so the
 * semantic gate passes them via a temporary config generated from this list
 * (see `scripts/check-actions-semantics.mjs`). Only labels actually requested
 * by a workflow belong here: a typo must still fail the gate, and every entry
 * is a reviewed change. `ci-gate-wiring.test.ts` fails if a workflow requests a
 * custom label that is missing from this list, or if an entry is unused.
 *
 * `ram-4g` is the heavy-job memory tier carried by the 24 GiB ARM64
 * `pool-backend` host. See `docs/ci-runners.md` for the per-job measurements.
 */
export const CUSTOM_SELF_HOSTED_LABELS = Object.freeze(['ram-4g']);

/** GitHub Actions events the ghrunner pool admits for this repository. */
export const POOL_ADMITTED_EVENTS = Object.freeze([
  'push',
  'schedule',
  'workflow_dispatch',
  'repository_dispatch',
  'pull_request',
  'merge_group',
]);

/**
 * Jobs kept on GitHub-hosted runners because the pool does not admit their
 * workflow's trigger event (or, for a fork PR, would reject the run).
 */
export const HOSTED_EXCEPTION_JOBS = Object.freeze({
  'auto-assign-issues.yml': Object.freeze(['auto-assign']),
  'schema-check-trusted.yml': Object.freeze(['schema-pr', 'schema']),
});

/**
 * Render the temporary actionlint config that declares the reviewed custom
 * labels. The repository still refuses a committed actionlint config; this
 * text lives only in the gate's disposable run directory.
 */
export function actionlintConfigText() {
  for (const label of CUSTOM_SELF_HOSTED_LABELS) {
    if (!/^[A-Za-z0-9_.-]+$/.test(label)) {
      throw new Error(`Invalid self-hosted runner label: ${JSON.stringify(label)}`);
    }
  }
  return [
    'self-hosted-runner:',
    '  labels:',
    ...CUSTOM_SELF_HOSTED_LABELS.map((label) => `    - ${label}`),
    '',
  ].join('\n');
}
