// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const MAPPING = 'src/components/visual-edit/visual-edit-document-mapping.ts';

const CONSUMERS = [
  {
    path: 'src/components/visual-edit/useVisualEditPersist.ts',
    helpers: ['visualEditFallbackSlug(', 'visualEditFallbackTitle(', 'visualEditContentPayload('],
  },
  {
    path: 'src/components/visual-edit/saveVisualEditPageSettings.ts',
    helpers: ['visualEditFallbackSlug(', 'visualEditContentPayload('],
  },
  {
    path: 'src/components/visual-edit/useVisualEditDocumentLoad.ts',
    helpers: ['visualEditRootSlug(', 'visualEditFallbackSlug(', 'visualEditFallbackTitle('],
  },
  {
    path: 'src/components/visual-edit/useVisualEditShellDocument.ts',
    helpers: ['visualEditFallbackSlug('],
  },
  {
    path: 'src/components/visual-edit/useVisualEditBackend.ts',
    helpers: ['visualEditFallbackTitle('],
  },
];

const FORBIDDEN_DUPLICATES = [
  "replace(/[^a-z0-9-]/gi, '-')",
  "replace(/-/g, ' ')",
  '.replace(/\\b\\w/g',
  "pathname === '/' || pathname === ''",
];

describe('visual-edit document mapping wiring', () => {
  it('owns the fallback identity and payload defaults without side effects', () => {
    const mapping = read(MAPPING);
    expect(mapping).toContain('export function visualEditFallbackSlug');
    expect(mapping).toContain('export function visualEditFallbackTitle');
    expect(mapping).toContain('export function visualEditContentPayload');
    expect(mapping).not.toMatch(/from ['"]sonner['"]/);
    expect(mapping).not.toContain('toast.');
    expect(mapping).not.toContain('useVisualEdit');
    expect(mapping).not.toContain('saveContent');
    expect(mapping).not.toMatch(/\bcmsSlugForPath\s*\(/);
    expect(mapping).not.toMatch(/\bcopyRegionSlug\s*\(/);
  });

  it('routes every visual-editor consumer through the shared mapping', () => {
    for (const { path, helpers } of CONSUMERS) {
      const source = read(path);
      expect(source, path).toMatch(/from ['"]\.\/visual-edit-document-mapping['"]/);
      for (const helper of helpers) {
        expect(source, `${path} uses ${helper}`).toContain(helper);
      }
    }
  });

  it('keeps the duplicated fallback formulas out of every consumer', () => {
    for (const { path } of CONSUMERS) {
      const source = read(path);
      for (const duplicate of FORBIDDEN_DUPLICATES) {
        expect(source, `${path} keeps its own copy: ${duplicate}`).not.toContain(duplicate);
      }
    }
  });
});
