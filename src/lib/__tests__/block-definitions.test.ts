// @vitest-environment jsdom-same-realm
import { describe, expect, it } from 'vitest';
import {
  type Block,
  blockDefinitionFor,
  blockText,
  type ContentBlock,
  createContentBlock,
  createRowBlock,
  INSERTABLE_BLOCK_TYPES,
  isLeafBlockPopulated,
  LEAF_BLOCK_TYPES,
  type LeafBlockType,
  leafBlockContentText,
  parseHtml,
  renderLeafBlock,
  serializeBlocks,
  validateLeafBlock,
} from '@/lib/blocks';
import { sanitizeWPContent } from '@/lib/sanitize';

/** Block identity is session-scoped and irrelevant to round-trip equality. */
function withoutIds(blocks: Block[]) {
  return blocks.map(({ id: _id, ...rest }) => rest);
}

function sampleBlock(type: LeafBlockType): ContentBlock {
  if (type === 'unsupported') {
    return { id: 'raw', type: 'unsupported', html: '<dl><dt>Archived note</dt></dl>' };
  }
  const created = createContentBlock(type);
  if (created.type === 'image') {
    return { ...created, src: 'https://example.org/rally.jpg', alt: 'Rally' };
  }
  return created;
}

const INVALID: Partial<Record<LeafBlockType, ContentBlock>> = {
  paragraph: { id: 'bad', type: 'paragraph', html: null as unknown as string },
  heading: { id: 'bad', type: 'heading', level: 9 as 2, html: 'Bad level' },
  bulletList: { id: 'bad', type: 'bulletList', items: null as unknown as string[] },
  orderedList: { id: 'bad', type: 'orderedList', items: [1 as unknown as string] },
  quote: { id: 'bad', type: 'quote', html: null as unknown as string },
  callout: {
    id: 'bad',
    type: 'callout',
    tone: 'chartreuse' as 'info',
    html: 'Bad tone',
  },
  code: { id: 'bad', type: 'code', text: null as unknown as string },
  image: {
    id: 'bad',
    type: 'image',
    src: null as unknown as string,
    alt: '',
    caption: '',
    width: null,
    height: null,
  },
  table: { id: 'bad', type: 'table', head: 'A' as unknown as string[], rows: [] },
  button: {
    id: 'bad',
    type: 'button',
    label: 'Bad',
    href: null as unknown as string,
  },
  unsupported: { id: 'bad', type: 'unsupported', html: null as unknown as string },
};

describe('the one definition per block type', () => {
  it('registers every leaf type exactly once', () => {
    expect([...LEAF_BLOCK_TYPES].sort()).toEqual(
      [
        'paragraph',
        'heading',
        'bulletList',
        'orderedList',
        'quote',
        'callout',
        'code',
        'image',
        'divider',
        'table',
        'button',
        'unsupported',
      ].sort()
    );
  });

  it.each(LEAF_BLOCK_TYPES)('%s validates, renders and reads its own sample', (type) => {
    const block = sampleBlock(type);
    const definition = blockDefinitionFor(type);

    expect(definition.type).toBe(type);
    expect(definition.label.length).toBeGreaterThan(0);
    expect(definition.sectionLabel.length).toBeGreaterThan(0);
    expect(definition.hint.length).toBeGreaterThan(0);
    expect(definition.validate(block)).toEqual({ ok: true });
    expect(validateLeafBlock(block)).toEqual({ ok: true });
    expect(isLeafBlockPopulated(block)).toBe(true);

    const html = renderLeafBlock(block);
    expect(html.length).toBeGreaterThan(0);
    expect(serializeBlocks([block])).toBe(html);
    expect(withoutIds(parseHtml(html))).toEqual(withoutIds([block]));
  });

  it.each(INSERTABLE_BLOCK_TYPES)('%s survives the save sanitizer', (type) => {
    const block = sampleBlock(type);
    const saved = serializeBlocks([block]);

    expect(sanitizeWPContent(saved)).toBe(saved);
    expect(withoutIds(parseHtml(sanitizeWPContent(saved)))).toEqual(withoutIds([block]));
  });

  it('unwraps an unsupported block to its text in the save sanitizer', () => {
    // The sanitizer has no allowlist entry for a legacy wrapper. It removes the
    // wrapper rather than the copy, so a definition list still reads as text.
    const saved = serializeBlocks([sampleBlock('unsupported')]);
    expect(sanitizeWPContent(saved)).toBe('Archived note');
  });

  it('keeps a row and its columns through the save sanitizer', () => {
    const row = createRowBlock('row', 2);
    row.columns[0].blocks.push(createContentBlock('paragraph', { id: 'p' }));
    row.columns[1].blocks.push(createContentBlock('bulletList', { id: 'list' }));

    const saved = serializeBlocks([row]);
    expect(sanitizeWPContent(saved)).toBe(saved);

    const parsed = parseHtml(saved);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].type).toBe('row');
    if (parsed[0].type === 'row') {
      expect(parsed[0].columns.map((column) => column.blocks.map((block) => block.type))).toEqual([
        ['paragraph'],
        ['bulletList'],
      ]);
    }
  });

  it.each(LEAF_BLOCK_TYPES)(
    '%s keeps its text and conversion content in the definition',
    (type) => {
      const block = sampleBlock(type);
      const definition = blockDefinitionFor(type);

      expect(leafBlockContentText(block)).toBe(definition.contentText(block));
      expect(blockText(block)).toBe(definition.text(block));
      if (type !== 'divider') {
        expect(definition.text(block).trim().length).toBeGreaterThan(0);
      }
    }
  );

  it.each(INSERTABLE_BLOCK_TYPES.filter((type) => type !== 'divider'))(
    '%s rejects a malformed block',
    (type) => {
      const block = INVALID[type];
      if (!block) throw new Error(`missing invalid sample for ${type}`);
      expect(blockDefinitionFor(type).validate(block as never)).toMatchObject({ ok: false });
      expect(validateLeafBlock(block)).toMatchObject({ ok: false });
    }
  );

  it('creates blank and sample content through the same factory', () => {
    for (const type of INSERTABLE_BLOCK_TYPES) {
      const blank = createContentBlock(type, { seed: 'blank' });
      const sample = createContentBlock(type, { seed: 'sample' });
      expect(blank.type).toBe(type);
      expect(sample.type).toBe(type);
      expect(blank.id).not.toBe(sample.id);
    }
  });

  it('creates a callout with the chosen tone', () => {
    expect(createContentBlock('callout', { seed: 'blank', tone: 'warning' })).toMatchObject({
      type: 'callout',
      tone: 'warning',
    });
  });
});
