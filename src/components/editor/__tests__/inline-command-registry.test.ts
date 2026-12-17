// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EDITOR_COMMAND_REGISTRY } from '@/components/editor/inline-command-registry';
import { INLINE_SURFACES } from '@/components/editor/inline-command-types';

describe('inline command registry', () => {
  it('keeps one unique entry per command id and derives slash-only block commands', () => {
    const ids = EDITOR_COMMAND_REGISTRY.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('bold');
    expect(ids).toContain('link');
    expect(ids).toContain('editLink');
    expect(ids).toContain('code');
    expect(ids).toContain('codeBlock');

    expect(INLINE_SURFACES).toEqual(['block', 'overlay', 'composer', 'table']);

    const code = EDITOR_COMMAND_REGISTRY.find((entry) => entry.id === 'code');
    const codeBlock = EDITOR_COMMAND_REGISTRY.find((entry) => entry.id === 'codeBlock');
    expect(code?.kind).toBe('inline');
    expect(codeBlock).toMatchObject({
      kind: 'block',
      type: 'code',
      shortcut: '/code',
      slashOrder: 8,
    });
    expect(codeBlock && 'toolbar' in codeBlock).toBe(false);
  });

  it('does not expose slash-only block commands on any surface', () => {
    for (const id of ['callout', 'quote', 'codeBlock', 'divider'] as const) {
      const entry = EDITOR_COMMAND_REGISTRY.find((candidate) => candidate.id === id);
      expect(entry?.capability.surfaces).toEqual({
        block: 'never',
        overlay: 'never',
        composer: 'never',
        table: 'never',
      });
    }
  });

  it('owns link ownership metadata and the editLink alias in the registry', () => {
    const link = EDITOR_COMMAND_REGISTRY.find((entry) => entry.id === 'link');
    const editLink = EDITOR_COMMAND_REGISTRY.find((entry) => entry.id === 'editLink');
    expect(link?.capability.linkOwner).toEqual({
      block: 'block-dialog',
      overlay: 'dialog',
      composer: 'dialog',
      table: 'dialog',
    });
    expect(editLink?.capability.aliasOf).toBe('link');
    expect(link?.capability.surfaces.block).toBe('surface-control');
    expect(link?.capability.surfaces.overlay).toBe('toolbar');
  });
});
