// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BLOCK_TEMPLATES,
  type BlockTemplate,
  materializeTemplate,
} from '@/components/visual-edit/block-library-templates';
import type { Block } from '@/lib/blocks';

describe('materializeTemplate', () => {
  it('gives each insertion a fresh outer id and fresh row columns', () => {
    const template = BLOCK_TEMPLATES.find((entry) => entry.id === 'row-two-columns');
    if (!template) throw new Error('row-two-columns template is missing');

    const first = materializeTemplate(template);
    const second = materializeTemplate(template);

    expect(first.id).not.toBe(second.id);
    expect(first.type).toBe('row');
    if (first.type === 'row' && second.type === 'row') {
      expect(first.columns.map((column) => column.id)).not.toEqual(
        second.columns.map((column) => column.id)
      );
    }
  });

  it('keeps the fresh id even when a template returns one', () => {
    const template: BlockTemplate = {
      id: 'rogue',
      category: 'Typography',
      title: 'Rogue',
      description: 'A template that tries to own the outer id',
      icon: () => null,
      createBlock: () => ({ id: 'template-id', type: 'paragraph', html: 'Copy' }) as Block,
    };

    const block = materializeTemplate(template);
    expect(block.id).not.toBe('template-id');
  });
});
