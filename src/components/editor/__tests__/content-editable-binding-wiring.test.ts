// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const CONSUMERS = [
  'src/components/visual-edit/composer/content/rich-text/RichTextEditable.tsx',
  'src/components/editor/EditorTableCell.tsx',
];

describe('shared contentEditable binding wiring', () => {
  const binding = read('src/components/editor/useContentEditableBinding.ts');

  it('owns value sync, selection memory, paste, link/drop suppression, shortcuts and Enter/Backspace/Tab', () => {
    expect(binding).toContain('export function useContentEditableBinding');
    for (const token of [
      'useLayoutEffect',
      'rememberSelection(',
      'pasteInlineAtSelection(',
      'formatShortcutCommand(',
      'insertLineBreakAtSelection(',
      "target?.closest?.('a')",
      'onDrop:',
      "event.key === 'Tab'",
      "event.key === 'Backspace'",
      "event.key === 'Enter'",
    ]) {
      expect(binding, token).toContain(token);
    }
  });

  it('makes the composer editor and table cell consume the shared binding with one editable root', () => {
    for (const path of CONSUMERS) {
      const source = read(path);
      expect(source, path).toMatch(
        /from ['"](?:@\/components\/editor\/|\.\/)useContentEditableBinding['"]/
      );
      expect(source, path).toContain('useContentEditableBinding(');
      for (const forbidden of [
        'pasteInlineAtSelection(',
        'formatShortcutCommand(',
        "closest('a')",
        'rememberSelection(',
        'insertLineBreakAtSelection(',
        'onPaste={',
        'onDrop={',
        '<div\n        role="textbox"',
      ]) {
        expect(source, `${path} must not keep a divergent ${forbidden}`).not.toContain(forbidden);
      }
      expect(source, path).toContain('{...');
      expect(source, path).toContain('editableProps');
    }
  });

  it('gives both table surfaces a navigation scope and wires Tab to the table-cell mover', () => {
    const cell = read('src/components/editor/EditorTableCell.tsx');
    expect(cell).toContain("from './blocks/table/table-cell-navigation'");
    expect(cell).toContain('moveTableCellFocus(event.currentTarget, direction)');
    expect(cell).toContain("from './useContentEditableBinding'");
    expect(cell).toContain('tableCell: true');

    const canvas = read('src/components/editor/blocks/table/TableEditorCanvas.tsx');
    expect(canvas.match(/data-table-editor-scope=""/g)).toHaveLength(2);
    const studio = read('src/components/editor/blocks/table/TableDataStudio.tsx');
    expect(studio).toContain('Use Tab and Shift+Tab to move between cells.');
  });
});
