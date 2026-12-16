// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('stored highlight surface coverage', () => {
  const css = read('src/app/globals.css');
  const markRule = css.match(/\.site-copy :where\(mark\),[\s\S]*?\{[\s\S]*?\}/)?.[0] ?? '';

  it('styles bare mark elements on every reader, canvas, editor and preview surface', () => {
    for (const selector of [
      '.site-copy :where(mark)',
      '.compose-canvas :where(mark)',
      '.cw-editor-canvas :where(mark)',
      '.cw-inline-editor :where(mark)',
      '.cw-inline-preview :where(mark)',
      '.visual-inline-active :where(mark)',
    ]) {
      expect(markRule).toContain(selector);
    }
    expect(markRule).toContain('background-color');
    expect(markRule).toContain('color: inherit');
  });

  it('puts the shared mark context on the inline editors and composer preview', () => {
    expect(read('src/components/content/ContentSurface.tsx')).toContain('site-copy');
    expect(read('src/components/admin/crm/composer/VisualComposerCanvas.tsx')).toContain(
      'compose-canvas'
    );
    expect(
      read('src/components/visual-edit/composer/content/rich-text/RichTextEditable.tsx')
    ).toContain('cw-inline-editor');
    expect(
      read('src/components/visual-edit/composer/content/rich-text/RichTextEditable.tsx')
    ).not.toContain('cw-editor-canvas');
    expect(read('src/components/editor/EditorTableCell.tsx')).toContain('cw-inline-editor');
    expect(read('src/components/visual-edit/composer/DevicePreviewFrame.tsx')).toContain(
      'cw-inline-preview'
    );
  });
});
