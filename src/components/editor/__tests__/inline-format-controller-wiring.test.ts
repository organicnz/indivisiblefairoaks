// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const CONSUMERS = [
  'src/components/visual-edit/composer/content/rich-text/RichTextToolbar.tsx',
  'src/components/editor/EditorTableCell.tsx',
];

describe('shared inline format controller wiring', () => {
  const controller = read('src/components/editor/useInlineFormatController.ts');

  it('owns link entry, insertion, emoji and command dispatch in the shared controller', () => {
    expect(controller).toContain('export function useInlineFormatController');
    for (const token of [
      'useLinkEntryDialog<',
      'linkInsertionRefusal(',
      'insertLinkAtSelection(',
      'insertTextAtSelection(',
      'applyInlineFormatCommand(',
      'inlineLinkCommandOwner(',
      'inlineSurfaceState(',
    ]) {
      expect(controller, token).toContain(token);
    }
  });

  it('makes the composer toolbar and table cell consume the shared controller', () => {
    for (const path of CONSUMERS) {
      const source = read(path);
      expect(source, path).toMatch(
        /from ['"](?:@\/components\/editor\/|\.\/)useInlineFormatController['"]/
      );
      expect(source, path).toContain('useInlineFormatController(');
      for (const forbidden of [
        'useLinkEntryDialog(',
        'linkInsertionRefusal(',
        'insertLinkAtSelection(',
        'insertTextAtSelection(',
        'applyInlineFormatCommand(',
        'inlineLinkCommandOwner(',
      ]) {
        expect(source, `${path} must not call ${forbidden}`).not.toContain(forbidden);
      }
    }
  });

  it('routes the block editor link dialog through the shared controller', () => {
    const hook = read('src/components/admin/content/useBlockLinkEditor.ts');
    const toolbar = read('src/components/admin/content/InlineToolbar.tsx');
    expect(hook).toContain('useLinkEntryDialog<');
    expect(toolbar).toContain('<Editor.LinkDialog');
    expect(toolbar).not.toContain('LinkPopover');
    for (const file of [
      'src/components/admin/content/BlockEditor.tsx',
      'src/components/admin/content/InlineToolbar.tsx',
      'src/components/admin/content/useBlockLinkEditor.ts',
      'src/components/admin/content/blocks/editor-props.ts',
      'src/components/admin/content/blocks/TextBlockEditor.tsx',
      'src/components/admin/content/blocks/ListBlockEditor.tsx',
    ]) {
      const source = read(file);
      expect(source, file).not.toContain('aria-label="Link URL"');
      expect(source, file).not.toContain('validateLinkTarget');
      expect(source, file).not.toContain('untrustedLinkReason');
    }
  });

  it('keeps the composer rich-text modules separated by concern', () => {
    expect(
      read('src/components/visual-edit/composer/content/rich-text/RichTextToolbar.tsx')
    ).toContain('useSelectionFormat(');
    expect(
      read('src/components/visual-edit/composer/content/rich-text/RichTextEditable.tsx')
    ).toContain('useContentEditableBinding(');
    expect(
      read('src/components/visual-edit/composer/content/rich-text/RichTextEditable.tsx')
    ).not.toContain('cw-inline-editor');
    expect(
      read('src/components/visual-edit/composer/content/rich-text/RichTextListEditor.tsx')
    ).toContain('RichTextToolbar');
  });
});
