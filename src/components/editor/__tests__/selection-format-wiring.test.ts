// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const CONSUMERS = [
  'src/components/editor/EditorInlineRegion.tsx',
  'src/components/visual-edit/composer/content/rich-text/RichTextToolbar.tsx',
  'src/components/editor/EditorTableCell.tsx',
];

describe('single-owner selection-format wiring', () => {
  const hook = read('src/components/editor/useSelectionFormat.ts');

  it('keeps selection subscription, gesture wiring and readSelectionFormat in the shared hook', () => {
    expect(hook).toContain('export function useSelectionFormat');
    expect(hook).toContain("document.addEventListener('selectionchange'");
    expect(hook).toContain("document.addEventListener('mouseup'");
    expect(hook).toContain("document.addEventListener('focus'");
    expect(hook).toContain('readSelectionFormat(editor)');
    expect(hook).toContain('selectionFormatEquals');
    expect(hook).toContain("removeEventListener('selectionchange'");
  });

  it('makes the block region, composer toolbar and table cell consume the hook', () => {
    for (const path of CONSUMERS) {
      const source = read(path);
      expect(source, path).toMatch(
        /from ['"](?:@\/components\/editor\/|\.\/)useSelectionFormat['"]/
      );
      expect(source, path).toContain('useSelectionFormat(');
      expect(source, path).not.toContain('readSelectionFormat(');
      expect(source, path).not.toContain('selectionFormatEquals');
      expect(source, path).not.toContain("addEventListener('selectionchange'");
      expect(source, path).not.toContain('setSelectionFormat');
    }
  });
});
