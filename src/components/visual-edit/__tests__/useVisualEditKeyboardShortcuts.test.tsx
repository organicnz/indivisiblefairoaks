// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditKeyboardShortcuts,
  type VisualEditShortcutOptions,
} from '@/components/visual-edit/useVisualEditKeyboardShortcuts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useVisualEditKeyboardShortcuts', () => {
  let container: HTMLDivElement;
  let root: Root;
  let options: VisualEditShortcutOptions;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    options = {
      enabled: true,
      isAdmin: true,
      contentRow: null,
      activeBlockIndex: 0,
      selectedBlockIds: new Set(),
      selectedBlockIndexes: new Set(),
      blocksRef: { current: [{ id: 'first' }] },
      inlineSessionRef: { current: null },
      locate: () => null,
      saveDocument: vi.fn(),
      handleUndo: vi.fn(),
      handleRedo: vi.fn(),
      handleMoveSection: vi.fn(),
      handleDuplicateSection: vi.fn(),
      handleOpenEditSection: vi.fn(),
      selectBlockOnly: vi.fn(),
      toggleBlockSelection: vi.fn(),
      clearSelection: vi.fn(),
      isVisualComposerOpen: false,
      closeVisualComposer: vi.fn(),
      openVisualComposer: vi.fn(),
      handleOpenBlockLibrary: vi.fn(),
      toggleInspector: vi.fn(),
      contextMenu: null,
      closeContextMenu: vi.fn(),
      deleteConfirmIndexes: null,
      pendingRegionSwitch: null,
      reorderConfirm: null,
      setPendingRegionSwitch: vi.fn(),
      setDeleteConfirmIndexes: vi.fn(),
      setReorderConfirm: vi.fn(),
      setCommandPaletteOpen: vi.fn(),
      setShortcutsOpen: vi.fn(),
      setDiffOpen: vi.fn(),
      setPageNavigatorOpen: vi.fn(),
      setDataPointDrawerOpen: vi.fn(),
      setA11yAuditorOpen: vi.fn(),
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditShortcutOptions }) {
    useVisualEditKeyboardShortcuts(value);
    return null;
  }

  const render = () => {
    act(() => {
      root.render(<Probe value={options} />);
    });
  };

  const press = (key: string, init: KeyboardEventInit = {}, target: EventTarget = window) => {
    act(() => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
    });
  };

  it('saves with the document command', () => {
    render();
    press('s', { metaKey: true });
    expect(options.saveDocument).toHaveBeenCalledWith('Page connected to Supabase CMS');
  });

  it('does not undo or duplicate while a field owns the keyboard', () => {
    render();
    const input = document.createElement('input');
    document.body.appendChild(input);
    press('z', { metaKey: true }, input);
    expect(options.handleUndo).not.toHaveBeenCalled();
    expect(options.handleDuplicateSection).not.toHaveBeenCalled();
    input.remove();
  });

  it('closes the context menu on Escape before any dialog handling', () => {
    options.contextMenu = { blockIndex: 0 };
    render();
    press('Escape');
    expect(options.closeContextMenu).toHaveBeenCalledWith(true);
  });
});
