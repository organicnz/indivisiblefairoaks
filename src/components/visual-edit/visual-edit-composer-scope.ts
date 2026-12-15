import type { ComponentProps, Dispatch, SetStateAction } from 'react';
import type { LinkGateIntent } from '@/components/admin/editorial/useLinkGate';
import type { LinkEntryController } from '@/components/editor';
import type { EditorCommandId } from '@/components/editor/inline-commands';
import type { ContentRevision } from '@/lib/actions/content';
import type { Block, CalloutTone, LeafBlockType } from '@/lib/blocks';
import type { InternalLink } from '@/lib/content-links';
import type { History as EditorHistory } from '@/lib/editor-history';
import type { SelectionFormat } from '@/lib/rich-text-format';
import type { VisualSection } from '@/lib/visual-sections';
import type {
  BackendStatus,
  BackendSummary,
  MediaTarget,
  VisualContentRow,
  VisualSectionOverlayItem,
} from '@/types/unified';
import type { useBlockDrag } from './useBlockDrag';
import type { VisualEditComposerApi } from './useVisualEditComposer';
import type { useVisualEditContextMenu } from './useVisualEditContextMenu';
import type { ModifiedBlockItem, ModifiedDataPointItem } from './VisualDiffModal';
import type { VisualEditorSidebar } from './VisualEditorSidebar';
import type { ImageEditSession, InlineEditSession, LinkModalRequest } from './visual-edit-types';

type ContextMenuState = ReturnType<typeof useVisualEditContextMenu>;
type BlockDragState = ReturnType<typeof useBlockDrag>;

type SidebarProps = ComponentProps<typeof VisualEditorSidebar>;

export interface VisualAddBlockDetail {
  type: Block['type'];
  afterIndex: number | null;
}

/**
 * The values the composer surface renders, grouped by the thing that owns them.
 * The surface never receives the overlay's setters wholesale: each slice below
 * is the data a child contract actually uses.
 */
export interface VisualEditComposerScope {
  document: {
    blocks: Block[];
    contentRow: VisualContentRow | null;
    pageTitle: string;
    pageSlug: string;
    pageFeaturedImage: string;
    pageStatus: 'publish' | 'draft';
    history: EditorHistory;
    documentLoadState: string;
    activeRegionId: string | null;
    activeRegion: { label?: string } | null;
    renderedPageRegions: Array<{ id: string; label?: string }>;
    draftScope: string;
    dirty: boolean;
    savedBody: string;
    recoveredDraft: Block[] | null;
    recoveredDraftBlockedReason: string | null;
    unsaveableReason: string | null;
    documentReadRefusal: () => string | null;
    restoreRecovered: () => void;
    discardRecovered: () => void;
    retryDocumentLoad: () => void;
    selectRegion: (regionId: string | null) => void;
    pushPost: () => void;
    pendingRegionLabel: string | null;
    pathname: string;
    target: { label?: string; editUrl?: string | null } | null;
    toggle: SidebarProps['onToggle'];
    enabled: boolean;
    isAdmin: boolean;
    isComposerWorkspace: boolean;
  };
  composer: {
    api: VisualEditComposerApi;
    isOpen: boolean;
    blockIndex: number | null;
    selectedIds: string[];
    selectedIndexes: ReadonlySet<number>;
    selectedTargets: import('./useVisualEditComposer').VisualEditComposerTarget[];
    takenAnchorIds: string[];
    props: SidebarProps['composerProps'];
    isActiveForRail: boolean;
  };
  selection: {
    activeBlockIndex: number | null;
    selectedBlockIds: Set<string>;
    selectedBlockIndexes: ReadonlySet<number>;
    setActiveBlockIndex: (index: number | null) => void;
    clearSelection: () => void;
    toggleBlockSelection: (index: number) => void;
    selectBlockOnly: (index: number) => void;
    hasCopiedStyles: boolean;
    setHasCopiedStyles: (value: boolean) => void;
  };
  sections: {
    sections: VisualSection[];
    sectionOverlays: VisualSectionOverlayItem[];
    showSectionBadges: boolean;
    setShowSectionBadges: Dispatch<SetStateAction<boolean>>;
    showAllSectionBorders: boolean;
    setShowAllSectionBorders: Dispatch<SetStateAction<boolean>>;
    sectionActionsAvailable: boolean;
    savingBackend: boolean;
    enabledSectionKeys: Set<string>;
    blockFrames: () => Array<{ blockIndex: number }>;
    beginBlockDrag: ComponentProps<
      typeof import('./SectionOverlayLayer').SectionOverlayLayer
    >['onBeginDrag'];
    moveBlockToVisibleNeighbour: (index: number, direction: 'up' | 'down') => void;
    toggleSectionFrame: (index: number) => void;
    jumpTo: (index: number) => void;
    revealBlock: (index: number) => void;
  };
  inline: {
    session: InlineEditSession | null;
    counts: { chars: number; words: number };
    setCounts: (counts: { chars: number; words: number }) => void;
    region: {
      apply: (command: EditorCommandId) => void;
      insertEmoji: (emoji: string) => boolean;
      format: SelectionFormat;
    };
    imageSession: ImageEditSession | null;
    isUploadingImage: boolean;
    imageFileInputRef: { current: HTMLInputElement | null };
    onUploadClick: () => void;
    onDirectImageUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
    onCancelImageEdit: (session: ImageEditSession) => void;
    onSaveImageAlt: (session: ImageEditSession, alt: string) => Promise<boolean>;
    altTextModal: { value: string } | null;
    isSavingAlt: boolean;
    setAltTextModal: (modal: { session: ImageEditSession; value: string } | null) => void;
    setAltTextValue: (value: string) => void;
    cancelAltModal: () => void;
    saveAltText: () => void;
  };
  link: {
    entry: LinkEntryController<LinkModalRequest>;
    open: (request: LinkModalRequest) => void;
    quickRoutes: string[];
    isSlashMenuOpen: boolean;
    toggleSlash: () => void;
    closeSlash: () => void;
    runWithSlashSelection: (run: () => void) => void;
    insertFromSlash: () => void;
    openGhostwriter: () => void;
  };
  dialogs: {
    settingsOpen: boolean;
    setSettingsOpen: Dispatch<SetStateAction<boolean>>;
    titleId: string;
    slugId: string;
    featuredImageId: string;
    setPageTitle: Dispatch<SetStateAction<string>>;
    setPageSlug: Dispatch<SetStateAction<string>>;
    setPageFeaturedImage: Dispatch<SetStateAction<string>>;
    setPageStatus: Dispatch<SetStateAction<'publish' | 'draft'>>;
    previewTab: 'serp' | 'social';
    setPreviewTab: Dispatch<SetStateAction<'serp' | 'social'>>;
    savePageSettings: (event: React.FormEvent) => void;
    exportPageJson: () => void;
    importPageJson: () => void;
    saveDisabled: boolean;
    importDisabled: boolean;
    importTitle: string;
    savingBackend: boolean;
    mediaOpen: boolean;
    setMediaOpen: (open: boolean) => void;
    selectMedia: (media: {
      url: string;
      alt?: string;
      name: string;
      width?: number | null;
      height?: number | null;
    }) => void;
    revisionsOpen: boolean;
    setRevisionsOpen: (open: boolean) => void;
    revisionsContentId: number | null;
    setRevisionsContentId: (id: number | null) => void;
    revisionsLoading: boolean;
    revisions: ContentRevision[];
    restoreDisabled: boolean;
    restoreRevision: (id: number) => void;
    shortcutsOpen: boolean;
    setShortcutsOpen: Dispatch<SetStateAction<boolean>>;
    diagnosticsOpen: boolean;
    setDiagnosticsOpen: Dispatch<SetStateAction<boolean>>;
    backendStatus: BackendStatus | null;
    backendSummary: BackendSummary | null;
    statusLoading: boolean;
    probeBackend: () => void;
    crmOpen: boolean;
    setCrmOpen: (open: boolean) => void;
    crmTab: 'constituents' | 'events' | 'news' | 'links';
    blockLibraryOpen: boolean;
    setBlockLibraryOpen: (open: boolean) => void;
    libraryTargetIndex: number | null;
    pageNavigatorOpen: boolean;
    setPageNavigatorOpen: Dispatch<SetStateAction<boolean>>;
    deleteConfirmIndexes: number[] | null;
    setDeleteConfirmIndexes: Dispatch<SetStateAction<number[] | null>>;
    reorderConfirm: { fromIndex: number; toIndex: number; label: string } | null;
    setReorderConfirm: Dispatch<
      SetStateAction<{ fromIndex: number; toIndex: number; label: string } | null>
    >;
    pendingRegionSwitch: {
      stage: 'page-confirm' | 'composer-close';
      regionId: string | null;
    } | null;
    setPendingRegionSwitch: Dispatch<
      SetStateAction<{ stage: 'page-confirm' | 'composer-close'; regionId: string | null } | null>
    >;
    pendingRouteChange: { restoreRoute: string } | null;
    stayOnPendingRoute: () => void;
    discardPendingRoute: () => void;
  };
  chrome: {
    sidebarActiveTab: SidebarProps['activeSidebarTab'];
    setSidebarActiveTab: SidebarProps['onSidebarTabChange'];
    dockCollapsed: boolean;
    toggleDockCollapsed: () => void;
    showInspector: boolean;
    toggleInspector: () => void;
    showHealthDetails: boolean;
    setShowHealthDetails: Dispatch<SetStateAction<boolean>>;
    viewportMode: SidebarProps['viewportMode'];
    deviceOrientation: SidebarProps['deviceOrientation'];
    setViewportMode: SidebarProps['onSetViewportMode'];
    rotateOrientation: SidebarProps['onRotateOrientation'];
    themeMode: SidebarProps['themeMode'];
    effectiveTheme: SidebarProps['effectiveTheme'];
    cycleTheme: SidebarProps['onCycleTheme'];
    modifiedBlocks: ModifiedBlockItem[];
    modifiedDataPoints: ModifiedDataPointItem[];
    revertDataPoint: (key: string) => void;
    commandPaletteOpen: boolean;
    setCommandPaletteOpen: Dispatch<SetStateAction<boolean>>;
    dataPointDrawerOpen: boolean;
    setDataPointDrawerOpen: Dispatch<SetStateAction<boolean>>;
    a11yOpen: boolean;
    setA11yOpen: Dispatch<SetStateAction<boolean>>;
    diffOpen: boolean;
    setDiffOpen: Dispatch<SetStateAction<boolean>>;
    paletteCanSave: boolean;
    paletteBlockedReason: string | undefined;
    /** The shared internal-link gate: the destinations that stopped a write. */
    linkGate: {
      links: InternalLink[];
      intent: LinkGateIntent | null;
      onConfirm: () => void;
    };
    handleUndo: () => void;
    handleRedo: () => void;
    saveDocument: (message: string) => void;
    openMedia: (target: MediaTarget) => void;
    openPageSettings: () => void;
    openRevisions: () => void;
    openCrmWithTab: (tab?: 'constituents' | 'events' | 'news' | 'links') => void;
    openShortcuts: () => void;
    openDiagnostics: () => void;
    openDataPoints: () => void;
    openA11y: () => void;
    openDiff: () => void;
    openBlockLibrary: (index: number | null) => void;
    openNavigator: () => void;
    blockTypeOptions: ReadonlyArray<{ type: Block['type']; label: string }>;
    confirmRegionSwitch: () => void;
    moveBlockTo: (from: number, to: number) => Promise<void> | void;
  };
  context: ContextMenuState;
  drag: BlockDragState;
  actions: {
    cancelInline: (session: InlineEditSession) => void;
    commitInline: (session: InlineEditSession) => Promise<void> | void;
    persist: (blocks: Block[], message?: string) => Promise<unknown> | unknown;
    addSection: SidebarProps['onAddBlock'];
    insertTemplate: NonNullable<SidebarProps['onAddBlockTemplate']>;
    openEditSection: SidebarProps['onOpenEditSection'];
    openComposer: (mode: 'block' | 'section', index: number) => void;
    closeComposer: () => void;
    requestComposerClose: () => void;
    navigateComposer: (direction: 'next' | 'previous') => void;
    duplicateSection: (index: number) => void;
    moveSection: (index: number, direction: 'up' | 'down') => void;
    convertSection: (
      index: number,
      type: LeafBlockType,
      options?: { headingLevel?: import('@/lib/blocks').HeadingLevel; calloutTone?: CalloutTone }
    ) => void;
    deleteSection: (index: number) => void;
    deleteSections: (indexes: number[]) => Promise<void> | void;
    togglePageStatus: () => void;
    initializeCmsPage: () => void;
    reorderWithConfirmation: (from: number, to: number) => void;
    copyBlockJson: () => void;
    pasteBlockJson: () => void;
    openMedia: (target: MediaTarget) => void;
    copyStyles: (index: number, label: string) => void;
    pasteStyles: (index: number, label: string) => void;
    onSlashCommand: (command: string) => void;
  };
}
