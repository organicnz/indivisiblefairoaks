// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  findBlockCommand,
  INLINE_EDITING_COMMANDS,
  INLINE_FORMAT_COMMANDS,
  isBlockCommand,
  isInlineFormatCommand,
  routeEditorCommand,
  VISUAL_SLASH_BLOCK_COMMANDS,
} from '@/components/editor/inline-commands';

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
    expect(INLINE_FORMAT_COMMANDS).toEqual([
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'code',
      'highlight',
      'bulletList',
      'orderedList',
      'link',
      'unlink',
      'clear',
      'editLink',
      'h2',
      'h3',
      'paragraph',
    ]);
    expect(INLINE_EDITING_COMMANDS).toEqual([
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'code',
      'highlight',
      'link',
      'unlink',
      'clear',
      'editLink',
    ]);
    expect(INLINE_EDITING_COMMANDS.every((command) => !isBlockCommand(command))).toBe(true);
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

  it('routes each toolbar command by its registry kind', () => {
    for (const command of INLINE_FORMAT_COMMANDS) {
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
