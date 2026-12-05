// @vitest-environment node

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { provisionPinnedBinary, resolvePinnedRelease } from '../pinned-release-binary.mjs';

const TOOL = 'fixturetool';
const VERSION = '1.2.3';
const ASSET = 'fixturetool_1.2.3_linux_x64.tar.gz';
const DIGEST = 'a'.repeat(64);

const temporaryDirectories = [];

function temporaryDirectory(prefix) {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('resolvePinnedRelease', () => {
  it('selects the asset and digest for the requested platform', () => {
    expect(
      resolvePinnedRelease({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET, sha256: DIGEST } },
        platform: 'linux-x64',
      })
    ).toEqual({ asset: ASSET, sha256: DIGEST });
  });

  it('fails closed on an unknown platform instead of guessing an asset', () => {
    expect(() =>
      resolvePinnedRelease({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET, sha256: DIGEST } },
        platform: 'win32-x64',
      })
    ).toThrow(
      `No ${TOOL} ${VERSION} release for win32-x64. Supported: linux-x64.`
    );
  });

  it('fails closed when a platform entry has no digest', () => {
    expect(() =>
      resolvePinnedRelease({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET } },
        platform: 'linux-x64',
      })
    ).toThrow(/No valid SHA-256 pin for fixturetool 1\.2\.3 on linux-x64/);
  });

  it('fails closed on a malformed digest', () => {
    expect(() =>
      resolvePinnedRelease({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET, sha256: 'not-a-digest' } },
        platform: 'linux-x64',
      })
    ).toThrow(/No valid SHA-256 pin/);
  });
});

describe('provisionPinnedBinary', () => {
  it('deletes a downloaded archive that does not match the pin', async () => {
    const cacheRoot = temporaryDirectory('pinned-release-');
    const fetchImpl = vi.fn(async () => new Response('not the pinned archive'));

    await expect(
      provisionPinnedBinary({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET, sha256: '0'.repeat(64) } },
        platform: 'linux-x64',
        cacheRoot,
        releaseBase: 'https://example.invalid/releases',
        binaryName: 'fixturetool',
        fetchImpl,
      })
    ).rejects.toThrow(/archive failed its digest check: expected 0{64}, got [0-9a-f]{64}/);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(existsSync(join(cacheRoot, TOOL, VERSION, ASSET))).toBe(false);
    expect(existsSync(join(cacheRoot, TOOL, VERSION, `${ASSET}.part`))).toBe(false);
  });

  it('rejects a caller-supplied release entry without a valid digest', async () => {
    const fetchImpl = vi.fn();

    await expect(
      provisionPinnedBinary({
        tool: TOOL,
        version: VERSION,
        release: { asset: ASSET },
        platform: 'linux-x64',
        cacheRoot: temporaryDirectory('pinned-release-'),
        releaseBase: 'https://example.invalid/releases',
        binaryName: 'fixturetool',
        fetchImpl,
      })
    ).rejects.toThrow(/No valid SHA-256 pin/);

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('discards a tampered cached archive before failing closed', async () => {
    const cacheRoot = temporaryDirectory('pinned-release-');
    const cached = join(cacheRoot, TOOL, VERSION, ASSET);
    mkdirSync(join(cacheRoot, TOOL, VERSION), { recursive: true });
    writeFileSync(cached, 'tampered cache entry');
    const fetchImpl = vi.fn(async () => new Response('not the pinned archive'));

    await expect(
      provisionPinnedBinary({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET, sha256: '0'.repeat(64) } },
        platform: 'linux-x64',
        cacheRoot,
        releaseBase: 'https://example.invalid/releases',
        binaryName: 'fixturetool',
        fetchImpl,
      })
    ).rejects.toThrow(/archive failed its digest check/);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(existsSync(cached)).toBe(false);
    expect(existsSync(`${cached}.part`)).toBe(false);
  });

  it('rejects an unknown platform before making a network request', async () => {
    const fetchImpl = vi.fn();

    await expect(
      provisionPinnedBinary({
        tool: TOOL,
        version: VERSION,
        assets: { 'linux-x64': { asset: ASSET, sha256: DIGEST } },
        platform: 'win32-x64',
        cacheRoot: temporaryDirectory('pinned-release-'),
        releaseBase: 'https://example.invalid/releases',
        binaryName: 'fixturetool',
        fetchImpl,
      })
    ).rejects.toThrow(/No fixturetool 1\.2\.3 release for win32-x64/);

    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
