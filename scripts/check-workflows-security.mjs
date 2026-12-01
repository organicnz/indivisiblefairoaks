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
 * way on a fork PR, a developer's Mac and the self-hosted runner.
 *
 * A download failure is a **failure**, not a skip. A security gate that reports
 * green because it could not obtain its analyser is the fake control this
 * repository keeps warning about; the honest outcome is a red step naming the
 * fetch that broke. The cache under the system temp directory means the normal
 * case downloads once per job, not once per step.
 *
 * Usage:
 *   bun scripts/check-workflows-security.mjs
 *   bun run check:workflows
 */

import { chmodSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ZIZMOR_VERSION = '1.33.1';
const RELEASE_BASE = `https://github.com/zizmorcore/zizmor/releases/download/v${ZIZMOR_VERSION}`;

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
const cacheRoot = join(tmpdir(), 'zizmor', ZIZMOR_VERSION);
const binaryPath = join(cacheRoot, 'zizmor');
const tarballPath = join(cacheRoot, release.asset);

async function sha256(path) {
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(await Bun.file(path).arrayBuffer());
  return hasher.digest('hex');
}

function zizmorVersion(path) {
  try {
    const probe = Bun.spawnSync({
      cmd: [path, '--version'],
      stdout: 'pipe',
      stderr: 'pipe',
    });
    if (probe.exitCode !== 0) return null;
    return probe.stdout.toString().trim();
  } catch {
    return null;
  }
}

async function download() {
  mkdirSync(cacheRoot, { recursive: true });
  const url = `${RELEASE_BASE}/${release.asset}`;
  console.log(`↓  zizmor ${ZIZMOR_VERSION} (${release.asset})`);
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`${url} answered HTTP ${response.status}`);
  }
  const partial = `${tarballPath}.part`;
  await Bun.write(partial, response);
  renameSync(partial, tarballPath);
}

function extract() {
  const result = Bun.spawnSync({
    cmd: ['tar', '-xzf', tarballPath, '-C', cacheRoot],
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (result.exitCode !== 0) {
    throw new Error(`tar -xzf ${tarballPath} exited ${result.exitCode}`);
  }
  if (!existsSync(binaryPath)) {
    throw new Error(`The ${release.asset} archive did not contain a zizmor binary.`);
  }
  chmodSync(binaryPath, 0o755);
}

async function ensureBinary() {
  if (existsSync(binaryPath)) {
    const version = zizmorVersion(binaryPath);
    if (version === `zizmor ${ZIZMOR_VERSION}`) return binaryPath;
    // A cached binary from a different pin (or a corrupt one) is replaced, not
    // used: the version string is the stamp that says this cache is ours.
    rmSync(binaryPath, { force: true });
  }

  mkdirSync(cacheRoot, { recursive: true });
  if (existsSync(tarballPath)) {
    const digest = await sha256(tarballPath);
    if (digest !== release.sha256) rmSync(tarballPath, { force: true });
  }
  if (!existsSync(tarballPath)) await download();

  const digest = await sha256(tarballPath);
  if (digest !== release.sha256) {
    rmSync(tarballPath, { force: true });
    throw new Error(
      `zizmor ${ZIZMOR_VERSION} archive failed its digest check: ` +
        `expected ${release.sha256}, got ${digest}. Refusing to run it.`
    );
  }

  extract();
  const version = zizmorVersion(binaryPath);
  if (version !== `zizmor ${ZIZMOR_VERSION}`) {
    throw new Error(`Expected zizmor ${ZIZMOR_VERSION}, but the binary reports ${version ?? 'nothing'}.`);
  }
  return binaryPath;
}

let binary;
try {
  binary = await ensureBinary();
} catch (error) {
  console.error(`✖  Could not provision zizmor: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

const result = Bun.spawnSync({
  cmd: [
    binary,
    '--format=plain',
    '--no-progress',
    '--persona=regular',
    '--collect=workflows',
    '--strict-collection',
    '.github/workflows',
  ],
  cwd: repoRoot,
  stdout: 'inherit',
  stderr: 'inherit',
});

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
