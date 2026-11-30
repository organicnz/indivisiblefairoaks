#!/usr/bin/env bun
/**
 * The E2E shard count has four owners and must have one value.
 *
 * `SHARD_COUNT` in `e2e/shards.ts` is the source of truth, but the workflow
 * repeats the number three more times: the matrix that schedules the jobs, the
 * `SHARD_COUNT` env var the step prints, and the `/4` in the job name that
 * branch protection and humans read. Bumping the constant without the matrix
 * is a silent loss — the new group is declared, its cost is measured, and no
 * job ever runs it, while the run still shows four completed shards.
 *
 * `assertCostModel()` cannot see the workflow, so this is the static half.
 * It runs in pre-commit when either file is staged and in the Lint job, where
 * the other workflow guards already live.
 */
import { SHARD_COUNT } from '../e2e/shards.ts';

// An optional path makes the guard testable against a mutated copy, and lets a
// contributor check a workflow before it is the one in the tree.
const WORKFLOW = Bun.argv[2] ?? '.github/workflows/ci.yml';

const workflow = Bun.YAML.parse(await Bun.file(WORKFLOW).text());
const job = workflow?.jobs?.['build-e2e-test'];
const wanted = Array.from({ length: SHARD_COUNT }, (_, index) => index + 1);
const problems = [];

const matrix = job?.strategy?.matrix?.shard;
if (
  !Array.isArray(matrix) ||
  matrix.length !== wanted.length ||
  matrix.some((value, index) => value !== wanted[index])
) {
  problems.push(`matrix.shard is ${JSON.stringify(matrix)}, expected ${JSON.stringify(wanted)}`);
}

const declared = job?.env?.SHARD_COUNT;
if (declared !== String(SHARD_COUNT)) {
  problems.push(`env SHARD_COUNT is ${JSON.stringify(declared)}, expected "${SHARD_COUNT}"`);
}

const name = String(job?.name ?? '');
if (!name.includes(`/${SHARD_COUNT})`)) {
  problems.push(`job name ${JSON.stringify(name)} does not end in "/${SHARD_COUNT})"`);
}

if (problems.length > 0) {
  console.error('✖ E2E shard count contract is broken — a declared group would never run:');
  for (const problem of problems) console.error(`   ${problem}`);
  console.error('   e2e/shards.ts declares the count; the workflow must agree with it.');
  process.exit(1);
}

console.log(
  `✔ E2E shard count contract: ${SHARD_COUNT} groups across shards.ts, matrix, env and job name`
);
