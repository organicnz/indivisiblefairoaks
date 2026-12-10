// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockBody } from '@/components/admin/content/BlockBody';
import { INLINE_BLOCK_MODULES } from '@/components/admin/content/blocks/registry';
import { LeafContentStudio } from '@/components/visual-edit/composer/content/LeafContentStudio';
import { LEAF_INSPECTOR_MODULES } from '@/components/visual-edit/composer/content/leaf-modules';
import {
  type ContentBlock,
  createContentBlock,
  type LeafBlockType,
  resetBlockIds,
} from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LEAF_TYPES: readonly LeafBlockType[] = [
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
];

describe('content block module registries', () => {
  it('registers an inline editor for every leaf type shared by pages, posts and bulletins', () => {
    expect(Object.keys(INLINE_BLOCK_MODULES).sort()).toEqual([...LEAF_TYPES].sort());
    for (const type of LEAF_TYPES) {
      expect(INLINE_BLOCK_MODULES[type]).toBeTypeOf('function');
    }
  });

  it('registers a visual inspector for every leaf type', () => {
    expect(Object.keys(LEAF_INSPECTOR_MODULES).sort()).toEqual([...LEAF_TYPES].sort());
    for (const type of LEAF_TYPES) {
      expect(LEAF_INSPECTOR_MODULES[type]).toBeTypeOf('function');
    }
  });
});

const SAMPLE_BLOCKS: readonly ContentBlock[] = [
  { id: 'p', type: 'paragraph', html: 'Paragraph copy' },
  { id: 'h', type: 'heading', level: 2, html: 'Heading copy' },
  { id: 'ul', type: 'bulletList', items: ['Bullet copy'] },
  { id: 'ol', type: 'orderedList', items: ['Ordered copy'] },
  { id: 'q', type: 'quote', html: 'Quote copy' },
  { id: 'c', type: 'callout', tone: 'info', html: 'Callout copy' },
  { id: 'code', type: 'code', text: 'Code copy' },
  {
    id: 'img',
    type: 'image',
    src: '',
    alt: 'Image alt',
    caption: '',
    width: null,
    height: null,
  },
  { id: 'hr', type: 'divider' },
  { id: 'table', type: 'table', head: ['Table head'], rows: [['Cell copy']] },
  { id: 'button', type: 'button', label: 'Button copy', href: '/contact' },
  { id: 'raw', type: 'unsupported', html: '<dl><dt>Raw copy</dt></dl>' },
];

/** Every module renders its block-type menu; a swapped entry shows the wrong label. */
const INLINE_LABEL: Record<LeafBlockType, string> = {
  paragraph: 'Text',
  heading: 'Heading',
  bulletList: 'Bulleted list',
  orderedList: 'Numbered list',
  quote: 'Quote',
  callout: 'Callout',
  code: 'Code',
  image: 'Image',
  divider: 'Divider',
  table: 'Table',
  button: 'Call to action',
  unsupported: 'Unsupported markup',
};

const INSPECTOR_COPY: Record<LeafBlockType, string> = {
  paragraph: 'Paragraph',
  heading: 'Heading Level',
  bulletList: 'List Items',
  orderedList: 'List Items',
  quote: 'Quote Content',
  callout: 'Callout Tone',
  code: 'Code Snippet',
  image: 'Image URL',
  divider: 'Horizontal Section Divider',
  table: 'Table Data Studio',
  button: 'Button Label',
  unsupported: 'Raw HTML Markup',
};

describe('content block module wiring', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });

  it.each(SAMPLE_BLOCKS)('renders the $type inline module through BlockBody', (block) => {
    act(() => {
      root.render(
        <BlockBody
          block={block}
          index={0}
          registerRef={() => () => undefined}
          onInput={vi.fn()}
          onKeyDown={vi.fn()}
          onUpdate={vi.fn()}
          registerRegion={vi.fn()}
          onOpenLinkEditor={vi.fn()}
          onCloseLinkEditor={vi.fn()}
          onApplyLink={() => null}
          onRemoveLink={vi.fn()}
          linkEditorOpen={false}
          linkEditorHref=""
          onPickBlock={vi.fn()}
        />
      );
    });

    if (block.type === 'divider') expect(container.querySelector('hr')).not.toBeNull();
    expect(container.textContent).toContain(INLINE_LABEL[block.type]);
  });

  it.each(SAMPLE_BLOCKS)('renders the $type visual module through LeafContentStudio', (block) => {
    act(() => {
      root.render(<LeafContentStudio currentBlock={block} setCurrentBlock={vi.fn()} />);
    });

    expect(container.textContent).toContain(INSPECTOR_COPY[block.type]);
  });
});

describe('shared content block factory', () => {
  it('starts inline blocks blank so the caret is the only placeholder', () => {
    resetBlockIds();
    expect(createContentBlock('paragraph', { id: 'p', seed: 'blank' })).toEqual({
      id: 'p',
      type: 'paragraph',
      html: '',
    });
    expect(createContentBlock('heading', { id: 'h', seed: 'blank' })).toMatchObject({ html: '' });
    expect(createContentBlock('bulletList', { id: 'ul', seed: 'blank' })).toMatchObject({
      items: [''],
    });
    expect(createContentBlock('image', { id: 'img', seed: 'blank' })).toMatchObject({ alt: '' });
  });

  it('keeps sample copy for the visual composer', () => {
    expect(createContentBlock('heading', { id: 'h' })).toMatchObject({
      html: 'New Section Heading',
    });
    expect(createContentBlock('button', { id: 'b' })).toMatchObject({
      label: 'Take Action',
      href: '/take-action',
    });
  });

  it('carries a chosen callout tone into a blank block', () => {
    expect(createContentBlock('callout', { id: 'c', seed: 'blank', tone: 'warning' })).toEqual({
      id: 'c',
      type: 'callout',
      tone: 'warning',
      html: '',
    });
  });
});
