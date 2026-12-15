// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  type Block,
  type ContentBlock,
  createContentBlock,
  createRowBlock,
  INSERTABLE_BLOCK_TYPES,
  type InsertableBlockType,
  parseHtml,
  renderBlockDocument,
  renderBlocksForEmail,
  serializeBlocks,
} from '@/lib/blocks';

function sampleBlock(type: InsertableBlockType): ContentBlock {
  const block = createContentBlock(type, { id: `sample-${type}` });
  switch (block.type) {
    case 'paragraph':
      return {
        ...block,
        html: 'Intro <strong>bold</strong> with <a href="/events">events</a>.',
      };
    case 'heading':
      return { ...block, level: 2, html: 'This month' };
    case 'bulletList':
      return { ...block, items: ['One &amp; two', 'Three &lt; four'] };
    case 'orderedList':
      return { ...block, items: ['Step one', 'Step two'] };
    case 'quote':
      return { ...block, html: 'A constituent quote.' };
    case 'callout':
      return {
        ...block,
        tone: 'warning',
        html: 'Callout <strong>Alert</strong> with <a href="/news">news</a>',
      };
    case 'code':
      return { ...block, text: 'const x = 1 < 2;' };
    case 'image':
      return {
        ...block,
        src: 'https://example.org/rally.jpg',
        alt: 'Rally at the park',
        caption: 'Spring rally',
        width: 1200,
        height: 800,
      };
    case 'table':
      return {
        ...block,
        head: ['Name', 'Role'],
        rows: [
          ['Erin', 'Lead'],
          ['Maya', 'Volunteer'],
        ],
      };
    case 'button':
      return { ...block, label: 'Take Action', href: '/take-action' };
    default:
      return block;
  }
}

function sampleDocument(): Block[] {
  const blocks: Block[] = INSERTABLE_BLOCK_TYPES.map(sampleBlock);
  blocks.push({
    id: 'raw',
    type: 'unsupported',
    html: '<dl><dt>Legacy</dt><dd>Archived note</dd></dl>',
  });
  const row = createRowBlock('row', 2);
  const left = createContentBlock('paragraph', { id: 'row-left' });
  const right = createContentBlock('paragraph', { id: 'row-right' });
  if (left.type !== 'paragraph' || right.type !== 'paragraph') {
    throw new Error('expected paragraph starters');
  }
  left.html = 'Left column';
  right.html = 'Right column';
  row.columns[0].blocks.push(left);
  row.columns[1].blocks.push(right);
  blocks.push(row);
  return blocks;
}

describe('the shared block renderer', () => {
  it.each(INSERTABLE_BLOCK_TYPES)(
    'renders %s for web and email from its one definition',
    (type) => {
      const block = sampleBlock(type);
      const stored = serializeBlocks([block]);
      const parsed = parseHtml(stored);

      expect(parsed.some((item) => item.type === type)).toBe(true);
      expect(renderBlockDocument(stored, 'web')).toEqual({ html: stored });

      const email = renderBlockDocument(stored, 'email');
      expect(email).toEqual({ text: renderBlocksForEmail(parsed) });
      if (type === 'divider') {
        expect(email.text).toBe('');
      } else {
        expect(email.text.length).toBeGreaterThan(0);
      }
    }
  );

  it('renders the whole block model for email, including rows and preserved markup', () => {
    const blocks = sampleDocument();
    const stored = serializeBlocks(blocks);
    const email = renderBlockDocument(stored, 'email');

    expect(renderBlockDocument(stored, 'web')).toEqual({ html: stored });
    expect(email).toEqual({ text: expect.any(String) });
    expect(email.text).toContain('This month');
    expect(email.text).toContain('Intro bold with events (/events).');
    expect(email.text).toContain('- One & two');
    expect(email.text).toContain('- Three < four');
    expect(email.text).toContain('1. Step one');
    expect(email.text).toContain('A constituent quote.');
    expect(email.text).toContain('Callout Alert with news (/news)');
    expect(email.text).toContain('const x = 1 < 2;');
    expect(email.text).toContain('Rally at the park\nSpring rally');
    expect(email.text).toContain('Name | Role\nErin | Lead\nMaya | Volunteer');
    expect(email.text).toContain('Take Action (/take-action)');
    expect(email.text).toContain('Left column\n\nRight column');
    expect(email.text).toContain('Legacy\n\nArchived note');
    expect(email.text).not.toMatch(/<\/?[a-z][^>]*>/i);
  });

  it('parses every block without DOMParser in the node runtime', () => {
    expect(typeof DOMParser).toBe('undefined');
    const blocks = sampleDocument();
    const stored = serializeBlocks(blocks);
    const parsed = parseHtml(stored);
    const leafTypes = parsed.filter((block) => block.type !== 'row').map((block) => block.type);

    expect(leafTypes).toEqual([...INSERTABLE_BLOCK_TYPES, 'unsupported']);
    const row = parsed.at(-1);
    expect(row?.type).toBe('row');
    if (row?.type === 'row') {
      expect(row.columns.map((column) => column.blocks.map((block) => block.type))).toEqual([
        ['paragraph'],
        ['paragraph'],
      ]);
    }
  });

  it('keeps legacy plain-text bodies outside the block model', () => {
    const legacy = 'First paragraph.\n\nSecond paragraph.';
    expect(renderBlockDocument(legacy, 'web')).toEqual({ html: legacy });
    expect(renderBlockDocument(legacy, 'email')).toEqual({ text: legacy });
    expect(renderBlockDocument('   ', 'email')).toEqual({ text: '' });
  });

  it('preserves migrated wrappers on web while still renders them as email text', () => {
    const wrapped = '<div><p>Wrapped legacy copy.</p></div>';
    expect(renderBlockDocument(wrapped, 'web')).toEqual({ html: wrapped });
    expect(renderBlockDocument(wrapped, 'email').text).toBe('Wrapped legacy copy.');
  });

  it('strips closed and unclosed scripts and styles from email copy', () => {
    const closed = renderBlockDocument(
      '<p>Visible copy.</p><script>alert("secret")</script><style>.hidden{}</style>',
      'email'
    );
    expect(closed.text).toBe('Visible copy.');
    expect(closed.text).not.toContain('secret');
    expect(closed.text).not.toContain('hidden');

    expect(renderBlockDocument('<p>Before<script>alert(1)', 'email').text).toBe('Before');
    expect(renderBlockDocument('<p>Visible<style>.hidden{}</p>', 'email').text).toBe('Visible');
  });

  it('decodes named entities in email copy', () => {
    expect(
      renderBlockDocument('<p>It&rsquo;s here &mdash; go &hellip; &copy; Caf&eacute;</p>', 'email')
        .text
    ).toBe('It\u2019s here \u2014 go \u2026 \u00A9 Caf\u00E9');
    expect(renderBlockDocument('<ul><li>Caf&eacute; &mdash; one</li></ul>', 'email').text).toBe(
      '- Caf\u00E9 \u2014 one'
    );
  });

  it('trims empty trailing table cells without dangling pipes', () => {
    const table: Block = {
      id: 'table',
      type: 'table',
      head: ['Name', 'Role', 'Notes'],
      rows: [
        ['Erin', '', ''],
        ['Maya', 'Volunteer', ''],
      ],
    };
    expect(renderBlockDocument(serializeBlocks([table]), 'email').text).toBe(
      'Name | Role | Notes\nErin\nMaya | Volunteer'
    );
  });
});
