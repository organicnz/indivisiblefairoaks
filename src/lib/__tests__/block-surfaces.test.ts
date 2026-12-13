// @vitest-environment jsdom-same-realm
import { describe, expect, it } from 'vitest';
import {
  BLOCK_SURFACE_IDS,
  BLOCK_SURFACES,
  type Block,
  type ContentBlock,
  createContentBlock,
  INSERTABLE_BLOCK_TYPES,
  type InsertableBlockType,
  parseHtml,
  renderLeafBlock,
  serializeBlocks,
  surfaceById,
  surfaceForContentType,
} from '@/lib/blocks';
import { CONTENT_TYPE_MODULES } from '@/lib/content-types';

/** Block identity is session-scoped and irrelevant to stored-document equality. */
function withoutIds(blocks: Block[]): unknown[] {
  return blocks.map((block) => {
    if (block.type === 'row') {
      return {
        ...block,
        id: undefined,
        columns: block.columns.map((column) => ({
          ...column,
          id: undefined,
          blocks: withoutIds(column.blocks),
        })),
      };
    }
    return { ...block, id: undefined };
  });
}

function sample(type: InsertableBlockType): ContentBlock {
  const block = createContentBlock(type, { id: `sample-${type}` });
  if (block.type === 'image') {
    return {
      ...block,
      src: 'https://example.org/rally.jpg',
      alt: 'Rally at the park',
      caption: 'Spring rally',
      width: 1200,
      height: 800,
    };
  }
  return block;
}

describe('the one surface composition', () => {
  it('declares every surface exactly once', () => {
    expect(Object.keys(BLOCK_SURFACES).sort()).toEqual([...BLOCK_SURFACE_IDS].sort());
    for (const id of BLOCK_SURFACE_IDS) {
      expect(surfaceById(id).id).toBe(id);
      expect(surfaceById(id).label.trim().length).toBeGreaterThan(0);
    }
  });

  it.each(BLOCK_SURFACE_IDS)('%s composes from insertable definitions only', (id) => {
    const surface = surfaceById(id);
    expect(surface.blockTypes.length).toBeGreaterThan(0);
    expect(new Set(surface.blockTypes).size).toBe(surface.blockTypes.length);
    expect(surface.blockTypes).not.toContain('unsupported');
    for (const type of surface.blockTypes) {
      expect(INSERTABLE_BLOCK_TYPES).toContain(type);
    }
  });

  it('enables every insertable block on at least one surface', () => {
    const enabled = new Set(BLOCK_SURFACE_IDS.flatMap((id) => [...surfaceById(id).blockTypes]));
    for (const type of INSERTABLE_BLOCK_TYPES) expect(enabled.has(type)).toBe(true);
  });

  it('currently enables all of them everywhere, so a new block reaches every surface', () => {
    // The propagation rule for today's product decision. A surface may exclude
    // a type with a documented reason; if one does, this test is the place the
    // change becomes visible, and the per-surface test above still holds it to
    // the registry.
    for (const id of BLOCK_SURFACE_IDS) {
      expect(surfaceById(id).blockTypes).toEqual([...INSERTABLE_BLOCK_TYPES]);
    }
  });

  it('maps each stored content type to its own surface', () => {
    for (const type of Object.keys(CONTENT_TYPE_MODULES)) {
      expect(surfaceForContentType(type).id).toBe(type);
    }
  });

  it('renders an unknown or missing content type as a page, like the reader', () => {
    expect(surfaceForContentType('not-a-type').id).toBe('page');
    expect(surfaceForContentType(null).id).toBe('page');
    expect(surfaceForContentType(undefined).id).toBe('page');
  });

  it('keeps the blog and news post on one surface', () => {
    const post = surfaceForContentType('post');
    expect(post.label).toContain('Blog');
    expect(post.label).toContain('news');
    // There is no separate blog route, so a second surface would be a second
    // document type rather than a second name.
    expect(Object.keys(BLOCK_SURFACES)).not.toContain('blog');
  });

  it('gives the bulletin the blocks but not the composer', () => {
    expect(surfaceById('newsletter').blockTypes).toEqual([...INSERTABLE_BLOCK_TYPES]);
    expect(surfaceById('newsletter').compose).toBe(false);
    expect(surfaceById('post').compose).toBe(true);
  });
});

describe('author to store to render on every surface', () => {
  for (const id of BLOCK_SURFACE_IDS) {
    const surface = surfaceById(id);

    it(`${id} round-trips every block it enables`, () => {
      for (const type of surface.blockTypes) {
        const block = sample(type);
        const stored = serializeBlocks([block]);

        // The save is the definition's renderer, not a surface branch.
        expect(stored).toBe(renderLeafBlock(block));

        // Store: the reader parses the saved body back into the same model.
        const parsed = parseHtml(stored);
        expect(withoutIds(parsed)).toEqual(withoutIds([block]));

        // Render again from the parsed model. A block that survives the first
        // save but not the second is a block that disappears on the next edit.
        expect(serializeBlocks(parsed)).toBe(stored);
      }
    });
  }

  it('renders the full document a surface enables, not only its first block', () => {
    for (const id of BLOCK_SURFACE_IDS) {
      const blocks = surfaceById(id).blockTypes.map(sample);
      const stored = serializeBlocks(blocks);
      const parsed = parseHtml(stored);
      expect(withoutIds(parsed)).toEqual(withoutIds(blocks));
      expect(serializeBlocks(parsed)).toBe(stored);
    }
  });
});
