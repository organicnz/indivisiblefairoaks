// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorDocumentPanel } from '@/components/visual-edit/EditorDocumentPanel';
import type {
  ImageEditSession,
  InlineEditSession,
} from '@/components/visual-edit/VisualEditOverlay';
import {
  VisualEditorSidebar,
  type VisualEditorSidebarProps,
} from '@/components/visual-edit/VisualEditorSidebar';
import type { Block } from '@/lib/blocks';
import { EMPTY_HISTORY } from '@/lib/editor-history';
import { EMPTY_SELECTION_FORMAT } from '@/lib/rich-text-format';
import type { VisualContentRow } from '@/types/unified';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('VisualEditorSidebar', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  const sampleBlocks: Block[] = [
    { id: 'b1', type: 'heading', level: 1, html: 'Civic Action' },
    { id: 'b2', type: 'paragraph', html: '<p>Join our newsletter</p>' },
  ];

  const connectedRow: VisualContentRow = {
    id: 1,
    title: 'Action Page',
    slug: 'action',
    excerpt: null,
    type: 'page',
    status: 'publish',
    body: '',
    featured_image: null,
    metadata: {},
    created_at: '2026-10-09T00:00:00Z',
    updated_at: '2026-10-09T00:00:00Z',
    published_at: '2026-10-09T00:00:00Z',
  };

  function createInlineSession(): InlineEditSession {
    return {
      blockIndex: 1,
      element: document.createElement('p'),
      initialHtml: '<p>Join our newsletter</p>',
      dataPointKey: null,
      copyRegionId: null,
      href: null,
      top: 0,
      left: 0,
    };
  }

  function createImageSession(): ImageEditSession {
    const element = document.createElement('img');
    element.src = 'https://example.com/photo.jpg';
    element.alt = 'Protest photo';
    return {
      element,
      initialSrc: element.src,
      initialAlt: element.alt,
      copyRegionId: null,
      blockIndex: 0,
      blockId: 'b1',
      imageOrdinal: 0,
      historyKey: 'image-history-1',
      writeCount: 0,
      failureKey: null,
      failedImages: [],
      baseSrc: element.src,
      baseAlt: element.alt,
    };
  }

  function createProps(
    overrides: Partial<VisualEditorSidebarProps> = {}
  ): VisualEditorSidebarProps {
    return {
      collapsed: false,
      onToggleCollapsed: vi.fn(),
      isVisualComposerOpen: false,
      documentTitle: 'Action Page',
      contentRow: null,
      blocks: sampleBlocks,
      sections: [
        {
          key: 'sec-0',
          label: 'Civic Action',
          blockIndex: 0,
          blockType: 'heading',
          domIndex: 0,
          ordinal: 1,
        },
        {
          key: 'sec-1',
          label: 'Join our newsletter',
          blockIndex: 1,
          blockType: 'paragraph',
          domIndex: 1,
          ordinal: 2,
        },
      ],
      enabledSectionKeys: new Set(['sec-0', 'sec-1']),
      dirty: false,
      savingBackend: false,
      history: EMPTY_HISTORY,
      activeBlockIndex: 0,
      pageRegions: [],
      activeRegionId: null,
      activeRegionLabel: null,
      onSetRegion: vi.fn(),
      showSectionBadges: true,
      showAllSectionBorders: false,
      showInspector: true,
      isComposerWorkspace: false,
      onToggleBadges: vi.fn(),
      onToggleFrames: vi.fn(),
      onToggleInspector: vi.fn(),
      viewportMode: 'desktop',
      deviceOrientation: 'portrait',
      onSetViewportMode: vi.fn(),
      onRotateOrientation: vi.fn(),
      themeMode: 'system',
      effectiveTheme: 'dark',
      onCycleTheme: vi.fn(),
      backendStatus: null,
      backendSummary: null,
      showHealthDetails: false,
      statusLoading: false,
      onToggleHealthDetails: vi.fn(),
      onProbeBackendHealth: vi.fn(),
      onOpenDiagnostics: vi.fn(),
      modifiedBlocks: [],
      modifiedDataPoints: [],
      inlineSession: null,
      inlineFormat: EMPTY_SELECTION_FORMAT,
      inlineCounts: { chars: 25, words: 4 },
      onApplyInlineCommand: vi.fn(),
      onInsertEmoji: vi.fn(),
      onCommitInlineEdit: vi.fn(),
      onCancelInlineEdit: vi.fn(),
      onSetLinkModal: vi.fn(),
      onToggleSlashMenu: vi.fn(),
      onInlineTextUpdated: vi.fn(),
      imageSession: null,
      isUploadingImage: false,
      onUploadClick: vi.fn(),
      onSetAltTextModal: vi.fn(),
      onCancelImageEdit: vi.fn(),
      onToggle: vi.fn(),
      onSave: vi.fn(),
      onUndo: vi.fn(),
      onRedo: vi.fn(),
      onOpenCommandPalette: vi.fn(),
      onOpenDataPointDrawer: vi.fn(),
      onOpenA11yAuditor: vi.fn(),
      onOpenDiffModal: vi.fn(),
      onOpenVisualComposer: vi.fn(),
      onOpenPageNavigator: vi.fn(),
      onOpenMedia: vi.fn(),
      onOpenSettings: vi.fn(),
      onOpenRevisions: vi.fn(),
      onOpenShortcuts: vi.fn(),
      onOpenCRM: vi.fn(),
      onNewPost: vi.fn(),
      onTogglePageStatus: vi.fn(),
      onInitializeCMSPage: vi.fn(),
      onAddBlock: vi.fn(),
      onOpenBlockLibrary: vi.fn(),
      onJumpToBlock: vi.fn(),
      onToggleSectionFrame: vi.fn(),
      onOpenEditSection: vi.fn(),
      onDuplicateSection: vi.fn(),
      onMoveSection: vi.fn(),
      onReorderSection: vi.fn(),
      onDeleteSection: vi.fn(),
      blockTypeOptions: [
        { type: 'heading', label: 'Heading' },
        { type: 'paragraph', label: 'Paragraph' },
      ],
      adminEditUrl: null,
      ...overrides,
    };
  }

  it('renders blocks list with drag handles and atomic delete actions', async () => {
    const props = createProps({ documentLoadState: 'ready' });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const blockItems = container.querySelectorAll('[data-testid="sidebar-block-item"]');
    expect(blockItems.length).toBe(2);

    const dragHandles = container.querySelectorAll('span[draggable="true"]');
    expect(dragHandles.length).toBe(2);

    const deleteButtons = container.querySelectorAll('button[aria-label^="Delete block"]');
    expect(deleteButtons.length).toBe(2);
  });

  it('invokes onReorderSection when dropping a block item onto another', async () => {
    const onReorder = vi.fn();
    const props = createProps({ documentLoadState: 'ready', onReorderSection: onReorder });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const blockItems = container.querySelectorAll('[data-testid="sidebar-block-item"]');
    const dragHandle = blockItems[0]?.querySelector('span[draggable="true"]');
    expect(dragHandle).toBeDefined();

    // Start drag on block 0
    await act(async () => {
      dragHandle?.dispatchEvent(new MouseEvent('dragstart', { bubbles: true, cancelable: true }));
    });

    // Drop on block 1
    await act(async () => {
      blockItems[1]?.dispatchEvent(new MouseEvent('drop', { bubbles: true, cancelable: true }));
    });

    expect(onReorder).toHaveBeenCalledWith(0, 1);
  });

  it('requires atomic confirmation before executing onDeleteSection', async () => {
    const onDelete = vi.fn();
    const props = createProps({ documentLoadState: 'ready', onDeleteSection: onDelete });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const deleteBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete block Civic Action"]'
    );
    expect(deleteBtn).not.toBeNull();

    // First click enters confirmation state
    await act(async () => {
      deleteBtn?.click();
    });

    expect(onDelete).not.toHaveBeenCalled();

    // The confirmation confirm button should now be rendered
    const confirmBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Delete'
    );
    expect(confirmBtn).toBeDefined();

    // Confirm click executes onDelete
    await act(async () => {
      confirmBtn?.click();
    });

    expect(onDelete).toHaveBeenCalledWith(0);
  });

  it('disables copy-region switching while the saved document is unavailable', async () => {
    const onSetRegion = vi.fn();
    const props = createProps({
      documentLoadState: 'degraded',
      pageRegions: [{ id: 'about-mission', label: 'About mission' }],
      onSetRegion,
    });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const region = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'About mission'
    );
    expect(region?.disabled).toBe(true);
    await act(async () => {
      region?.click();
    });
    expect(onSetRegion).not.toHaveBeenCalled();
  });

  it('disables Connect while the composer owns an open draft', async () => {
    const onInitializeCMSPage = vi.fn();
    const props = createProps({ isVisualComposerOpen: true, onInitializeCMSPage });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const connect = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Connect to Supabase'
    );
    expect(connect?.disabled).toBe(true);
    await act(async () => {
      connect?.click();
    });
    expect(onInitializeCMSPage).not.toHaveBeenCalled();
  });

  it('names the open session in the disabled Connect title', async () => {
    const unsaveableReason = 'This page has no CMS row.';
    const cases: Array<{ overrides: Partial<VisualEditorSidebarProps>; title: string }> = [
      {
        overrides: {
          documentLoadState: 'ready',
          isVisualComposerOpen: true,
          unsaveableReason,
        },
        title: 'Close the composer before connecting this page',
      },
      {
        overrides: {
          documentLoadState: 'ready',
          inlineSession: createInlineSession(),
          unsaveableReason,
        },
        title: 'Save or cancel the inline text edit before connecting this page',
      },
      {
        overrides: {
          documentLoadState: 'ready',
          imageSession: createImageSession(),
          unsaveableReason,
        },
        title: 'Save or cancel the image edit before connecting this page',
      },
    ];

    for (const { overrides, title } of cases) {
      await act(async () => {
        root.render(<EditorDocumentPanel props={createProps(overrides)} />);
      });
      const connect = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => button.textContent?.trim() === 'Connect to Supabase'
      );
      expect(connect?.disabled, title).toBe(true);
      expect(connect?.title, title).toBe(title);
    }
  });

  it('opens Visual Composer directly when Full Editor is clicked in inline edit mode', async () => {
    const onOpenVisualComposer = vi.fn();
    const props = createProps({
      inlineSession: createInlineSession(),
      onOpenVisualComposer,
    });

    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const fullEditorBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Full Editor')
    );
    expect(fullEditorBtn).toBeDefined();

    await act(async () => {
      fullEditorBtn?.click();
    });

    expect(onOpenVisualComposer).toHaveBeenCalledWith('block', 1);
    expect(props.onOpenEditSection).not.toHaveBeenCalled();
  });

  it('provides one tab stop and arrow-key navigation for editor views', async () => {
    const onSidebarTabChange = vi.fn();
    const props = createProps({ onSidebarTabChange });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const tablist = container.querySelector<HTMLElement>(
      '[role="tablist"][aria-label="Editor views"]'
    );
    const composerTab = container.querySelector<HTMLButtonElement>('#sidebar-tab-button-composer');
    const blocksTab = container.querySelector<HTMLButtonElement>('#sidebar-tab-button-blocks');
    const libraryTab = container.querySelector<HTMLButtonElement>('#sidebar-tab-button-library');

    expect(tablist?.getAttribute('aria-orientation')).toBe('horizontal');

    for (const tab of ['composer', 'blocks', 'library'] as const) {
      const button = container.querySelector<HTMLButtonElement>(`#sidebar-tab-button-${tab}`);
      const panel = container.querySelector<HTMLElement>(`#sidebar-tab-${tab}`);
      expect(button?.getAttribute('role')).toBe('tab');
      expect(button?.getAttribute('aria-controls')).toBe(`sidebar-tab-${tab}`);
      expect(panel?.getAttribute('role')).toBe('tabpanel');
      expect(panel?.getAttribute('aria-labelledby')).toBe(`sidebar-tab-button-${tab}`);
    }

    expect(blocksTab?.getAttribute('aria-selected')).toBe('true');
    expect(blocksTab?.tabIndex).toBe(0);
    expect(composerTab?.tabIndex).toBe(-1);
    expect(libraryTab?.tabIndex).toBe(-1);

    await act(async () => {
      blocksTab?.focus();
    });
    expect(document.activeElement).toBe(blocksTab);

    const press = async (key: string, init: KeyboardEventInit = {}) => {
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
        );
      });
    };

    await press('ArrowRight');
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(libraryTab?.tabIndex).toBe(0);
    expect(document.activeElement).toBe(libraryTab);

    await press('ArrowRight');
    expect(composerTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(composerTab);

    await press('ArrowLeft');
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(libraryTab);

    await press('Home');
    expect(composerTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(composerTab);

    await press('End');
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(libraryTab);

    // The inspector owns Alt+ArrowLeft/Right. A modified arrow on the tablist
    // must not switch the sidebar at the same time.
    await press('ArrowRight', { altKey: true });
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(libraryTab);

    await press('Home', { metaKey: true });
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(libraryTab);

    await press('ArrowRight', { ctrlKey: true });
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(libraryTab);

    await press('ArrowLeft', { shiftKey: true });
    expect(libraryTab?.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(libraryTab);

    expect(onSidebarTabChange.mock.calls.map(([tab]) => tab)).toEqual([
      'library',
      'composer',
      'library',
      'composer',
      'library',
    ]);
  });

  it('keeps the inline context panel a group with one nested formatting toolbar', async () => {
    const props = createProps({ inlineSession: createInlineSession() });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const zone = container.querySelector<HTMLElement>(
      '[aria-label="Direct in-place text editor controls"]'
    );
    expect(zone?.getAttribute('role')).toBe('group');

    const toolbars = Array.from(zone?.querySelectorAll('[role="toolbar"]') ?? []);
    expect(toolbars).toHaveLength(1);
    expect(toolbars[0]?.getAttribute('aria-label')).toBe('Text formatting');
  });

  it('keeps the image context panel a group rather than a toolbar', async () => {
    const props = createProps({ imageSession: createImageSession() });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const zone = container.querySelector<HTMLElement>('[aria-label="Image asset controls"]');
    expect(zone?.getAttribute('role')).toBe('group');
    expect(zone?.querySelector('[role="toolbar"]')).toBeNull();
  });

  it('shows a write in flight without pulsing a settled document', async () => {
    const props = createProps({
      contentRow: connectedRow,
      documentLoadState: 'ready',
      dirty: true,
      savingBackend: true,
    });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const savingBadge = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === 'Saving'
    );
    expect(savingBadge).toBeDefined();
    expect(savingBadge?.className).toContain('bg-sky-500/20');

    const savingDot = container.querySelector<HTMLElement>('aside span.size-2');
    expect(savingDot?.className).toContain('bg-sky-400');
    expect(savingDot?.className).toContain('animate-pulse');

    await act(async () => {
      root.render(<VisualEditorSidebar {...props} dirty={false} savingBackend={false} />);
    });

    const savedBadge = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === 'Saved'
    );
    expect(savedBadge?.className).toContain('bg-emerald-500/20');

    const savedDot = container.querySelector<HTMLElement>('aside span.size-2');
    expect(savedDot?.className).toContain('bg-emerald-400');
    expect(savedDot?.className).not.toContain('animate-pulse');
  });

  it('does not call a page with no CMS row "Saved"', async () => {
    const props = createProps({ documentLoadState: 'ready', contentRow: null });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const badge = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === 'Not connected'
    );
    expect(badge).toBeDefined();

    const dot = container.querySelector<HTMLElement>('aside span.size-2');
    expect(dot?.getAttribute('aria-label')).toBe('Not connected to Supabase');
    expect(dot?.className).toContain('bg-amber-400');
    expect(dot?.className).not.toContain('bg-emerald-400');
  });

  it('treats an idle document as opening and locks its write controls', async () => {
    const props = createProps({ contentRow: connectedRow, dirty: true });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const badge = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === 'Opening'
    );
    expect(badge).toBeDefined();
    expect(container.querySelector('[data-testid="composer-document-loading"]')).not.toBeNull();

    const save = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim().startsWith('Save')
    );
    expect(save?.disabled).toBe(true);

    const addBlock = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Add Block'
    );
    expect(addBlock?.disabled).toBe(true);
  });

  it('locks settings and revisions until the saved document is ready', async () => {
    const props = createProps({ contentRow: connectedRow, documentLoadState: 'loading' });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const findButton = (label: string) =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => button.textContent?.trim() === label
      );
    expect(findButton('Settings')?.disabled).toBe(true);
    expect(findButton('Revisions')?.disabled).toBe(true);

    await act(async () => {
      root.render(<VisualEditorSidebar {...props} documentLoadState="ready" />);
    });
    expect(findButton('Settings')?.disabled).toBe(false);
    expect(findButton('Revisions')?.disabled).toBe(false);
  });

  it('reports a coded route as region-only rather than saved', async () => {
    const props = createProps({
      documentLoadState: 'ready',
      contentRow: null,
      unsaveableReason: 'This page’s text is written in code, so page-level edits cannot be saved.',
    });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const badge = Array.from(container.querySelectorAll('span')).find(
      (span) => span.textContent === 'Region only'
    );
    expect(badge).toBeDefined();

    const dot = container.querySelector<HTMLElement>('aside span.size-2');
    expect(dot?.getAttribute('aria-label')).toBe(
      'Page-level copy is not savable — edit inline text or a copy region'
    );
    expect(dot?.className).toContain('bg-amber-400');
  });

  it('reports a failed saved-document load and offers a retry', async () => {
    const onRetryDocumentLoad = vi.fn();
    const props = createProps({
      documentLoadState: 'degraded',
      onRetryDocumentLoad,
    });
    await act(async () => {
      root.render(<VisualEditorSidebar {...props} />);
    });

    const aside = container.querySelector<HTMLElement>('aside[aria-label="Visual Editor Toolbar"]');
    expect(aside?.getAttribute('data-document-state')).toBe('degraded');

    const banner = container.querySelector<HTMLElement>('[data-testid="composer-document-error"]');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Document not loaded');
    expect(banner?.textContent).toContain('Editing and saving are locked');

    const addBlock = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Add Block'
    );
    expect(addBlock?.disabled).toBe(true);

    // Structural editing and the destructive block controls are locked too,
    // not merely the add path.
    expect(container.querySelectorAll('span[draggable="true"]').length).toBe(0);
    const deleteBlock = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete block Civic Action"]'
    );
    expect(deleteBlock?.disabled).toBe(true);

    // The lock is part of the sidebar shell, not the Blocks tab, so switching
    // to Studio cannot hide the reason its canvas is read-only.
    const studioTab = container.querySelector<HTMLButtonElement>('#sidebar-tab-button-composer');
    await act(async () => {
      studioTab?.click();
    });
    const bannerInStudio = container.querySelector<HTMLElement>(
      '[data-testid="composer-document-error"]'
    );
    expect(bannerInStudio).not.toBeNull();
    expect(bannerInStudio?.textContent).toContain('Editing and saving are locked');

    const retry = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Retry document load')
    );
    expect(retry).not.toBeNull();
    await act(async () => {
      retry?.click();
    });
    expect(onRetryDocumentLoad).toHaveBeenCalledTimes(1);
  });
});
