#!/usr/bin/env bun
/**
 * Provision a pinned executable from a GitHub release, once, for every gate
 * that needs one.
 *
 * The workflow security gates each execute an analyser that is not a package
 * manager dependency: zizmor and actionlint. Both must download the release
 * archive, verify it against a SHA-256 recorded in this repository, extract it
 * into a fresh directory, and refuse an executable that cannot name the pinned
 * version. That is one supply-chain rule, not two, so it lives here.
 *
 * The caller still owns the pin. `version`, the per-platform `assets` map and
 * the expected version output stay in the gate, where a version bump is
 * reviewed beside the rules it affects. This module owns only the mechanism:
 *
 *   - an unknown platform, or a platform entry without a valid digest, fails
 *     before anything is fetched;
 *   - a cached archive is re-hashed on every use;
 *   - a digest mismatch deletes the archive and refuses to extract it;
 *   - the extracted binary lives in a fresh `mkdtemp` directory and is deleted
 *     by the caller after use.
 *
 * Only a binary extracted from a digest-verified archive **in this run** is
 * executed. A cached executable is never trusted: one that merely printed the
 * right version string would otherwise let a gate report a result it never
 * produced.
 */

import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DOWNLOAD_TIMEOUT_MS = 30_000;
const DOWNLOAD_ATTEMPTS = 3;

/** A provisioning failure that is about the pin/configuration, not the network. */
class PinnedBinaryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PinnedBinaryError';
  }
}

/**
 * Resolve the release entry for one platform and validate its digest before
 * any network access. A missing or malformed digest is a configuration fault,
 * so it fails closed rather than falling through to a download that would be
 * compared against `undefined`.
 */
export function resolvePinnedRelease({
  tool,
  version,
  assets,
  platform = `${process.platform}-${process.arch}`,
}) {
  const release = assets[platform];
  if (!release) {
    throw new PinnedBinaryError(
      `No ${tool} ${version} release for ${platform}. ` +
        `Supported: ${Object.keys(assets).join(', ')}.`
    );
  }
  if (typeof release.asset !== 'string' || release.asset.length === 0) {
    throw new PinnedBinaryError(
      `No ${tool} ${version} archive named for ${platform}. ` +
        'Refusing to run an unverified binary.'
    );
  }
  if (typeof release.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(release.sha256)) {
    throw new PinnedBinaryError(
      `No valid SHA-256 pin for ${tool} ${version} on ${platform}. ` +
        'Refusing to run an unverified binary.'
    );
  }
  return { asset: release.asset, sha256: release.sha256 };
}

async function sha256File(path) {
  const hasher = new Bun.CryptoHasher('sha256');
  hasher.update(await Bun.file(path).arrayBuffer());
  return hasher.digest('hex');
}

/**
 * Verify one downloaded archive against the pin. A mismatch deletes the bytes
 * before throwing, so a retry cannot extract a file that failed verification.
 */
async function verifyArchive({ tool, version, archivePath, expectedSha256 }) {
  const digest = await sha256File(archivePath);
  if (digest !== expectedSha256) {
    rmSync(archivePath, { force: true });
    throw new PinnedBinaryError(
      `${tool} ${version} archive failed its digest check: ` +
        `expected ${expectedSha256}, got ${digest}. Refusing to run it.`
    );
  }
  return digest;
}

async function downloadArchive({ tool, version, asset, url, archivePath, fetchImpl }) {
  for (let attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt += 1) {
    const partial = `${archivePath}.part`;
    try {
      console.log(
        `↓  ${tool} ${version} (${asset}, attempt ${attempt}/${DOWNLOAD_ATTEMPTS})`
      );
      const response = await fetchImpl(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await Bun.write(partial, response);
      renameSync(partial, archivePath);
      return;
    } catch (error) {
      rmSync(partial, { force: true });
      if (attempt === DOWNLOAD_ATTEMPTS) throw error;
      console.log(`… download failed (${error instanceof Error ? error.message : error}); retrying`);
      await Bun.sleep(attempt * 1000);
    }
  }
}

async function ensureArchive({
  tool,
  version,
  release,
  releaseBase,
  tarballDir,
  tarballPath,
  fetchImpl,
}) {
  mkdirSync(tarballDir, { recursive: true });
  if (existsSync(tarballPath) && (await sha256File(tarballPath)) === release.sha256) {
    return tarballPath;
  }
  // A cached archive that does not match the pin is deleted, not used. The
  // next download is verified again before anything is extracted from it.
  rmSync(tarballPath, { force: true });
  await downloadArchive({
    tool,
    version,
    asset: release.asset,
    url: `${releaseBase}/${release.asset}`,
    archivePath: tarballPath,
    fetchImpl,
  });

  await verifyArchive({
    tool,
    version,
    archivePath: tarballPath,
    expectedSha256: release.sha256,
  });
  return tarballPath;
}

function extractBinary({
  tarballPath,
  runRoot,
  release,
  binaryName,
  tool,
  version,
  probeArgs,
  parseVersion,
  expectedVersion,
}) {
  const result = Bun.spawnSync({
    cmd: ['tar', '-xzf', tarballPath, '-C', runRoot],
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (result.exitCode !== 0) {
    throw new Error(`tar -xzf ${tarballPath} exited ${result.exitCode}`);
  }
  const binary = join(runRoot, binaryName);
  if (!existsSync(binary)) {
    throw new PinnedBinaryError(`The ${release.asset} archive did not contain a ${binaryName} binary.`);
  }
  chmodSync(binary, 0o755);

  const probe = Bun.spawnSync({
    cmd: [binary, ...probeArgs],
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const reported = probe.exitCode === 0 ? parseVersion(probe.stdout.toString()) : null;
  if (reported !== expectedVersion) {
    throw new PinnedBinaryError(
      `Expected ${tool} ${version}, but the binary reports ${reported ?? 'nothing'}.`
    );
  }
  return binary;
}

/**
 * Download, verify, extract and probe one pinned binary.
 *
 * Returns the executable and the temporary directory that owns it. The caller
 * must remove `runRoot` after it has finished; this module only cleans it up
 * when provisioning itself fails.
 *
 * `release` may be supplied when the caller has already resolved it to fail
 * fast on an unsupported platform. Otherwise it is resolved here with the same
 * checks.
 */
export async function provisionPinnedBinary({
  tool,
  version,
  assets,
  release: providedRelease,
  platform = `${process.platform}-${process.arch}`,
  cacheRoot = tmpdir(),
  releaseBase,
  binaryName,
  probeArgs = ['--version'],
  parseVersion = (output) => output.trim(),
  expectedVersion = `${tool} ${version}`,
  fetchImpl = fetch,
}) {
  // Revalidate even a caller-supplied entry: there is no path around the
  // digest check, including a caller that already resolved the platform.
  const release = resolvePinnedRelease({
    tool,
    version,
    platform,
    assets: providedRelease ? { [platform]: providedRelease } : assets,
  });
  const tarballDir = join(cacheRoot, tool, version);
  const tarballPath = join(tarballDir, release.asset);

  await ensureArchive({
    tool,
    version,
    release,
    releaseBase,
    tarballDir,
    tarballPath,
    fetchImpl,
  });

  const runRoot = mkdtempSync(join(tmpdir(), `${tool}-run-`));
  try {
    const binary = extractBinary({
      tarballPath,
      runRoot,
      release,
      binaryName,
      tool,
      version,
      probeArgs,
      parseVersion,
      expectedVersion,
    });
    return { binary, runRoot, release, platform };
  } catch (error) {
    rmSync(runRoot, { recursive: true, force: true });
    throw error;
  }
}
