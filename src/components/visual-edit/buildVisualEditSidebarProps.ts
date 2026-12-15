import type { ComponentProps } from 'react';
import { countEditorialWords } from '@/lib/editorial-metrics';
import type { VisualEditorSidebar } from './VisualEditorSidebar';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

type SidebarProps = ComponentProps<typeof VisualEditorSidebar>;

type SidebarScope = Pick<
  VisualEditComposerScope,
  | 'document'
  | 'composer'
  | 'selection'
  | 'sections'
  | 'inline'
  | 'link'
  | 'chrome'
  | 'actions'
  | 'dialogs'
>;

export function buildVisualEditSidebarProps(scope: SidebarScope): SidebarProps {
  const { document: doc, composer, selection, sections, inline, chrome, actions, dialogs } = scope;
  return {
    collapsed: chrome.dockCollapsed,
    onToggleCollapsed: chrome.toggleDockCollapsed,
    isVisualComposerOpen: composer.isOpen,
    documentTitle: doc.contentRow?.title || doc.pageTitle || doc.target?.label || doc.pathname,
    contentRow: doc.contentRow,
    documentLoadState: doc.documentLoadState as SidebarProps['documentLoadState'],
    onRetryDocumentLoad: doc.retryDocumentLoad,
    blocks: doc.blocks,
    sections: sections.sections,
    enabledSectionKeys: sections.enabledSectionKeys,
    dirty: doc.dirty,
    savingBackend: sections.savingBackend,
    history: doc.history,
    activeBlockIndex: selection.activeBlockIndex,
    pageRegions: doc.renderedPageRegions as SidebarProps['pageRegions'],
    unsaveableReason: doc.unsaveableReason ?? undefined,
    activeRegionId: doc.activeRegionId,
    activeRegionLabel: doc.activeRegion?.label || null,
    onSetRegion: doc.selectRegion,
    showSectionBadges: sections.showSectionBadges,
    showAllSectionBorders: sections.showAllSectionBorders,
    showInspector: chrome.showInspector,
    onToggleBadges: () => sections.setShowSectionBadges((previous) => !previous),
    onToggleFrames: () => sections.setShowAllSectionBorders((previous) => !previous),
    onToggleInspector: chrome.toggleInspector,
    isComposerWorkspace: doc.isComposerWorkspace,
    viewportMode: chrome.viewportMode,
    deviceOrientation: chrome.deviceOrientation,
    onSetViewportMode: chrome.setViewportMode,
    onRotateOrientation: chrome.rotateOrientation,
    themeMode: chrome.themeMode,
    effectiveTheme: chrome.effectiveTheme,
    onCycleTheme: chrome.cycleTheme,
    backendStatus: dialogs.backendStatus,
    backendSummary: dialogs.backendSummary,
    showHealthDetails: chrome.showHealthDetails,
    statusLoading: dialogs.statusLoading,
    onToggleHealthDetails: () => chrome.setShowHealthDetails((previous) => !previous),
    onProbeBackendHealth: dialogs.probeBackend,
    onOpenDiagnostics: () => {
      chrome.setShowHealthDetails(false);
      dialogs.setDiagnosticsOpen(true);
    },
    modifiedBlocks: chrome.modifiedBlocks,
    modifiedDataPoints: chrome.modifiedDataPoints,
    inlineSession: inline.session,
    inlineFormat: inline.region.format,
    inlineCounts: inline.counts,
    onApplyInlineCommand: (command) => inline.region.apply(command),
    onInsertEmoji: (emoji) => inline.region.insertEmoji(emoji),
    onCommitInlineEdit: (session) => void actions.commitInline(session),
    onCancelInlineEdit: actions.cancelInline,
    onSetLinkModal: scope.link.open,
    onToggleSlashMenu: scope.link.toggleSlash,
    onInlineTextUpdated: (text) =>
      inline.setCounts({
        chars: text.length,
        words: countEditorialWords(text),
      }),
    imageSession: inline.imageSession,
    isUploadingImage: inline.isUploadingImage,
    onUploadClick: inline.onUploadClick,
    onSetAltTextModal: inline.setAltTextModal,
    onSaveImageAlt: inline.onSaveImageAlt,
    onCancelImageEdit: inline.onCancelImageEdit,
    onToggle: doc.toggle,
    onSave: () =>
      chrome.saveDocument(doc.contentRow ? 'Page saved' : 'Page connected to Supabase CMS'),
    onUndo: chrome.handleUndo,
    onRedo: chrome.handleRedo,
    onOpenCommandPalette: () => chrome.setCommandPaletteOpen(true),
    onOpenDataPointDrawer: () => chrome.setDataPointDrawerOpen(true),
    onOpenA11yAuditor: () => chrome.setA11yOpen(true),
    onOpenDiffModal: () => chrome.setDiffOpen(true),
    onOpenVisualComposer: actions.openComposer,
    onOpenPageNavigator: () => dialogs.setPageNavigatorOpen((previous) => !previous),
    onOpenMedia: actions.openMedia,
    onOpenSettings: chrome.openPageSettings,
    onOpenRevisions: chrome.openRevisions,
    onOpenShortcuts: chrome.openShortcuts,
    onOpenCRM: (tab) => chrome.openCrmWithTab(tab),
    onNewPost: () => doc.pushPost(),
    onTogglePageStatus: actions.togglePageStatus,
    onInitializeCMSPage: actions.initializeCmsPage,
    onAddBlock: actions.addSection,
    onOpenBlockLibrary: chrome.openBlockLibrary,
    libraryTargetIndex: dialogs.libraryTargetIndex,
    onAddBlockTemplate: actions.insertTemplate,
    activeSidebarTab: chrome.sidebarActiveTab,
    onSidebarTabChange: chrome.setSidebarActiveTab,
    onJumpToBlock: sections.jumpTo,
    onToggleSectionFrame: sections.toggleSectionFrame,
    onOpenEditSection: actions.openEditSection,
    onDuplicateSection: actions.duplicateSection,
    onMoveSection: actions.moveSection,
    onReorderSection: actions.reorderWithConfirmation,
    onDeleteSection: actions.deleteSection,
    blockTypeOptions: chrome.blockTypeOptions,
    adminEditUrl:
      doc.target?.editUrl ?? (doc.contentRow ? `/admin/content/${doc.contentRow.id}` : null),
    composerProps: composer.props,
  };
}
