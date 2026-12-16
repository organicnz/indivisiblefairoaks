// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const ROW_ADOPTION = 'src/components/visual-edit/visual-edit-row-adoption.ts';

const CONSUMERS = [
  {
    path: 'src/components/visual-edit/adoptPersistedWrite.ts',
    helpers: ['visualEditRowAfterWrite(', 'visualEditRowFromSaved('],
  },
  {
    path: 'src/components/visual-edit/saveVisualEditPageSettings.ts',
    helpers: ['visualEditRowAfterWrite(', 'visualEditRowFromSaved('],
  },
  {
    path: 'src/components/visual-edit/useVisualEditCopyRegionWriter.ts',
    helpers: ['visualEditRowAfterWrite(', 'visualEditRowFromSaved('],
  },
  {
    path: 'src/components/visual-edit/useVisualEditPublication.ts',
    helpers: ['visualEditRowAfterWrite('],
  },
];

const FORBIDDEN_DUPLICATES = ['excerpt: null', 'metadata: {}', 'created_at: new Date()'];

describe('visual-edit row adoption wiring', () => {
  it('owns the saved-row shape and timestamp rules without side effects', () => {
    const adoption = read(ROW_ADOPTION);
    expect(adoption).toContain('export function visualEditRowFromSaved');
    expect(adoption).toContain('export function visualEditRowAfterWrite');
    expect(adoption).not.toMatch(/from ['"]sonner['"]/);
    expect(adoption).not.toContain('toast.');
    expect(adoption).not.toContain('useVisualEdit');
    expect(adoption).not.toContain('saveContent');
    expect(adoption).not.toContain('setContentRow');
  });

  it('routes every visual-editor write path through the shared row adoption', () => {
    for (const { path, helpers } of CONSUMERS) {
      const source = read(path);
      expect(source, path).toMatch(/from ['"]\.\/visual-edit-row-adoption['"]/);
      for (const helper of helpers) {
        expect(source, `${path} uses ${helper}`).toContain(helper);
      }
    }
  });

  it('keeps the duplicated row shape out of every consumer', () => {
    for (const { path } of CONSUMERS) {
      const source = read(path);
      for (const duplicate of FORBIDDEN_DUPLICATES) {
        expect(source, `${path} keeps its own copy: ${duplicate}`).not.toContain(duplicate);
      }
    }
  });
});
