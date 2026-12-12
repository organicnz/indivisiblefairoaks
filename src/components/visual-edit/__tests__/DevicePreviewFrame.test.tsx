// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DevicePreviewFrame } from '@/components/visual-edit/composer/DevicePreviewFrame';
import type { Block } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('DevicePreviewFrame', () => {
  let container: HTMLDivElement;
  let root: Root;

  const mockBlock: Block = {
    id: 'block-1',
    type: 'heading',
    level: 2,
    html: 'Test Headline Preview',
  };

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

  it('renders device buttons and theme toggles', async () => {
    const setPreviewDevice = vi.fn();
    const setPreviewTheme = vi.fn();

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={setPreviewDevice}
          previewTheme="system"
          setPreviewTheme={setPreviewTheme}
          compiledClassNames="p-4 bg-transparent"
          currentBlock={mockBlock}
        />
      );
    });

    expect(container.textContent).toContain('Live Mini-Preview (block)');
    expect(container.textContent).toContain('Desk');
    expect(container.textContent).toContain('Tab');
    expect(container.textContent).toContain('Mob');
    expect(container.textContent).toContain('Test Headline Preview');

    // Click dark theme preview button
    const darkBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Preview in Dark mode"]'
    );
    expect(darkBtn).not.toBeNull();
    await act(async () => {
      darkBtn?.click();
    });
    expect(setPreviewTheme).toHaveBeenCalledWith('dark');
  });

  it('applies data-theme attribute when a theme is pinned', async () => {
    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="section"
          previewDevice="mobile"
          setPreviewDevice={vi.fn()}
          previewTheme="light"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={mockBlock}
        />
      );
    });

    const themedContainer = container.querySelector('[data-theme="light"]');
    expect(themedContainer).not.toBeNull();
  });

  it('renders decorative badge ribbon and tone lock indicator when styles are provided', async () => {
    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={mockBlock}
          styles={
            {
              themeMode: 'dark',
              badgeText: 'HOT UPDATE',
              badgeTone: 'emerald',
              badgePosition: 'top-right',
            } as unknown as import('@/types/unified').VisualComposerStyles
          }
        />
      );
    });

    expect(container.textContent).toContain('Tone: dark');
    const badgeRibbon = container.querySelector('[data-testid="preview-badge-ribbon"]');
    expect(badgeRibbon).not.toBeNull();
    expect(badgeRibbon?.textContent).toBe('HOT UPDATE');

    const themeModeContainer = container.querySelector('[data-theme-mode="dark"]');
    expect(themeModeContainer).not.toBeNull();
  });

  it('previews the copy, not the markup', async () => {
    const richHeading: Block = {
      id: 'block-rich',
      type: 'heading',
      level: 2,
      html: '<strong>Bold</strong> mission &amp; more',
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={richHeading}
        />
      );
    });

    const body = container.querySelector('[data-testid="composer-preview-body"]');
    expect(body?.textContent).toContain('Bold mission & more');
    expect(body?.textContent).not.toContain('<strong>');
  });

  it('previews table cell marks instead of stripping them', async () => {
    const table: Block = {
      id: 'table-rich',
      type: 'table',
      head: ['<strong>Event</strong>'],
      rows: [
        ['<strong><em><a href="/news">Community Rally today</a></em></strong>', 'Nov 2, 10:00 AM'],
      ],
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={table}
        />
      );
    });

    const preview = container.querySelector('[data-testid="composer-preview-body"]');
    const cell = preview?.querySelector('tbody td');
    expect(cell?.querySelector('strong')?.textContent).toBe('Community Rally today');
    expect(cell?.querySelector('em')?.textContent).toBe('Community Rally today');
    expect(cell?.querySelector('a')?.getAttribute('href')).toBe('/news');
    expect(cell?.querySelector('a')?.textContent).toBe('Community Rally today');
    expect(preview?.querySelector('thead strong')?.textContent).toBe('Event');
    expect(preview?.querySelectorAll('td')[1]?.textContent).toBe('Nov 2, 10:00 AM');
  });

  it('previews inline marks in a paragraph', async () => {
    const paragraph: Block = {
      id: 'paragraph-marks',
      type: 'paragraph',
      html: '<strong>Bold</strong> and <em>italic</em> with <a href="/news">news</a>',
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={paragraph}
        />
      );
    });

    const body = container.querySelector('[data-testid="composer-preview-body"]');
    expect(body?.querySelector('strong')?.textContent).toBe('Bold');
    expect(body?.querySelector('em')?.textContent).toBe('italic');
    expect(body?.querySelector('a')?.getAttribute('href')).toBe('/news');
    expect(body?.textContent).toContain('Bold and italic with news');
  });

  it('previews inline marks in a list item', async () => {
    const list: Block = {
      id: 'list-marks',
      type: 'bulletList',
      items: ['<strong>First</strong> item', '<a href="/events">Events</a>'],
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={list}
        />
      );
    });

    const items = container.querySelectorAll('[data-testid="composer-preview-body"] li');
    expect(items[0]?.querySelector('strong')?.textContent).toBe('First');
    expect(items[1]?.querySelector('a')?.getAttribute('href')).toBe('/events');
  });

  it('drops hostile stored table markup in the preview', async () => {
    const table: Block = {
      id: 'table-hostile',
      type: 'table',
      head: ['Name'],
      rows: [
        [
          '<span onclick="steal()">Safe</span><script>alert(1)</script> ' +
            '<a href="javascript:alert(1)">bad</a>',
          'neighbour',
        ],
      ],
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={table}
        />
      );
    });

    const cell = container.querySelector('[data-testid="composer-preview-body"] tbody td');
    expect(cell?.textContent).toContain('Safe');
    expect(cell?.textContent).toContain('bad');
    expect(cell?.querySelector('script')).toBeNull();
    expect(cell?.querySelector('[onclick]')).toBeNull();
    expect(cell?.querySelector('a')).toBeNull();
  });

  it('previews the shape of a button, a list and a divider', async () => {
    const button: Block = { id: 'b', type: 'button', label: 'Join the chapter', href: '/join' };
    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={button}
        />
      );
    });
    expect(container.textContent).toContain('Join the chapter');

    const list: Block = {
      id: 'l',
      type: 'bulletList',
      items: ['First action', 'Second action', 'Third action', 'Fourth action'],
    };
    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={list}
        />
      );
    });
    expect(container.querySelectorAll('li')).toHaveLength(4);
    expect(container.textContent).toContain('First action');
    expect(container.textContent).toContain('+1 more');

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={{ id: 'd', type: 'divider' }}
        />
      );
    });
    expect(container.querySelector('hr')).not.toBeNull();
  });

  it('lets composer typography win over the heading level fallback', async () => {
    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="text-2xl font-normal"
          currentBlock={mockBlock}
        />
      );
    });

    const body = container.querySelector('[data-testid="composer-preview-body"]');
    expect(body?.className).not.toContain('text-lg');
    expect(body?.className).not.toContain('font-black');
  });

  it('keeps an empty table header in its column', async () => {
    const table: Block = {
      id: 't',
      type: 'table',
      head: ['', 'Role'],
      rows: [['Ada', 'Organizer']],
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={table}
        />
      );
    });

    const headers = container.querySelectorAll('th');
    expect(headers).toHaveLength(2);
    expect(headers[0].textContent).toBe('');
    expect(headers[1].textContent).toBe('Role');
  });

  it('resolves a relative image against the page origin', async () => {
    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={{
            id: 'img',
            type: 'image',
            src: '/media/photo.jpg',
            alt: 'Photo',
            caption: '',
            width: 640,
            height: 480,
          }}
        />
      );
    });

    const image = container.querySelector<HTMLImageElement>(
      'img[data-testid="composer-preview-image"]'
    );
    expect(image?.src).toContain(`${window.location.origin}/media/photo.jpg`);
    expect(image?.src).not.toContain('preview.invalid');
    // The preview carries the same intrinsic pair the saved renderer emits.
    expect(image?.getAttribute('width')).toBe('640');
    expect(image?.getAttribute('height')).toBe('480');
  });

  it('previews a row as columns, including a column with nothing in it yet', async () => {
    const row: Block = {
      id: 'r',
      type: 'row',
      columns: [
        { id: 'c1', blocks: [{ id: 'p', type: 'paragraph', html: 'Doors at nine.' }] },
        { id: 'c2', blocks: [] },
      ],
    };

    await act(async () => {
      root.render(
        <DevicePreviewFrame
          inspectorMode="block"
          previewDevice="desktop"
          setPreviewDevice={vi.fn()}
          previewTheme="system"
          setPreviewTheme={vi.fn()}
          compiledClassNames="p-4"
          currentBlock={row}
        />
      );
    });

    const preview = container.querySelector('[data-testid="composer-preview-row"]');
    expect(preview).not.toBeNull();
    expect(preview?.getAttribute('style')).toContain('repeat(2');
    expect(container.querySelectorAll('[data-testid^="composer-preview-column-"]')).toHaveLength(2);
    expect(container.textContent).toContain('Doors at nine.');
    expect(container.textContent).toContain('Empty column');
  });
});
