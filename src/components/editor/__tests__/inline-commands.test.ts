// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  activeInlineCommandsForSurface,
  findBlockCommand,
  getInlineCommandCapability,
  INLINE_SURFACES,
  type InlineSurface,
  inlineCommandIsToggle,
  inlineCommandLabel,
  inlineCommandSurfacePlacement,
  inlineCommandsForSurface,
  inlineLinkCommandOwner,
  inlineSurfaceState,
  isBlockCommand,
  isInlineFormatCommand,
  isInlineLinkDialogCommand,
  routeEditorCommand,
  VISUAL_SLASH_BLOCK_COMMANDS,
} from '@/components/editor/inline-commands';
import type { SelectionFormat } from '@/lib/rich-text-format';

const ALL_INLINE_SURFACES: readonly InlineSurface[] = ['block', 'overlay', 'composer', 'table'];

describe('editor command registry', () => {
  it('derives the slash block commands in menu order from one typed registry', () => {
    expect(VISUAL_SLASH_BLOCK_COMMANDS.map((command) => command.id)).toEqual([
      'h2',
      'h3',
      'paragraph',
      'callout',
      'quote',
      'bulletList',
      'orderedList',
      'codeBlock',
      'divider',
    ]);
    expect(findBlockCommand('codeBlock')?.type).toBe('code');
    expect(findBlockCommand('code')).toBeNull();
    expect(isBlockCommand('code')).toBe(false);
    expect(isBlockCommand('codeBlock')).toBe(true);
    expect(isInlineFormatCommand('code')).toBe(true);
    expect(isInlineFormatCommand('codeBlock')).toBe(false);
    expect(isInlineFormatCommand('h2')).toBe(true);
    expect(isInlineFormatCommand('callout')).toBe(false);
  });

  it('exposes per-command surfaces and link ownership metadata', () => {
    expect(INLINE_SURFACES).toEqual(ALL_INLINE_SURFACES);

    expect(getInlineCommandCapability('link')).toMatchObject({
      toggle: true,
      label: 'Insert link',
      linkOwner: {
        block: 'block-dialog',
        overlay: 'dialog',
        composer: 'dialog',
        table: 'dialog',
      },
      surfaces: {
        block: 'surface-control',
        overlay: 'toolbar',
        composer: 'toolbar',
        table: 'toolbar',
      },
    });
    expect(getInlineCommandCapability('unlink')).toMatchObject({
      toggle: false,
      linkOwner: {
        block: 'block-dialog',
        overlay: 'range',
        composer: 'range',
        table: 'range',
      },
      surfaces: {
        block: 'surface-control',
        overlay: 'toolbar-when-linked',
        composer: 'toolbar-when-linked',
        table: 'toolbar-when-linked',
      },
    });
    expect(getInlineCommandCapability('editLink')).toMatchObject({
      toggle: false,
      label: 'Edit link',
      aliasOf: 'link',
      surfaces: {
        block: 'alias',
        overlay: 'alias',
        composer: 'alias',
        table: 'alias',
      },
    });
    expect(inlineCommandSurfacePlacement('block', 'link')).toBe('surface-control');
    expect(inlineCommandSurfacePlacement('overlay', 'h2')).toBe('toolbar');
    expect(inlineCommandSurfacePlacement('composer', 'editLink')).toBe('alias');
    expect(inlineLinkCommandOwner('block', 'link')).toBe('block-dialog');
    expect(inlineLinkCommandOwner('overlay', 'link')).toBe('dialog');
    expect(inlineLinkCommandOwner('composer', 'link')).toBe('dialog');
    expect(inlineLinkCommandOwner('table', 'link')).toBe('dialog');
    expect(inlineLinkCommandOwner('block', 'editLink')).toBe('block-dialog');
    expect(inlineLinkCommandOwner('overlay', 'editLink')).toBe('dialog');
    expect(inlineLinkCommandOwner('block', 'unlink')).toBe('block-dialog');
    expect(inlineLinkCommandOwner('overlay', 'unlink')).toBe('range');
    expect(inlineLinkCommandOwner('overlay', 'bold')).toBeNull();
    expect(getInlineCommandCapability('h2').surfaces).toEqual({
      block: 'never',
      overlay: 'toolbar',
      composer: 'never',
      table: 'never',
    });
    expect(getInlineCommandCapability('callout').surfaces).toEqual({
      block: 'never',
      overlay: 'never',
      composer: 'never',
      table: 'never',
    });
    expect(inlineCommandIsToggle('bold')).toBe(true);
    expect(inlineCommandIsToggle('highlight')).toBe(true);
    expect(inlineCommandIsToggle('link')).toBe(true);
    expect(inlineCommandIsToggle('unlink')).toBe(false);
    expect(inlineCommandIsToggle('clear')).toBe(false);
    expect(inlineCommandIsToggle('editLink')).toBe(false);
    expect(inlineCommandLabel('link', false)).toBe('Insert link');
    expect(inlineCommandLabel('link', true)).toBe('Edit link');
    expect(isInlineLinkDialogCommand('link')).toBe(true);
    expect(isInlineLinkDialogCommand('editLink')).toBe(true);
    expect(isInlineLinkDialogCommand('unlink')).toBe(false);
  });

  it('derives each surface command list from the shared capability metadata', () => {
    const marks = ['bold', 'italic', 'underline', 'strikethrough', 'code', 'highlight'] as const;
    const unlinked: SelectionFormat = { commands: [], link: false };
    const linked: SelectionFormat = { commands: [], link: true };

    expect(inlineCommandsForSurface('block', unlinked)).toEqual([...marks, 'clear']);
    expect(inlineCommandsForSurface('block', linked)).toEqual([...marks, 'clear']);

    expect(inlineCommandsForSurface('overlay', unlinked)).toEqual([
      ...marks,
      'bulletList',
      'orderedList',
      'link',
      'clear',
      'h2',
      'h3',
      'paragraph',
    ]);
    expect(inlineCommandsForSurface('overlay', linked)).toEqual([
      ...marks,
      'bulletList',
      'orderedList',
      'link',
      'unlink',
      'clear',
      'h2',
      'h3',
      'paragraph',
    ]);

    expect(inlineCommandsForSurface('composer', unlinked)).toEqual([...marks, 'link', 'clear']);
    expect(inlineCommandsForSurface('composer', linked)).toEqual([
      ...marks,
      'link',
      'unlink',
      'clear',
    ]);
    expect(inlineCommandsForSurface('table', unlinked)).toEqual([...marks, 'link', 'clear']);
    expect(inlineCommandsForSurface('table', linked)).toEqual([
      ...marks,
      'link',
      'unlink',
      'clear',
    ]);
  });

  it('derives the same pressed state for the same selection on all four surfaces', () => {
    const format: SelectionFormat = { commands: ['bold', 'highlight'], link: true };
    for (const surface of ALL_INLINE_SURFACES) {
      expect(activeInlineCommandsForSurface(surface, format)).toEqual([
        'bold',
        'highlight',
        'link',
      ]);
      expect(inlineSurfaceState(surface, format).activeCommands).toEqual([
        'bold',
        'highlight',
        'link',
      ]);
    }

    const caretInsideHighlight: SelectionFormat = { commands: [], link: false };
    for (const surface of ALL_INLINE_SURFACES) {
      expect(activeInlineCommandsForSurface(surface, caretInsideHighlight)).toEqual([]);
    }
  });

  it('routes every slash block command to conversion and never to inline formatting', () => {
    for (const command of VISUAL_SLASH_BLOCK_COMMANDS) {
      const applyInline = vi.fn();
      const convertBlock = vi.fn();
      routeEditorCommand(command.id, { applyInline, convertBlock });
      expect(convertBlock).toHaveBeenCalledWith(command.id);
      expect(applyInline).not.toHaveBeenCalled();
    }
  });

  it('routes each surface formatting command by its registry kind', () => {
    const linked: SelectionFormat = { commands: [], link: true };
    const formatCommands = [
      ...new Set(
        ALL_INLINE_SURFACES.flatMap((surface) => inlineCommandsForSurface(surface, linked))
      ),
    ];
    for (const command of formatCommands) {
      const applyInline = vi.fn();
      const convertBlock = vi.fn();
      routeEditorCommand(command, { applyInline, convertBlock });
      if (isBlockCommand(command)) {
        expect(convertBlock).toHaveBeenCalledWith(command);
        expect(applyInline).not.toHaveBeenCalled();
      } else {
        expect(applyInline).toHaveBeenCalledWith(command);
        expect(convertBlock).not.toHaveBeenCalled();
      }
    }
  });
});
