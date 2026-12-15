// @vitest-environment jsdom-same-realm
import { describe, expect, it, vi } from 'vitest';
import { buildVisualEditCanvasProps } from '@/components/visual-edit/buildVisualEditCanvasProps';
import {
  buildVisualEditCommandProps,
  buildVisualEditConfirmationProps,
} from '@/components/visual-edit/buildVisualEditChromeProps';
import {
  buildVisualEditDialogProps,
  buildVisualEditMediaProps,
} from '@/components/visual-edit/buildVisualEditDialogProps';
import { buildVisualEditSidebarProps } from '@/components/visual-edit/buildVisualEditSidebarProps';
import type { VisualEditComposerScope } from '@/components/visual-edit/visual-edit-composer-scope';
import { EMPTY_SELECTION_FORMAT } from '@/lib/rich-text-format';

function makeScope(overrides: Partial<VisualEditComposerScope> = {}): VisualEditComposerScope {
  return {
    document: {
      blocks: [],
      contentRow: {
        id: 1,
        title: 'About',
        slug: 'about',
        updated_at: '2026-01-01T00:00:00Z',
      } as never,
      pageTitle: 'About',
      pageSlug: 'about',
      pageFeaturedImage: '',
      pageStatus: 'draft',
      history: { past: [], future: [] },
      documentLoadState: 'ready',
      activeRegionId: null,
      activeRegion: null,
      renderedPageRegions: [],
      draftScope: '/about',
      dirty: false,
      savedBody: '<p></p>',
      recoveredDraft: null,
      recoveredDraftBlockedReason: null,
      unsaveableReason: null,
      documentReadRefusal: () => null,
      restoreRecovered: vi.fn(),
      discardRecovered: vi.fn(),
      retryDocumentLoad: vi.fn(),
      selectRegion: vi.fn(),
      pushPost: vi.fn(),
      pendingRegionLabel: null,
      pathname: '/about',
      target: null,
      toggle: vi.fn(),
      enabled: true,
      isAdmin: true,
      isComposerWorkspace: false,
    },
    composer: {
      api: { saveBlock: vi.fn(() => true) } as never,
      isOpen: false,
      blockIndex: null,
      selectedIds: [],
      selectedIndexes: new Set(),
      selectedTargets: [],
      takenAnchorIds: [],
      props: {} as never,
      isActiveForRail: false,
    },
    selection: {
      activeBlockIndex: null,
      selectedBlockIds: new Set(),
      selectedBlockIndexes: new Set(),
      setActiveBlockIndex: vi.fn(),
      clearSelection: vi.fn(),
      toggleBlockSelection: vi.fn(),
      selectBlockOnly: vi.fn(),
      hasCopiedStyles: false,
      setHasCopiedStyles: vi.fn(),
    },
    sections: {
      sections: [],
      sectionOverlays: [],
      showSectionBadges: true,
      setShowSectionBadges: vi.fn(),
      showAllSectionBorders: true,
      setShowAllSectionBorders: vi.fn(),
      sectionActionsAvailable: true,
      savingBackend: false,
      enabledSectionKeys: new Set(),
      blockFrames: () => [],
      beginBlockDrag: vi.fn(),
      moveBlockToVisibleNeighbour: vi.fn(),
      toggleSectionFrame: vi.fn(),
      jumpTo: vi.fn(),
      revealBlock: vi.fn(),
    },
    inline: {
      session: null,
      counts: { chars: 0, words: 0 },
      setCounts: vi.fn(),
      region: {
        apply: vi.fn(),
        insertEmoji: vi.fn(() => true),
        format: EMPTY_SELECTION_FORMAT,
      },
      imageSession: null,
      isUploadingImage: false,
      imageFileInputRef: { current: null },
      onUploadClick: vi.fn(),
      onDirectImageUpload: vi.fn(),
      onCancelImageEdit: vi.fn(),
      onSaveImageAlt: vi.fn(),
      altTextModal: null,
      isSavingAlt: false,
      setAltTextModal: vi.fn(),
      setAltTextValue: vi.fn(),
      cancelAltModal: vi.fn(),
      saveAltText: vi.fn(),
    },
    link: {
      entry: { isOpen: false, context: null } as never,
      open: vi.fn(),
      quickRoutes: [],
      isSlashMenuOpen: false,
      toggleSlash: vi.fn(),
      closeSlash: vi.fn(),
      runWithSlashSelection: (run) => run(),
      insertFromSlash: vi.fn(),
      openGhostwriter: vi.fn(),
    },
    dialogs: {
      settingsOpen: false,
      setSettingsOpen: vi.fn(),
      titleId: 'title',
      slugId: 'slug',
      featuredImageId: 'image',
      setPageTitle: vi.fn(),
      setPageSlug: vi.fn(),
      setPageFeaturedImage: vi.fn(),
      setPageStatus: vi.fn(),
      previewTab: 'serp',
      setPreviewTab: vi.fn(),
      savePageSettings: vi.fn(),
      exportPageJson: vi.fn(),
      importPageJson: vi.fn(),
      saveDisabled: false,
      importDisabled: false,
      importTitle: 'Import',
      savingBackend: false,
      mediaOpen: false,
      setMediaOpen: vi.fn(),
      selectMedia: vi.fn(),
      revisionsOpen: false,
      setRevisionsOpen: vi.fn(),
      revisionsContentId: null,
      setRevisionsContentId: vi.fn(),
      revisionsLoading: false,
      revisions: [],
      restoreDisabled: false,
      restoreRevision: vi.fn(),
      shortcutsOpen: false,
      setShortcutsOpen: vi.fn(),
      diagnosticsOpen: false,
      setDiagnosticsOpen: vi.fn(),
      backendStatus: null,
      backendSummary: null,
      statusLoading: false,
      probeBackend: vi.fn(),
      crmOpen: false,
      setCrmOpen: vi.fn(),
      crmTab: 'constituents',
      blockLibraryOpen: false,
      setBlockLibraryOpen: vi.fn(),
      libraryTargetIndex: null,
      pageNavigatorOpen: false,
      setPageNavigatorOpen: vi.fn(),
      deleteConfirmIndexes: null,
      setDeleteConfirmIndexes: vi.fn(),
      reorderConfirm: null,
      setReorderConfirm: vi.fn(),
      pendingRegionSwitch: null,
      setPendingRegionSwitch: vi.fn(),
      pendingRouteChange: null,
      stayOnPendingRoute: vi.fn(),
      discardPendingRoute: vi.fn(),
    },
    chrome: {
      sidebarActiveTab: 'blocks',
      setSidebarActiveTab: vi.fn(),
      dockCollapsed: false,
      toggleDockCollapsed: vi.fn(),
      showInspector: true,
      toggleInspector: vi.fn(),
      showHealthDetails: false,
      setShowHealthDetails: vi.fn(),
      viewportMode: 'desktop',
      deviceOrientation: 'portrait',
      setViewportMode: vi.fn(),
      rotateOrientation: vi.fn(),
      themeMode: 'system',
      effectiveTheme: 'light',
      cycleTheme: vi.fn(),
      modifiedBlocks: [],
      modifiedDataPoints: [],
      revertDataPoint: vi.fn(),
      commandPaletteOpen: false,
      setCommandPaletteOpen: vi.fn(),
      dataPointDrawerOpen: false,
      setDataPointDrawerOpen: vi.fn(),
      a11yOpen: false,
      setA11yOpen: vi.fn(),
      diffOpen: false,
      setDiffOpen: vi.fn(),
      paletteCanSave: false,
      paletteBlockedReason: undefined,
      linkGate: { links: [], intent: null, onConfirm: vi.fn() },
      handleUndo: vi.fn(),
      handleRedo: vi.fn(),
      saveDocument: vi.fn(),
      openMedia: vi.fn(),
      openPageSettings: vi.fn(),
      openRevisions: vi.fn(),
      openCrmWithTab: vi.fn(),
      openShortcuts: vi.fn(),
      openDiagnostics: vi.fn(),
      openDataPoints: vi.fn(),
      openA11y: vi.fn(),
      openDiff: vi.fn(),
      openBlockLibrary: vi.fn(),
      openNavigator: vi.fn(),
      blockTypeOptions: [],
      confirmRegionSwitch: vi.fn(),
      moveBlockTo: vi.fn(),
    },
    context: {
      contextMenu: null,
      contextMenuPosition: { left: 0, top: 0 },
      contextMenuRef: { current: null },
      openContextMenu: vi.fn(),
      closeContextMenu: vi.fn(),
      handleContextMenuKeyDown: vi.fn(),
    } as never,
    drag: {
      blockDrag: null,
      blockFrames: () => [],
      beginBlockDrag: vi.fn(),
    } as never,
    actions: {
      cancelInline: vi.fn(),
      commitInline: vi.fn(),
      persist: vi.fn(),
      addSection: vi.fn(),
      insertTemplate: vi.fn(),
      openEditSection: vi.fn(),
      openComposer: vi.fn(),
      closeComposer: vi.fn(),
      requestComposerClose: vi.fn(),
      navigateComposer: vi.fn(),
      duplicateSection: vi.fn(),
      moveSection: vi.fn(),
      convertSection: vi.fn(),
      deleteSection: vi.fn(),
      deleteSections: vi.fn(),
      togglePageStatus: vi.fn(),
      initializeCmsPage: vi.fn(),
      reorderWithConfirmation: vi.fn(),
      copyBlockJson: vi.fn(),
      pasteBlockJson: vi.fn(),
      openMedia: vi.fn(),
      copyStyles: vi.fn(),
      pasteStyles: vi.fn(),
      onSlashCommand: vi.fn(),
    },
    ...overrides,
  };
}

describe('VisualEditComposerSurface dispatch', () => {
  it('renders a batch bar and dispatches style-together and delete', () => {
    const scope = makeScope();
    scope.selection.selectedBlockIndexes = new Set([2, 4]);
    const props = buildVisualEditCanvasProps(scope);

    expect(props.batchBar?.count).toBe(2);
    props.batchBar?.onStyleTogether();
    props.batchBar?.onDeleteSelected();

    expect(scope.actions.openComposer).toHaveBeenCalledWith('block', 2);
    expect(scope.actions.deleteSections).toHaveBeenCalledWith([2, 4]);
  });

  it('keeps the canvas section actions on the same edit and media paths', () => {
    const scope = makeScope();
    scope.sections.sectionOverlays = [{ blockIndex: 3 } as never];
    const props = buildVisualEditCanvasProps(scope);

    props.sectionOverlay?.onEdit(3);
    props.sectionOverlay?.onReplaceImage(3);
    props.sectionOverlay?.onAddAfter(3);

    expect(scope.actions.openEditSection).toHaveBeenCalledWith(3);
    expect(scope.actions.openMedia).toHaveBeenCalledWith('section');
    expect(scope.chrome.openBlockLibrary).toHaveBeenCalledWith(4);
  });

  it('dispatches sidebar save, media, settings and library through the scope actions', () => {
    const scope = makeScope();
    const props = buildVisualEditSidebarProps(scope);

    props.onSave();
    props.onOpenMedia('featured');
    props.onOpenSettings();
    props.onOpenBlockLibrary(2);

    expect(scope.chrome.saveDocument).toHaveBeenCalledWith('Page saved');
    expect(scope.actions.openMedia).toHaveBeenCalledWith('featured');
    expect(scope.chrome.openPageSettings).toHaveBeenCalled();
    expect(scope.chrome.openBlockLibrary).toHaveBeenCalledWith(2);
  });

  it('opens the media dialog only while the media slice says so', () => {
    expect(buildVisualEditMediaProps(makeScope())).toBeNull();

    const scope = makeScope();
    scope.dialogs.mediaOpen = true;
    const props = buildVisualEditMediaProps(scope);
    props?.onClose();
    props?.onSelectMedia({ url: '/a.png', name: 'a.png' });

    expect(scope.dialogs.setMediaOpen).toHaveBeenCalledWith(false);
    expect(scope.dialogs.selectMedia).toHaveBeenCalledWith({ url: '/a.png', name: 'a.png' });
  });

  it('routes settings save, revisions restore and library insert through their handlers', () => {
    const scope = makeScope();
    const props = buildVisualEditDialogProps(scope);

    props.settings.onSave({ preventDefault: vi.fn() } as never);
    props.revisions.onRestore(12);
    props.library.onInsertBlock({} as never);

    expect(scope.dialogs.savePageSettings).toHaveBeenCalled();
    expect(scope.dialogs.restoreRevision).toHaveBeenCalledWith(12);
    expect(scope.actions.insertTemplate).toHaveBeenCalled();
  });

  it('dispatches command palette actions without owning their state', () => {
    const scope = makeScope();
    const props = buildVisualEditCommandProps(scope);

    props.onSave();
    props.onOpenMedia();
    props.onOpenVisualComposer?.();
    props.onExit();

    expect(scope.chrome.saveDocument).toHaveBeenCalledWith('Page saved to Supabase');
    expect(scope.actions.openMedia).toHaveBeenCalledWith('section');
    expect(scope.actions.openComposer).toHaveBeenCalledWith('block', 0);
    expect(scope.document.toggle).toHaveBeenCalled();
  });

  it('confirms a delete with the staged indexes and then clears the confirmation', () => {
    const scope = makeScope();
    scope.dialogs.deleteConfirmIndexes = [1, 3];
    const props = buildVisualEditConfirmationProps(scope);

    props.deleteConfirm?.onConfirm();

    expect(scope.actions.deleteSections).toHaveBeenCalledWith([1, 3]);
    expect(scope.dialogs.setDeleteConfirmIndexes).toHaveBeenCalledWith(null);
  });
});
