// @vitest-environment node

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { inspectBundle } from '../check-e2e-fixture-bundle.mjs';

const roots = [];

async function bundle({ marker = false } = {}) {
  const cwd = await mkdtemp(join(tmpdir(), 'fixture-bundle-'));
  roots.push(cwd);
  await mkdir(join(cwd, '.next/server/chunks'), { recursive: true });
  await mkdir(join(cwd, '.next/static/chunks'), { recursive: true });
  await writeFile(join(cwd, '.next/BUILD_ID'), 'test-build-id\n');
  await writeFile(
    join(cwd, '.next/server/chunks/page.js'),
    marker ? 'const report = "e2e-source-report-ca-sacramento";' : 'const report = "live";'
  );
  await writeFile(join(cwd, '.next/static/chunks/app.js'), 'const app = true;');
  return cwd;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('inspectBundle', () => {
  it('fails when there is no Next build to inspect', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'fixture-empty-'));
    roots.push(cwd);
    await expect(inspectBundle({ mode: 'production', cwd })).rejects.toThrow(
      'missing Next build'
    );
  });

  it('fails when the build has no server, static or standalone artifacts', async () => {
    const cwd = await mkdtemp(join(tmpdir(), 'fixture-no-artifacts-'));
    roots.push(cwd);
    await mkdir(join(cwd, '.next'), { recursive: true });
    await writeFile(join(cwd, '.next/BUILD_ID'), 'test-build-id\n');
    await expect(inspectBundle({ mode: 'production', cwd })).rejects.toThrow(
      'no Next server, static or standalone artifacts'
    );
  });

  it('fails when the server or static artifact set is empty', async () => {
    const cwd = await bundle();
    await rm(join(cwd, '.next/static'), { recursive: true, force: true });
    await expect(inspectBundle({ mode: 'production', cwd })).rejects.toThrow(
      'missing a non-empty .next/static artifact set'
    );
  });

  it('rejects the fixture in a production artifact', async () => {
    const cwd = await bundle({ marker: true });
    await expect(inspectBundle({ mode: 'production', cwd })).rejects.toThrow(
      'production build contains the E2E source-report fixture'
    );
  });

  it('accepts a production artifact without the fixture', async () => {
    const cwd = await bundle();
    await expect(inspectBundle({ mode: 'production', cwd })).resolves.toMatchObject({
      hits: [],
      artifactCount: 2,
    });
  });

  it('requires the fixture in an E2E artifact', async () => {
    const cwd = await bundle();
    await expect(inspectBundle({ mode: 'e2e', cwd })).rejects.toThrow(
      'E2E build does not contain the source-report fixture'
    );
  });

  it('accepts the fixture in an E2E artifact', async () => {
    const cwd = await bundle({ marker: true });
    await expect(inspectBundle({ mode: 'e2e', cwd })).resolves.toMatchObject({
      artifactCount: 2,
    });
  });

  it('scans standalone output as well as the normal build', async () => {
    const cwd = await bundle();
    await mkdir(join(cwd, '.next/standalone/server'), { recursive: true });
    await writeFile(
      join(cwd, '.next/standalone/server/page.js'),
      'const report = "e2e-source-report-ca-sacramento";'
    );
    await expect(inspectBundle({ mode: 'production', cwd })).rejects.toThrow(
      'production build contains the E2E source-report fixture'
    );
  });
});
