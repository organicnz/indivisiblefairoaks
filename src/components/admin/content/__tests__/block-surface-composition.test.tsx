// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockEditor } from '@/components/admin/content/BlockEditor';
import { BlockSurfaceProvider } from '@/components/editor/blocks/block-surface-context';
import { type BlockSurface, INSERTABLE_BLOCK_TYPES, surfaceById } from '@/lib/blocks';

/**
 * The shared chrome reads the surface, not a global list.
 *
 * The production registry currently enables every insertable block on every
 * text surface, so a test that opened the real menus would pass even if the
 * menus ignored the surface. These tests use a narrowed surface: if either menu
 * still read `BLOCK_DEFINITIONS`, it would list blocks the surface does not
 * enable and fail here first.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NARROW_SURFACE: BlockSurface = {
  id: 'post',
  label: 'Narrow test surface',
  blockTypes: ['paragraph', 'heading'],
  compose: true,
};

describe('block surface composition', () => {
  let container: HTMLDivElement;
  let root: Root;
  const onChange = vi.fn();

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

  const render = (surface: BlockSurface) => {
    act(() => {
      root.render(
        <BlockSurfaceProvider surface={surface}>
          <BlockEditor blocks={[{ id: 'b1', type: 'paragraph', html: '' }]} onChange={onChange} />
        </BlockSurfaceProvider>
      );
    });
  };

  const openSlashMenu = () => {
    const editable = container.querySelector('[contenteditable="true"]') as HTMLElement;
    act(() => {
      editable.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    });
    return Array.from(document.body.querySelectorAll('[role="option"]')).map((option) =>
      option.getAttribute('id')
    );
  };

  const openTypeMenu = () => {
    const trigger = Array.from(container.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-expanded') === 'false'
    );
    expect(trigger).toBeDefined();
    act(() => {
      trigger?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  };

  it('offers only the surface blocks in the slash menu', () => {
    render(NARROW_SURFACE);

    expect(openSlashMenu()).toEqual(['slash-option-paragraph', 'slash-option-heading']);
  });

  it('offers the full registry when the surface enables it', () => {
    render(surfaceById('post'));

    expect(openSlashMenu()).toEqual(INSERTABLE_BLOCK_TYPES.map((type) => `slash-option-${type}`));
  });

  it('offers only the surface blocks in the per-block type menu', () => {
    render(NARROW_SURFACE);
    openTypeMenu();

    const menuText = container.textContent ?? '';
    expect(menuText).toContain('Heading');
    expect(menuText).not.toContain('Callout');
    expect(menuText).not.toContain('Bulleted list');
  });
});
