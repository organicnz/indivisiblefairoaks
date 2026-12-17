// @vitest-environment jsdom-same-realm
import { act, type RefObject } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT_IMAGE_ACCEPT } from '@/lib/content-image';
import { ComposerBlockForm } from '../ComposerBlockForm';
import type { ComposerBlock } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const renderProps = {
  updateBlock: vi.fn(),
  activeTokenBlockId: null as string | null,
  setActiveTokenBlockId: vi.fn(),
  tokenPickerRef: { current: null } as RefObject<HTMLDivElement | null>,
  tokenTriggerRef: { current: null } as RefObject<HTMLButtonElement | null>,
  insertTokenIntoBlock: vi.fn(),
  openMediaLibraryForBlock: vi.fn(),
  uploadingBlockId: null as string | null,
  handleQuickUploadForBlock: vi.fn(),
};

describe('ComposerBlockForm dispatcher', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
    renderProps.activeTokenBlockId = null;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const renderBlock = (block: ComposerBlock, overrides: Partial<typeof renderProps> = {}) => {
    act(() => {
      root.render(<ComposerBlockForm {...renderProps} {...overrides} block={block} />);
    });
  };

  it.each<[ComposerBlock, string]>([
    [{ id: 'b_1', type: 'header', eyebrow: '', heading: 'Title', level: 1 }, 'Eyebrow Badge'],
    [{ id: 'b_2', type: 'text', content: 'Body' }, 'Message Content'],
    [
      { id: 'b_3', type: 'image', url: 'https://example.com/a.jpg', alt: '', alignment: 'center' },
      'Browse Storage',
    ],
    [{ id: 'b_4', type: 'quote', quote: 'Quote', author: 'Author' }, 'Quote Copy'],
    [{ id: 'b_5', type: 'stat', value: '42', label: 'People' }, 'Stat / Metric'],
    [{ id: 'b_6', type: 'list', style: 'bullet', items: ['One'] }, 'List Items'],
    [
      {
        id: 'b_7',
        type: 'social',
        channels: [{ platform: 'website', url: 'https://example.com', label: 'Site' }],
      },
      'Section Heading',
    ],
    [
      { id: 'b_8', type: 'callout', variant: 'info', title: 'Note', text: 'Details' },
      'Callout Header',
    ],
    [{ id: 'b_9', type: 'button', label: 'RSVP', url: 'https://example.com' }, 'Button Label'],
    [{ id: 'b_10', type: 'event', title: 'Rally', date: 'Sat', location: 'Park' }, 'Event Title'],
    [
      { id: 'b_11', type: 'signoff', closing: 'In solidarity,', sender: 'Team' },
      'Closing Salutation',
    ],
  ])('renders the dedicated form for %s block types', (block, expectedText) => {
    renderBlock(block);
    expect(container.textContent).toContain(expectedText);
  });

  it('renders the divider block affordance without form fields', () => {
    renderBlock({ id: 'b_12', type: 'divider' });
    expect(container.querySelector('.h-px')).not.toBeNull();
  });

  it('updates header fields and delegates image accept, browse and merge-tag actions', () => {
    renderBlock({ id: 'b_1', type: 'header', eyebrow: '', heading: 'Old', level: 1 });
    const heading = container.querySelector<HTMLInputElement>('input[type="text"]:nth-of-type(2)');
    const inputs = container.querySelectorAll<HTMLInputElement>('input[type="text"]');
    expect(inputs).toHaveLength(2);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(inputs[1], 'New');
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      heading?.dispatchEvent(new Event('noop'));
    });
    expect(renderProps.updateBlock).toHaveBeenCalledWith('b_1', { heading: 'New' });

    renderBlock({
      id: 'b_3',
      type: 'image',
      url: 'https://example.com/a.jpg',
      alt: '',
      alignment: 'center',
    });
    expect(container.querySelector<HTMLInputElement>('input[type="file"]')?.accept).toBe(
      CONTENT_IMAGE_ACCEPT
    );
    act(() => {
      container.querySelector<HTMLButtonElement>('button')?.click();
    });
    expect(renderProps.openMediaLibraryForBlock).toHaveBeenCalledWith('b_3');

    const tokenProps = {
      activeTokenBlockId: 'b_2',
      setActiveTokenBlockId: vi.fn(),
      insertTokenIntoBlock: vi.fn(),
    };
    renderBlock({ id: 'b_2', type: 'text', content: 'Body' }, tokenProps);
    const tagButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-testid="merge-tag-menu"] button')
    );
    expect(tagButtons.length).toBeGreaterThan(0);
    act(() => {
      tagButtons[0]?.click();
    });
    expect(tokenProps.insertTokenIntoBlock).toHaveBeenCalledWith('b_2', '{{first_name}}');
  });
});
