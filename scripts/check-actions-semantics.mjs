#!/usr/bin/env bun
/**
 * GitHub Actions semantic lint — pinned actionlint, no marketplace action.
 *
 * `scripts/hooks/workflow-yaml.mjs` proves every workflow parses and every
 * `uses:` is SHA-pinned. zizmor proves a workflow cannot be made to execute
 * text a pull request controls. Neither resolves the workflow as a workflow:
 * a `needs:` naming a job that does not exist, a `steps.<id>` naming no step,
 * an unknown runner label, a bad event filter and a malformed expression all
 * pass both checks and fail only when GitHub tries to run the file. That is
 * worst for the scheduled and ops workflows nobody is watching.
 *
 * actionlint answers those questions. It is the same binary Trunk runs for the
 * editor, but CI did not run it, so a semantic error could merge green. This
 * gate makes the CI verdict and the editor verdict the same one.
 *
 * Shellcheck is disabled (`-shellcheck=`). The shell bodies are already covered
 * by zizmor's template-injection rule, and every remaining shellcheck finding
 * on this tree is style-level. Leaving the integration on would also make the
 * verdict depend on whether the runner image happens to ship shellcheck — the
 * environment-dependent gate this repository keeps removing.
 *
 * The binary is downloaded from actionlint's own GitHub release and checked
 * against a SHA-256 pinned here by the shared `pinned-release-binary.mjs`
 * provisioner, so the gate needs no Python toolchain, no container and no
 * third-party action. Bumping `ACTIONLINT_VERSION` means replacing all four
 * digests in the same commit.
 *
 * Only an executable extracted from the digest-verified archive **in this run**
 * is executed. The tarball may be cached and is re-hashed on every use, but the
 * binary lives in a fresh `mkdtemp` directory and is deleted afterwards. A
 * cached executable is never trusted: one that merely printed the right
 * version would otherwise let the gate report a clean lint it never ran.
 *
 * actionlint has no inline suppression: its only suppression mechanism is a
 * config file, which can ignore findings across every workflow without ever
 * appearing in the workflow diff. The gate therefore refuses a repository-level
 * config. It does write a temporary `-config-file` from the reviewed
 * `CUSTOM_SELF_HOSTED_LABELS` list in `scripts/self-hosted-runner-labels.mjs`:
 * the ghrunner pool's `ram-4g` memory class is not a label actionlint knows,
 * and declaring only that label lets jobs request it literally without
 * accepting any other custom label or suppressing a finding. Adding a label is
 * a reviewed change to that list and its usage test, not a linter config.
 *
 * Usage:
 *   bun scripts/check-actions-semantics.mjs
 *   bun run check:actions
 *   bun scripts/check-actions-semantics.mjs path/to/workflow-dir   # test fixture
 */

import { existsSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { provisionPinnedBinary, resolvePinnedRelease } from './pinned-release-binary.mjs';
import { actionlintConfigText } from './self-hosted-runner-labels.mjs';

const ACTIONLINT_VERSION = '1.7.12';
const RELEASE_BASE = `https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}`;

/**
 * Release assets and their SHA-256. actionlint publishes a checksum file with
 * its release, but the digest still lives here: the gate must verify against a
 * value reviewed in this repository, not one fetched beside the artifact.
 */
const ASSET_SUFFIXES = {
  'darwin-arm64': {
    suffix: 'darwin_arm64',
    sha256: 'aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f',
  },
  'darwin-x64': {
    suffix: 'darwin_amd64',
    sha256: '5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644',
  },
  'linux-arm64': {
    suffix: 'linux_arm64',
    sha256: '325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6',
  },
  'linux-x64': {
    suffix: 'linux_amd64',
    sha256: '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8',
  },
};

const ASSETS = Object.fromEntries(
  Object.entries(ASSET_SUFFIXES).map(([name, { suffix, sha256 }]) => [
    name,
    { asset: `actionlint_${ACTIONLINT_VERSION}_${suffix}.tar.gz`, sha256 },
  ])
);

const platform = `${process.platform}-${process.arch}`;
let release;
try {
  release = resolvePinnedRelease({
    tool: 'actionlint',
    version: ACTIONLINT_VERSION,
    assets: ASSETS,
    platform,
  });
} catch (error) {
  console.error(`✖  ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

const repoRoot = join(import.meta.dir, '..');
const args = process.argv.slice(2);
const selfTest = args.includes('--self-test');
const requestedDir = args.find((arg) => !arg.startsWith('--'));
const workflowDir = requestedDir
  ? resolve(repoRoot, requestedDir)
  : join(repoRoot, '.github/workflows');

/** actionlint's repository-level config paths, in its documented order. */
const CONFIG_PATHS = [
  '.github/actionlint.yml',
  '.github/actionlint.yaml',
  'actionlint.yml',
  'actionlint.yaml',
];

/**
 * actionlint has no inline suppression, so a config is its only way to hide a
 * finding — across every workflow at once, without ever appearing in the
 * workflow diff. Refuse it; fix the workflow. Custom labels belong in the
 * reviewed `CUSTOM_SELF_HOSTED_LABELS` allowlist, never in a committed config.
 */
function assertNoConfig() {
  const found = CONFIG_PATHS.filter((path) => existsSync(join(repoRoot, path)));
  if (found.length > 0) {
    throw new Error(
      `actionlint config files are not used: ${found.join(', ')}. ` +
        'Fix the workflow instead of configuring the linter.'
    );
  }
}

async function workflowPaths() {
  const files = [];
  for await (const file of new Bun.Glob('*.{yml,yaml}').scan({ cwd: workflowDir })) {
    files.push(file);
  }
  files.sort();
  if (files.length === 0) {
    throw new Error(`No workflow YAML found under ${workflowDir}.`);
  }
  return files.map((file) => relative(repoRoot, join(workflowDir, file)));
}

try {
  assertNoConfig();
} catch (error) {
  console.error(`✖  ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

let paths = [];
if (!selfTest) {
  try {
    paths = await workflowPaths();
  } catch (error) {
    console.error(`✖  ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

let provisioned;
try {
  provisioned = await provisionPinnedBinary({
    tool: 'actionlint',
    version: ACTIONLINT_VERSION,
    release,
    platform,
    releaseBase: RELEASE_BASE,
    binaryName: 'actionlint',
    probeArgs: ['-version'],
    parseVersion: (output) => (output.split('\n')[0] ?? '').trim(),
    expectedVersion: ACTIONLINT_VERSION,
  });
} catch (error) {
  console.error(
    `✖  Could not provision actionlint: ${error instanceof Error ? error.message : error}`
  );
  process.exit(1);
}
const { binary, runRoot } = provisioned;

let exitCode = 1;
try {
  const configPath = join(runRoot, 'actionlint.yaml');
  await Bun.write(configPath, actionlintConfigText());

  if (selfTest) {
    /*
     * The clean run proves the gate accepts this tree; this proves it can still
     * reject one. Without a known-bad fixture, a regression that made the
     * script exit 0 unconditionally would leave every real workflow green and
     * the self-test would not notice.
     */
    const fixture = 'scripts/__tests__/fixtures/actionlint/invalid-workflow.yml';
    const bad = Bun.spawnSync({
      cmd: [binary, '-no-color', '-shellcheck=', '-config-file', configPath, fixture],
      cwd: repoRoot,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const output = `${bad.stdout}${bad.stderr}`;
    const expected = ['[job-needs]', '[runner-label]', '[expression]'];
    const missing = expected.filter((code) => !output.includes(code));
    if (bad.exitCode !== 1) {
      console.error(
        `✖  Self-test expected actionlint to exit 1 on ${fixture}, but it exited ${bad.exitCode}.`
      );
      if (output.trim()) console.error(output.trim());
    } else if (missing.length > 0) {
      console.error(
        `✖  Self-test expected ${missing.join(', ')} from ${fixture}; output was:\n${output.trim()}`
      );
    } else {
      // The allowlist config must also accept a literal pool label; without
      // this direction, dropping `-config-file` would only fail on the real
      // workflow run, not in the self-test.
      const cleanFixture = 'scripts/__tests__/fixtures/actionlint/custom-label-workflow.yml';
      const good = Bun.spawnSync({
        cmd: [binary, '-no-color', '-shellcheck=', '-config-file', configPath, cleanFixture],
        cwd: repoRoot,
        stdout: 'pipe',
        stderr: 'pipe',
      });
      const cleanOutput = `${good.stdout}${good.stderr}`;
      if (good.exitCode !== 0) {
        console.error(
          `✖  Self-test expected actionlint to accept ${cleanFixture} with the ` +
            `reviewed custom-label config, but it exited ${good.exitCode}.`
        );
        if (cleanOutput.trim()) console.error(cleanOutput.trim());
      } else {
        console.log(
          '✔  Workflow semantics self-test: actionlint rejected the known-bad ' +
            'fixture (job-needs, runner-label, expression) and accepted the ' +
            'reviewed ram-4g pool label.'
        );
        exitCode = 0;
      }
    }
  } else {
    const result = Bun.spawnSync({
      cmd: [binary, '-no-color', '-shellcheck=', '-config-file', configPath, ...paths],
      cwd: repoRoot,
      stdout: 'inherit',
      stderr: 'inherit',
    });
    exitCode = result.exitCode ?? 1;
    if (exitCode === 1) {
      console.error(
        '\n✖  actionlint found semantic errors in .github/workflows. Fix them; a\n' +
          '   workflow that cannot resolve its jobs, steps or labels will only fail\n' +
          '   when GitHub runs it.'
      );
    } else if (exitCode === 0) {
      console.log(
        `✔  Workflow semantics: actionlint ${ACTIONLINT_VERSION} clean ` +
          `(${paths.length} workflows, ${platform}).`
      );
    } else {
      console.error(`✖  actionlint exited ${exitCode} without producing a verdict.`);
    }
  }
} finally {
  // The binary is disposable. Leave nothing executable behind that a later run
  // could be tricked into trusting.
  rmSync(runRoot, { recursive: true, force: true });
}

process.exit(exitCode);
