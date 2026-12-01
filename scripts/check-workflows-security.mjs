#!/usr/bin/env bun
/**
 * GitHub Actions security audit — pinned zizmor, no Python, no marketplace
 * action.
 *
 * zizmor is the static analyser for GitHub Actions: it knows about template
 * injection, dangerous triggers, excessive permissions, credential persistence
 * and the rest of the workflow attack surface. `bun scripts/hooks/workflow-yaml.mjs`
 * proves a workflow parses and every `uses:` is SHA-pinned; this checks for the
 * constructs that let a workflow execute attacker-controlled text. They are
 * different questions, and a workflow can pass the first while failing this one.
 *
 * The binary is downloaded from the project's own GitHub release and checked
 * against a digest pinned here, so the gate is reproducible without a Python
 * toolchain, a container, or a third-party action. The digest map is the
 * supply-chain pin: bumping `ZIZMOR_VERSION` means replacing all four hashes in
 * the same commit.
 *
 * Offline on purpose. The online audits need a GitHub token and reach the API;
 * that makes a required check depend on the network twice over. Offline zizmor
 * still covers the rules that matter for this repository, and it runs the same
 * way on a fork PR, a developer's Mac and a GitHub-hosted runner.
 *
 * Only an executable extracted from the digest-verified archive **in this run**
 * is executed. The tarball may be cached, and is re-hashed on every use, but
 * the extracted binary lives in a fresh `mkdtemp` directory and is deleted
 * after the audit. A cached executable is never trusted: one that merely
 * prints the right version string would otherwise make the gate report a clean
 * audit it never ran.
 *
 * Inline ignores are the only suppression mechanism. zizmor would otherwise
 * discover a repository-root `zizmor.yml`, which can disable a whole rule with
 * one file and never appears in the workflow diff. The gate passes
 * `--no-config` (which still honours inline comments) and refuses to run when
 * any of the four discovery paths exists, so a config file cannot silently
 * take effect. A bare `# zizmor: ignore[rule]` is rejected too: the reason is
 * part of the review, not a formatting preference.
 *
 * A download failure is a **failure**, not a skip. A security gate that reports
 * green because it could not obtain its analyser is the fake control this
 * repository keeps warning about; the honest outcome is a red step naming the
 * fetch that broke. A fetch is bounded at 30 seconds and retried three times,
 * so a transient GitHub failure is distinguishable from a repository defect.
 *
 * Usage:
 *   bun scripts/check-workflows-security.mjs
 *   bun run check:workflows
 */

import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ZIZMOR_VERSION = '1.33.1';
const RELEASE_BASE = `https://github.com/zizmorcore/zizmor/releases/download/v${ZIZMOR_VERSION}`;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const DOWNLOAD_ATTEMPTS = 3;

/**
 * Release assets and their SHA-256. zizmor publishes no checksum file with its
 * GitHub release, so the digest is recorded at pin time and verified on every
 * use. The release is the only artifact this repository executes without a
 * package manager behind it; the digest is what makes that acceptable.
 */
const ASSETS = {
  'darwin-arm64': {
    asset: 'zizmor-aarch64-apple-darwin.tar.gz',
    sha256: '68516d45723aac36e9c87c47d56e8418009fcb919c6ceb44514d85b9d0c1c011',
  },
  'darwin-x64': {
    asset: 'zizmor-x86_64-apple-darwin.tar.gz',
    sha256: '8b609d38243c6dd6ddd29bf93d02d886eb507383fe4735b1cde73e66e4de4f29',
  },
  'linux-arm64': {
    asset: 'zizmor-aarch64-unknown-linux-gnu.tar.gz',
    sha256: 'aa487c792a7cbbe86e4f8dccd3b66de33b3b51813c090aaa0842d7ea08a3fc35',
  },
  'linux-x64': {
    asset: 'zizmor-x86_64-unknown-linux-gnu.tar.gz',
    sha256: '3e6a301c7a820a2501915f5a9de8c0486da82bdec7965f068477538a98743d43',
  },
};

const platform = `${process.platform}-${process.arch}`;
const release = ASSETS[platform];
if (!release) {
  console.error(
    `✖  No zizmor ${ZIZMOR_VERSION} release for ${platform}. ` +
      'Supported: darwin-arm64, darwin-x64, linux-arm64, linux-x64.'
  );
  process.exit(1);
}

const repoRoot = join(import.meta.dir, '..');
const tarballDir = join(tmpdir(), 'zizmor', ZIZMOR_VERSION);
const tarballPath = join(tarballDir, release.asset);
const workflowDir = join(repoRoot, '.github/workflows');

/** zizmor's four local-discovery paths, in its documented order. */
const CONFIG_PATHS = [
  '.github/zizmor.yml',
  '.github/zizmor.yaml',
  'zizmor.yml',
  'zizmor.yaml',
];

const IGNORE_MARKER = /#\s*zizmor:\s*ignore\[[a-z0-9-]+\](.*)$/;

/**
 * A repository-level zizmor config can hide a rule for every workflow at once,
 * which is exactly the blanket suppression this gate exists to prevent. The
 * gate runs with `--no-config`, but a file that exists and is silently ignored
 * is a trap for the next reader, so refuse it outright.
 */
function assertInlineOnly() {
  const found = CONFIG_PATHS.filter((path) => existsSync(join(repoRoot, path)));
  if (found.length > 0) {
    throw new Error(
      `zizmor config files are not used: ${found.join(', ')}. ` +
        'Suppress a finding inline on the exact construct, with a reason; ' +
        'see docs/workflow-security.md.'
    );
  }
}

/**
 * The doc says a suppression must carry a reason. Enforce it here, because a
 * marker with no explanation is the one form that survives review unnoticed.
 */
async function assertIgnoreReasons() {
  const missing = [];
  for await (const file of new Bun.Glob('*.{yml,yaml}').scan({ cwd: workflowDir })) {
    const lines = (await Bun.file(join(workflowDir, file)).text()).split('\n');
    lines.forEach((line, index) => {
      const match = line.match(IGNORE_MARKER);
      if (!match) return;
      const reason = match[1].replace(/^[\s—–-]+/, '').trim();
      if (!reason) missing.push(`${file}:${index + 1}`);
    });
  }
  if (missing.length > 0) {
    throw new Error(
      `zizmor suppressions need a reason after the marker: ${missing.join(', ')}. ` +
        'Say what makes the construct safe; see docs/workflow-security.md.'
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
        `↓  zizmor ${ZIZMOR_VERSION} (${release.asset}, attempt ${attempt}/${DOWNLOAD_ATTEMPTS})`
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
      `zizmor ${ZIZMOR_VERSION} archive failed its digest check: ` +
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
  const binary = join(runRoot, 'zizmor');
  if (!existsSync(binary)) {
    throw new Error(`The ${release.asset} archive did not contain a zizmor binary.`);
  }
  chmodSync(binary, 0o755);

  const probe = Bun.spawnSync({
    cmd: [binary, '--version'],
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const version = probe.exitCode === 0 ? probe.stdout.toString().trim() : null;
  if (version !== `zizmor ${ZIZMOR_VERSION}`) {
    throw new Error(`Expected zizmor ${ZIZMOR_VERSION}, but the binary reports ${version ?? 'nothing'}.`);
  }
  return binary;
}

try {
  assertInlineOnly();
  await assertIgnoreReasons();
} catch (error) {
  // Policy failures are not provisioning failures. Keep the two visibly
  // separate so a bare suppression or a stray config file never reads as a
  // GitHub outage.
  console.error(`✖  ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

let runRoot;
let binary;
try {
  await ensureTarball();
  runRoot = mkdtempSync(join(tmpdir(), 'zizmor-run-'));
  binary = extract(runRoot);
} catch (error) {
  if (runRoot) rmSync(runRoot, { recursive: true, force: true });
  console.error(`✖  Could not provision zizmor: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

let result;
try {
  result = Bun.spawnSync({
    cmd: [
      binary,
      '--format=plain',
      '--no-progress',
      '--persona=regular',
      '--collect=workflows',
      '--strict-collection',
      '--no-config',
      '.github/workflows',
    ],
    cwd: repoRoot,
    stdout: 'inherit',
    stderr: 'inherit',
  });
} finally {
  // The binary is disposable. Leave nothing executable behind that a later run
  // could be tricked into trusting.
  rmSync(runRoot, { recursive: true, force: true });
}

if (result.exitCode === 14) {
  console.error(
    '\n✖  zizmor found workflow security issues. Fix them, or add a reasoned\n' +
      '   inline `# zizmor: ignore[rule]` on the exact deliberate construct.\n' +
      '   The policy is in docs/workflow-security.md.'
  );
} else if (result.exitCode === 0) {
  console.log(`✔  Workflow security: zizmor ${ZIZMOR_VERSION} clean (${platform}).`);
}

process.exit(result.exitCode ?? 1);
