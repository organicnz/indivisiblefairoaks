// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  activeInlineCommandsForSurface,
  findBlockCommand,
  getInlineCommandCapability,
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
} from '@/components/editor/inline-command-capabilities';
import type { EditorCommandId } from '@/components/editor/inline-command-registry';
import type { SelectionFormat } from '@/lib/rich-text-format';

describe('inline command capabilities', () => {
  it('answers metadata, aliases and ownership from the registry', () => {
    expect(getInlineCommandCapability('link')).toMatchObject({
      toggle: true,
      label: 'Insert link',
    });
    expect(getInlineCommandCapability('editLink').aliasOf).toBe('link');
    expect(() => getInlineCommandCapability('missing' as EditorCommandId)).toThrow(
      'Unknown inline command: missing'
    );
    expect(inlineCommandSurfacePlacement('block', 'link')).toBe('surface-control');
    expect(inlineCommandSurfacePlacement('overlay', 'unlink')).toBe('toolbar-when-linked');
    expect(inlineLinkCommandOwner('block', 'editLink')).toBe('block-dialog');
    expect(inlineLinkCommandOwner('overlay', 'editLink')).toBe('dialog');
    expect(inlineLinkCommandOwner('overlay', 'bold')).toBeNull();
    expect(inlineCommandIsToggle('bold')).toBe(true);
    expect(inlineCommandIsToggle('clear')).toBe(false);
    expect(inlineCommandLabel('link', false)).toBe('Insert link');
    expect(inlineCommandLabel('link', true)).toBe('Edit link');
    expect(isInlineLinkDialogCommand('link')).toBe(true);
    expect(isInlineLinkDialogCommand('editLink')).toBe(true);
    expect(isInlineLinkDialogCommand('unlink')).toBe(false);
  });

  it('derives surface lists and pressed state from one selection format', () => {
    const unlinked: SelectionFormat = { commands: [], link: false };
    const linked: SelectionFormat = { commands: ['bold'], link: true };
    expect(inlineCommandsForSurface('composer', unlinked)).toEqual([
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'code',
      'highlight',
      'link',
      'clear',
    ]);
    expect(inlineCommandsForSurface('overlay', linked)).toContain('unlink');
    expect(inlineCommandsForSurface('overlay', unlinked)).not.toContain('unlink');
    expect(activeInlineCommandsForSurface('table', linked)).toEqual(['bold', 'link']);
    expect(inlineSurfaceState('table', linked)).toEqual({
      commands: inlineCommandsForSurface('table', linked),
      activeCommands: ['bold', 'link'],
    });
  });

  it('finds and routes slash block commands separately from inline formatting', () => {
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
    expect(findBlockCommand('h2')).toMatchObject({ type: 'heading', headingLevel: 2 });
    expect(findBlockCommand('bold')).toBeNull();
    expect(isBlockCommand('codeBlock')).toBe(true);
    expect(isBlockCommand('code')).toBe(false);
    expect(isInlineFormatCommand('h2')).toBe(true);
    expect(isInlineFormatCommand('callout')).toBe(false);

    const inlineRouter = { applyInline: vi.fn(), convertBlock: vi.fn() };
    routeEditorCommand('bold', inlineRouter);
    expect(inlineRouter.applyInline).toHaveBeenCalledWith('bold');
    expect(inlineRouter.convertBlock).not.toHaveBeenCalled();

    const blockRouter = { applyInline: vi.fn(), convertBlock: vi.fn() };
    routeEditorCommand('codeBlock', blockRouter);
    expect(blockRouter.convertBlock).toHaveBeenCalledWith('codeBlock');
    expect(blockRouter.applyInline).not.toHaveBeenCalled();
  });
});
