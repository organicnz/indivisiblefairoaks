// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLOCK_TEMPLATES, BlockLibraryModal } from '@/components/visual-edit/BlockLibraryModal';
import { type Block, validateLeafBlock } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('BlockLibraryModal', () => {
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
    vi.restoreAllMocks();
  });

  it('renders nothing when closed', async () => {
    await act(async () => {
      root.render(<BlockLibraryModal open={false} onClose={vi.fn()} onInsertBlock={vi.fn()} />);
    });
    expect(document.body.textContent).not.toContain('Visual Composer Element Library');
  });

  it('focuses search on open and restores the opener on close', async () => {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.textContent = 'Open element library';
    document.body.append(opener);
    opener.focus();

    const onClose = vi.fn();
    try {
      await act(async () => {
        root.render(<BlockLibraryModal open={true} onClose={onClose} onInsertBlock={vi.fn()} />);
      });

      const search = document.querySelector<HTMLInputElement>(
        'input[aria-label="Search elements"]'
      );
      expect(search).not.toBeNull();
      expect(document.activeElement).toBe(search);

      await act(async () => {
        root.render(<BlockLibraryModal open={false} onClose={onClose} onInsertBlock={vi.fn()} />);
      });
      expect(document.activeElement).toBe(opener);
    } finally {
      opener.remove();
    }
  });

  it('every library template creates a block the block model accepts', () => {
    for (const template of BLOCK_TEMPLATES) {
      const block = { id: template.id, ...template.createBlock() } as Block;
      if (block.type === 'row') {
        // A row is a container, not a leaf. Accept its own contract: the
        // parser's column range, unique column ids, and leaves that validate.
        expect(block.columns.length, template.title).toBeGreaterThanOrEqual(1);
        expect(block.columns.length, template.title).toBeLessThanOrEqual(3);
        expect(new Set(block.columns.map((column) => column.id)).size, template.title).toBe(
          block.columns.length
        );
        for (const column of block.columns) {
          for (const child of column.blocks) {
            const childResult = validateLeafBlock(child);
            expect(
              childResult.ok,
              `${template.title}: ${childResult.ok ? '' : childResult.reason}`
            ).toBe(true);
          }
        }
        continue;
      }
      const result = validateLeafBlock(block);
      expect(result.ok, `${template.title}: ${result.ok ? '' : result.reason}`).toBe(true);
    }
  });

  it('renders modal title, category filters, and element templates when open', async () => {
    await act(async () => {
      root.render(<BlockLibraryModal open={true} onClose={vi.fn()} onInsertBlock={vi.fn()} />);
    });

    expect(document.body.textContent).toContain('Visual Composer Element Library');
    expect(document.body.textContent).toContain('Typography');
    expect(document.body.textContent).toContain('Media');
    expect(document.body.textContent).toContain('Action');
    expect(document.body.textContent).toContain('Structure');
    expect(document.body.textContent).toContain('Hero Heading H1');
    expect(document.body.textContent).toContain('Heading H2');
    expect(document.body.textContent).toContain('Detail Heading H4');
    expect(document.body.textContent).toContain('Supabase S3 Image');
    expect(document.body.textContent).toContain('Action Button CTA');
    expect(document.body.textContent).toContain('Grassroots Donation CTA');
    expect(document.body.textContent).toContain('Pro Organizer Tip');
  });

  it('filters templates when typing in search input', async () => {
    await act(async () => {
      root.render(<BlockLibraryModal open={true} onClose={vi.fn()} onInsertBlock={vi.fn()} />);
    });

    const searchInput = document.querySelector<HTMLInputElement>('input[type="text"]');
    expect(searchInput).not.toBeNull();

    if (searchInput) {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) {
          setter.call(searchInput, 'table');
        }
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        searchInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    expect(document.body.textContent).toContain('Data Table Grid');
    expect(document.body.textContent).not.toContain('Heading H2');
  });

  it('calls onInsertBlock and onClose when template card is clicked', async () => {
    const onInsertBlock = vi.fn();
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        <BlockLibraryModal
          open={true}
          onClose={onClose}
          onInsertBlock={onInsertBlock}
          insertTargetIndex={2}
        />
      );
    });

    const headingCard = Array.from(document.querySelectorAll('h3')).find(
      (h) => h.textContent?.trim() === 'Heading H2'
    );
    expect(headingCard).toBeDefined();

    const cardButton = headingCard?.closest('button');
    expect(cardButton).toBeDefined();

    await act(async () => {
      cardButton?.click();
    });

    expect(onInsertBlock).toHaveBeenCalledTimes(1);
    expect(onInsertBlock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'h2', title: 'Heading H2' }),
      2
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
