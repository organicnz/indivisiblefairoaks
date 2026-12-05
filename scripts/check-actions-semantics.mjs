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
 * against a SHA-256 pinned here, so the gate needs no Python toolchain, no
 * container and no third-party action. Bumping `ACTIONLINT_VERSION` means
 * replacing all four digests in the same commit.
 *
 * Only an executable extracted from the digest-verified archive **in this run**
 * is executed. The tarball may be cached and is re-hashed on every use, but the
 * binary lives in a fresh `mkdtemp` directory and is deleted afterwards. A
 * cached executable is never trusted: one that merely printed the right
 * version would otherwise let the gate report a clean lint it never ran.
 *
 * A repository `actionlint.yaml` could ignore findings for every workflow at
 * once, so the gate refuses to run when one exists. Suppressions belong in the
 * reviewed workflow diff, not in a config file the diff never mentions.
 *
 * Usage:
 *   bun scripts/check-actions-semantics.mjs
 *   bun run check:actions
 *   bun scripts/check-actions-semantics.mjs path/to/workflow-dir   # test fixture
 */

import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const ACTIONLINT_VERSION = '1.7.12';
const RELEASE_BASE = `https://github.com/rhysd/actionlint/releases/download/v${ACTIONLINT_VERSION}`;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const DOWNLOAD_ATTEMPTS = 3;

/**
 * Release assets and their SHA-256. actionlint publishes a checksum file with
 * its release, but the digest still lives here: the gate must verify against a
 * value reviewed in this repository, not one fetched beside the artifact.
 */
const ASSETS = {
  'darwin-arm64': {
    asset: 'actionlint_1.7.12_darwin_arm64.tar.gz',
    sha256: 'aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f',
  },
  'darwin-x64': {
    asset: 'actionlint_1.7.12_darwin_amd64.tar.gz',
    sha256: '5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644',
  },
  'linux-arm64': {
    asset: 'actionlint_1.7.12_linux_arm64.tar.gz',
    sha256: '325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6',
  },
  'linux-x64': {
    asset: 'actionlint_1.7.12_linux_amd64.tar.gz',
    sha256: '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8',
  },
};

const platform = `${process.platform}-${process.arch}`;
const release = ASSETS[platform];
if (!release) {
  console.error(
    `✖  No actionlint ${ACTIONLINT_VERSION} release for ${platform}. ` +
      'Supported: darwin-arm64, darwin-x64, linux-arm64, linux-x64.'
  );
  process.exit(1);
}

const repoRoot = join(import.meta.dir, '..');
const tarballDir = join(tmpdir(), 'actionlint', ACTIONLINT_VERSION);
const tarballPath = join(tarballDir, release.asset);
const requestedDir = process.argv[2];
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
 * A config can ignore findings across every workflow at once, and a file that
 * exists while the gate ignores it is a trap for the next reader. Refuse it
 * outright; a deliberate finding is suppressed inline in the workflow.
 */
function assertInlineOnly() {
  const found = CONFIG_PATHS.filter((path) => existsSync(join(repoRoot, path)));
  if (found.length > 0) {
    throw new Error(
      `actionlint config files are not used: ${found.join(', ')}. ` +
        'Fix the workflow instead of configuring the linter.'
    );
  }
}

async function sha256(path) {
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(await Bun.file(path).arrayBuffer());
  return hasher.digest('hex');
}

async function download() {
  const url = `${RELEASE_BASE}/${release.asset}`;
  for (let attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt += 1) {
    const partial = `${tarballPath}.part`;
    try {
      console.log(
        `↓  actionlint ${ACTIONLINT_VERSION} (${release.asset}, attempt ${attempt}/${DOWNLOAD_ATTEMPTS})`
      );
      const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await Bun.write(partial, response);
      renameSync(partial, tarballPath);
      return;
    } catch (error) {
      rmSync(partial, { force: true });
      if (attempt === DOWNLOAD_ATTEMPTS) throw error;
      console.log(`… download failed (${error instanceof Error ? error.message : error}); retrying`);
      await Bun.sleep(attempt * 1000);
    }
  }
}

async function ensureTarball() {
  mkdirSync(tarballDir, { recursive: true });
  if (existsSync(tarballPath) && (await sha256(tarballPath)) === release.sha256) {
    return tarballPath;
  }
  // A cached archive that does not match the pin is deleted, not used. The
  // next download is verified again before anything is extracted from it.
  rmSync(tarballPath, { force: true });
  await download();

  const digest = await sha256(tarballPath);
  if (digest !== release.sha256) {
    rmSync(tarballPath, { force: true });
    throw new Error(
      `actionlint ${ACTIONLINT_VERSION} archive failed its digest check: ` +
        `expected ${release.sha256}, got ${digest}. Refusing to run it.`
    );
  }
  return tarballPath;
}

function extract(runRoot) {
  const result = Bun.spawnSync({
    cmd: ['tar', '-xzf', tarballPath, '-C', runRoot],
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (result.exitCode !== 0) {
    throw new Error(`tar -xzf ${tarballPath} exited ${result.exitCode}`);
  }
  const binary = join(runRoot, 'actionlint');
  if (!existsSync(binary)) {
    throw new Error(`The ${release.asset} archive did not contain an actionlint binary.`);
  }
  chmodSync(binary, 0o755);

  const probe = Bun.spawnSync({
    cmd: [binary, '-version'],
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const version =
    probe.exitCode === 0 ? (probe.stdout.toString().split('\n')[0] ?? '').trim() : null;
  if (version !== ACTIONLINT_VERSION) {
    throw new Error(
      `Expected actionlint ${ACTIONLINT_VERSION}, but the binary reports ${version ?? 'nothing'}.`
    );
  }
  return binary;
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
  assertInlineOnly();
} catch (error) {
  console.error(`✖  ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

let paths;
try {
  paths = await workflowPaths();
} catch (error) {
  console.error(`✖  ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

let runRoot;
let binary;
try {
  await ensureTarball();
  runRoot = mkdtempSync(join(tmpdir(), 'actionlint-run-'));
  binary = extract(runRoot);
} catch (error) {
  if (runRoot) rmSync(runRoot, { recursive: true, force: true });
  console.error(
    `✖  Could not provision actionlint: ${error instanceof Error ? error.message : error}`
  );
  process.exit(1);
}

let result;
try {
  result = Bun.spawnSync({
    cmd: [binary, '-no-color', '-shellcheck=', ...paths],
    cwd: repoRoot,
    stdout: 'inherit',
    stderr: 'inherit',
  });
} finally {
  // The binary is disposable. Leave nothing executable behind that a later run
  // could be tricked into trusting.
  rmSync(runRoot, { recursive: true, force: true });
}

if (result.exitCode === 1) {
  console.error(
    '\n✖  actionlint found semantic errors in .github/workflows. Fix them; a\n' +
      '   workflow that cannot resolve its jobs, steps or labels will only fail\n' +
      '   when GitHub runs it.'
  );
} else if (result.exitCode === 0) {
  console.log(
    `✔  Workflow semantics: actionlint ${ACTIONLINT_VERSION} clean ` +
      `(${paths.length} workflows, ${platform}).`
  );
} else {
  console.error(`✖  actionlint exited ${result.exitCode} without producing a verdict.`);
}

process.exit(result.exitCode ?? 1);
