// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  composerBlockText,
  createComposerBlock,
  duplicateComposerBlock,
  insertTokenIntoComposerBlock,
  mediaAltFromFilename,
  morphComposerBlock,
  moveComposerBlock,
} from '@/components/admin/crm/composer/canvas-model';
import type { ComposerBlock } from '@/components/admin/crm/composer/types';

describe('visual composer canvas model', () => {
  it('creates each block type with its documented defaults and merges initial data', () => {
    const header = createComposerBlock('header', undefined, 'b_1');
    expect(header).toEqual({
      id: 'b_1',
      type: 'header',
      eyebrow: 'ACTION ALERT',
      heading: 'New Campaign Headline',
      level: 1,
    });
    expect(createComposerBlock('image', { url: 'https://example.com/x.jpg' }, 'b_2')).toEqual({
      id: 'b_2',
      type: 'image',
      url: 'https://example.com/x.jpg',
      alt: '',
      alignment: 'center',
    });
    expect(createComposerBlock('divider', undefined, 'b_3')).toEqual({
      id: 'b_3',
      type: 'divider',
    });
  });

  it('extracts reader prose from the prose-bearing block types only', () => {
    expect(
      composerBlockText({
        id: 'b_1',
        type: 'header',
        eyebrow: 'ALERT',
        heading: 'Rally',
      })
    ).toBe('Rally ALERT');
    expect(composerBlockText({ id: 'b_2', type: 'text', content: 'Story text' })).toBe(
      'Story text'
    );
    expect(composerBlockText({ id: 'b_3', type: 'callout', title: 'Note', text: 'Details' })).toBe(
      'Note Details'
    );
    expect(composerBlockText({ id: 'b_4', type: 'divider' })).toBe('');
  });

  it('duplicates deeply with a new id and leaves the source untouched', () => {
    const source: ComposerBlock = {
      id: 'b_1',
      type: 'list',
      style: 'bullet',
      items: ['One'],
    };
    const copy = duplicateComposerBlock(source, 'b_2');
    expect(copy).toEqual({
      id: 'b_2',
      type: 'list',
      style: 'bullet',
      items: ['One'],
    });
    expect(copy).not.toBe(source);
    if (copy.type === 'list') copy.items.push('Two');
    expect(source.type === 'list' ? source.items : []).toEqual(['One']);
  });

  it('moves adjacent blocks and refuses out-of-range moves', () => {
    const blocks: ComposerBlock[] = [
      { id: 'b_1', type: 'text', content: 'First' },
      { id: 'b_2', type: 'text', content: 'Second' },
    ];
    expect(moveComposerBlock(blocks, 0, 'down')?.map((b) => b.id)).toEqual(['b_2', 'b_1']);
    expect(moveComposerBlock(blocks, 0, 'up')).toBeNull();
    expect(moveComposerBlock(blocks, 1, 'down')).toBeNull();
  });

  it('morphs compatible text-like blocks and refuses unsupported targets', () => {
    const source: ComposerBlock = { id: 'b_1', type: 'text', content: 'Headline copy' };
    expect(morphComposerBlock(source, 'header')).toEqual({
      id: 'b_1',
      type: 'header',
      heading: 'Headline copy',
      level: 1,
    });
    expect(morphComposerBlock(source, 'callout')).toEqual({
      id: 'b_1',
      type: 'callout',
      variant: 'info',
      title: 'Note',
      text: 'Headline copy',
    });
    expect(morphComposerBlock(source, 'text')).toBeNull();
    expect(morphComposerBlock(source, 'image')).toBeNull();
  });

  it('inserts a merge token into the block copy field with the existing spacing rules', () => {
    const token = '{{first_name}}';
    expect(
      insertTokenIntoComposerBlock({ id: 'b_1', type: 'text', content: 'Hello' }, token)
    ).toEqual({ id: 'b_1', type: 'text', content: 'Hello {{first_name}} ' });
    expect(
      insertTokenIntoComposerBlock(
        { id: 'b_2', type: 'button', label: 'RSVP', url: 'https://example.com' },
        token
      )
    ).toEqual({
      id: 'b_2',
      type: 'button',
      label: 'RSVP {{first_name}}',
      url: 'https://example.com',
    });
    const divider: ComposerBlock = { id: 'b_3', type: 'divider' };
    expect(insertTokenIntoComposerBlock(divider, token)).toBe(divider);
  });

  it('derives accessible fallback alt text from a file name', () => {
    expect(mediaAltFromFilename('fair-oaks_rally.jpg')).toBe('fair oaks rally');
    expect(mediaAltFromFilename('banner.webp')).toBe('banner');
  });
});
