// @vitest-environment jsdom-same-realm
import { act } from 'react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { VisualEditComposerScope } from '@/components/visual-edit/visual-edit-composer-scope';
import { EMPTY_SELECTION_FORMAT } from '@/lib/rich-text-format';

vi.mock('@/components/visual-edit/VisualEditorSidebar', () => ({
  VisualEditorSidebar: (props: {
    onSave: () => void;
    onOpenMedia: (t: string) => void;
    onOpenBlockLibrary: (i: number) => void;
    onOpenVisualComposer: () => void;
    composerProps: {
      onClose: () => void;
      onNavigateBlock: (direction: 1 | -1) => void;
      onPreviewChange: (draft: unknown) => void;
    };
  }) => (
    <div>
      <button data-testid="sidebar-save" onClick={props.onSave} />
      <button data-testid="sidebar-media" onClick={() => props.onOpenMedia('featured')} />
      <button data-testid="sidebar-library" onClick={() => props.onOpenBlockLibrary(2)} />
      <button data-testid="sidebar-composer" onClick={props.onOpenVisualComposer} />
      <button data-testid="sidebar-composer-close" onClick={props.composerProps.onClose} />
      <button data-testid="sidebar-next" onClick={() => props.composerProps.onNavigateBlock(1)} />
      <button
        data-testid="sidebar-preview"
        onClick={() => props.composerProps.onPreviewChange({ shell: {} })}
      />
    </div>
  ),
}));

vi.mock('@/components/visual-edit/BatchSelectionBar', () => ({
  BatchSelectionBar: (props: { onDeleteSelected: () => void; onStyleTogether: () => void }) => (
    <>
      <button data-testid="batch-delete" onClick={props.onDeleteSelected} />
      <button data-testid="batch-style" onClick={props.onStyleTogether} />
    </>
  ),
}));

vi.mock('@/components/visual-edit/SectionOverlayLayer', () => ({
  SectionOverlayLayer: (props: {
    onEdit: (i: number) => void;
    onReplaceImage: (i: number) => void;
  }) => (
    <div>
      <button data-testid="section-edit" onClick={() => props.onEdit(1)} />
      <button data-testid="section-media" onClick={() => props.onReplaceImage(1)} />
    </div>
  ),
}));

vi.mock('@/components/visual-edit/RevisionsHistoryDialog', () => ({
  RevisionsHistoryDialog: (props: { onRestore: (id: number) => void }) => (
    <button data-testid="revision-restore" onClick={() => props.onRestore(12)} />
  ),
}));

vi.mock('@/components/visual-edit/PageSettingsDialog', () => ({ PageSettingsDialog: () => null }));
vi.mock('@/components/visual-edit/KeyboardShortcutsDialog', () => ({
  KeyboardShortcutsDialog: () => null,
}));
vi.mock('@/components/visual-edit/SystemDiagnosticsDialog', () => ({
  SystemDiagnosticsDialog: () => null,
}));
vi.mock('@/components/visual-edit/CRMPanel', () => ({ CRMPanel: () => null }));
vi.mock('@/components/visual-edit/BreadcrumbBar', () => ({ BreadcrumbBar: () => null }));
vi.mock('@/components/visual-edit/ViewportDeviceBar', () => ({ ViewportDeviceBar: () => null }));
vi.mock('@/components/visual-edit/ElementInspectorHud', () => ({
  ElementInspectorHud: () => null,
}));
vi.mock('@/components/visual-edit/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@/components/visual-edit/DataPointDrawer', () => ({ DataPointDrawer: () => null }));
vi.mock('@/components/visual-edit/PageA11yAuditor', () => ({ PageA11yAuditor: () => null }));
vi.mock('@/components/visual-edit/VisualDiffModal', () => ({ VisualDiffModal: () => null }));
vi.mock('@/components/visual-edit/BlockLibraryModal', () => ({ BlockLibraryModal: () => null }));
vi.mock('@/components/visual-edit/PageNavigatorDrawer', () => ({
  PageNavigatorDrawer: () => null,
}));
vi.mock('@/components/admin/crm/composer/CRMMediaLibraryModal', () => ({
  CRMMediaLibraryModal: (props: { onSelectMedia: (m: unknown) => void }) => (
    <button data-testid="media-select" onClick={() => props.onSelectMedia({ url: '/x.png' })} />
  ),
}));
vi.mock('@/components/editor', () => ({
  Editor: {
    LinkDialog: (props: { controller: { confirm: () => void } }) => (
      <button data-testid="link-confirm" onClick={props.controller.confirm} />
    ),
  },
}));

import { VisualEditComposerSurface } from '@/components/visual-edit/VisualEditComposerSurface';

function makeScope(): VisualEditComposerScope {
  return {
    document: {
      blocks: [],
      contentRow: null,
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
      sectionOverlays: [{ blockIndex: 1, label: 'Hero' } as never],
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
      entry: { isOpen: true, context: {}, confirm: vi.fn() } as never,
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
      mediaOpen: true,
      setMediaOpen: vi.fn(),
      selectMedia: vi.fn(),
      revisionsOpen: true,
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
    drag: { blockDrag: null, blockFrames: () => [], beginBlockDrag: vi.fn() } as never,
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
  };
}

describe('VisualEditComposerSurface', () => {
  it('passes the composer slices to the real children and dispatches their interactions', async () => {
    const scope = makeScope();
    scope.selection.selectedBlockIndexes = new Set([2, 4]);
    const composerClose = vi.fn();
    const composerNavigate = vi.fn();
    const composerPreview = vi.fn();
    scope.composer.props = {
      onClose: composerClose,
      onNavigateBlock: composerNavigate,
      onPreviewChange: composerPreview,
    } as never;
    const {
      document: documentSlice,
      composer,
      selection,
      sections,
      inline,
      link,
      dialogs,
      chrome,
      context,
      drag,
      actions,
    } = scope;

    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <VisualEditComposerSurface
          document={documentSlice}
          composer={composer}
          selection={selection}
          sections={sections}
          inline={inline}
          link={link}
          dialogs={dialogs}
          chrome={chrome}
          context={context}
          drag={drag}
          actions={actions}
        />
      );
    });

    const click = (id: string) => {
      act(() => {
        container
          .querySelector(`[data-testid="${id}"]`)!
          .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
    };
    click('sidebar-save');
    click('sidebar-media');
    click('sidebar-library');
    click('revision-restore');
    click('section-edit');
    click('batch-delete');
    click('media-select');
    click('link-confirm');
    click('sidebar-composer');
    click('sidebar-composer-close');
    click('sidebar-next');
    click('sidebar-preview');
    click('batch-style');

    expect(scope.chrome.saveDocument).toHaveBeenCalled();
    expect(scope.actions.openMedia).toHaveBeenCalledWith('featured');
    expect(scope.chrome.openBlockLibrary).toHaveBeenCalledWith(2);
    expect(scope.dialogs.restoreRevision).toHaveBeenCalledWith(12);
    expect(scope.actions.openEditSection).toHaveBeenCalledWith(1);
    expect(scope.actions.deleteSections).toHaveBeenCalledWith([2, 4]);
    expect(scope.dialogs.selectMedia).toHaveBeenCalledWith({ url: '/x.png' });
    expect(scope.link.entry.confirm).toHaveBeenCalled();
    expect(scope.actions.openComposer).toHaveBeenCalled();
    expect(composerClose).toHaveBeenCalled();
    expect(composerNavigate).toHaveBeenCalledWith(1);
    expect(composerPreview).toHaveBeenCalledWith({ shell: {} });
    expect(scope.actions.openComposer).toHaveBeenCalledWith('block', 2);

    act(() => root.unmount());
    container.remove();
  });
});
