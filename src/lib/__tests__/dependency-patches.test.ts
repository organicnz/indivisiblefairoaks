// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Bun keys `patchedDependencies` by exact package version. When a consumer
 * moves, the key goes stale and Bun can skip the patch without failing the
 * install, leaving the tar 7 call shape in place. These assertions read the
 * installed packages, so that silent drop fails the unit suite instead of
 * shipping.
 */
const ROOT = process.cwd();

type PatchedPackage = {
  name: string;
  version: string;
  patch: string;
  files: Array<{ path: string; applied: string; removed: string }>;
};

const PATCHED: PatchedPackage[] = [
  {
    name: '@vercel/container',
    version: '26.0.1',
    patch: 'patches/@vercel%2Fcontainer@26.0.1.patch',
    files: [
      {
        path: 'dist/index.js',
        applied: '(0, import_tar.extractSync)({ file: archivePath, cwd: destinationDir });',
        removed: '(0, import_tar.extract)({ file: archivePath, cwd: destinationDir, sync: true });',
      },
    ],
  },
  {
    name: '@vercel/fun',
    version: '1.3.6',
    patch: 'patches/@vercel%2Ffun@1.3.6.patch',
    files: [
      {
        path: 'dist/src/install-node.js',
        applied: 'input: res.body.pipe((0, node_zlib_1.createGunzip)())',
        removed:
          '(0, promises_1.pipeline)(res.body, (0, node_zlib_1.createGunzip)(), (0, tar_1.extract)({ strip: 1, C: dest }))',
      },
      {
        path: 'dist/src/install-python.js',
        applied: 'input: res.body.pipe((0, node_zlib_1.createGunzip)())',
        removed:
          '(0, promises_1.pipeline)(res.body, (0, node_zlib_1.createGunzip)(), (0, tar_1.extract)({ strip: 1, C: dest }))',
      },
    ],
  },
  {
    name: '@mapbox/node-pre-gyp',
    version: '2.0.3',
    patch: 'patches/@mapbox%2Fnode-pre-gyp@2.0.3.patch',
    files: [
      {
        path: 'lib/install.js',
        applied: 'input: dataStream',
        removed: 'dataStream.pipe(extract(targetDir, countExtractions))',
      },
      {
        path: 'lib/package.js',
        applied: '}, files).then(',
        removed: '}, files, (err2) => {',
      },
    ],
  },
];

function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

describe('tar 8 compatibility patches', () => {
  it('has exactly one patch entry per supported consumer', () => {
    const packageJson = JSON.parse(read('package.json')) as {
      patchedDependencies?: Record<string, string>;
    };

    expect(packageJson.patchedDependencies).toEqual(
      Object.fromEntries(PATCHED.map((entry) => [`${entry.name}@${entry.version}`, entry.patch]))
    );
  });

  for (const entry of PATCHED) {
    it(`applies ${entry.name}@${entry.version} to the installed tree`, () => {
      const installed = JSON.parse(read(join('node_modules', entry.name, 'package.json'))) as {
        version?: string;
      };
      expect(installed.version).toBe(entry.version);

      const patch = read(entry.patch);
      for (const file of entry.files) {
        const label = `${entry.name}/${file.path}`;
        const source = read(join('node_modules', entry.name, file.path));
        expect(source, `${label} is missing the tar 8 call`).toContain(file.applied);
        expect(source, `${label} still contains the tar 7 call`).not.toContain(file.removed);
        expect(patch, `${entry.patch} has no hunk for ${file.path}`).toContain(file.applied);
      }
    });
  }
});
