import type { ComponentProps } from 'react';
import { canRedo, canUndo } from '@/lib/editor-history';
import type { BlockContextMenu } from './BlockContextMenu';
import type { CommandPalette } from './CommandPalette';
import type { DataPointDrawer } from './DataPointDrawer';
import type {
  DeleteSectionsDialog,
  RegionSwitchDialog,
  ReorderSectionDialog,
  RouteLeaveDialog,
} from './EditorConfirmationDialogs';
import type { PageA11yAuditor } from './PageA11yAuditor';
import type { PageNavigatorDrawer } from './PageNavigatorDrawer';
import type { VisualDiffModal } from './VisualDiffModal';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

type CommandProps = ComponentProps<typeof CommandPalette>;
type NavigatorProps = ComponentProps<typeof PageNavigatorDrawer>;
type A11yProps = ComponentProps<typeof PageA11yAuditor>;
type DataPointProps = ComponentProps<typeof DataPointDrawer>;
type DiffProps = ComponentProps<typeof VisualDiffModal>;
type ContextProps = ComponentProps<typeof BlockContextMenu>;
type RegionProps = ComponentProps<typeof RegionSwitchDialog>;
type DeleteProps = ComponentProps<typeof DeleteSectionsDialog>;
type ReorderProps = ComponentProps<typeof ReorderSectionDialog>;
type RouteProps = ComponentProps<typeof RouteLeaveDialog>;

type CommandScope = Pick<
  VisualEditComposerScope,
  'document' | 'composer' | 'selection' | 'sections' | 'chrome' | 'dialogs' | 'actions'
>;

export function buildVisualEditCommandProps(scope: CommandScope): CommandProps {
  const { document: doc, composer, selection, sections, chrome, dialogs, actions } = scope;
  return {
    open: chrome.commandPaletteOpen,
    onOpenChange: chrome.setCommandPaletteOpen,
    sections: sections.sections,
    onSelectSection: (index) => {
      sections.jumpTo(index);
      actions.openEditSection(index);
    },
    onAddNewBlock: actions.addSection,
    onSave: () =>
      chrome.saveDocument(
        doc.contentRow ? 'Page saved to Supabase' : 'Page connected to Supabase CMS'
      ),
    canSave: chrome.paletteCanSave,
    saveBlockedReason: chrome.paletteBlockedReason,
    onUndo: chrome.handleUndo,
    canUndo: canUndo(doc.history) && doc.documentLoadState === 'ready',
    onRedo: chrome.handleRedo,
    canRedo: canRedo(doc.history) && doc.documentLoadState === 'ready',
    viewportMode: chrome.viewportMode,
    onSetViewportMode: chrome.setViewportMode,
    onRotateOrientation: chrome.rotateOrientation,
    deviceOrientation: chrome.deviceOrientation,
    themeMode: chrome.themeMode,
    onCycleTheme: chrome.cycleTheme,
    showBadges: sections.showSectionBadges,
    onToggleBadges: () => sections.setShowSectionBadges((previous) => !previous),
    showFrames: sections.showAllSectionBorders,
    onToggleFrames: () => sections.setShowAllSectionBorders((previous) => !previous),
    showInspector: chrome.showInspector,
    onToggleInspector: chrome.toggleInspector,
    onOpenMedia: () => actions.openMedia('section'),
    onOpenSettings: chrome.openPageSettings,
    onOpenRevisions: chrome.openRevisions,
    onOpenCrm: (tab) => chrome.openCrmWithTab(tab),
    onOpenShortcuts: () => dialogs.setShortcutsOpen(true),
    onOpenDiagnostics: () => dialogs.setDiagnosticsOpen(true),
    onOpenDataPoints: () => chrome.setDataPointDrawerOpen(true),
    onOpenA11yAuditor: () => chrome.setA11yOpen(true),
    onOpenDiff: () => chrome.setDiffOpen(true),
    onOpenVisualComposer: () => actions.openComposer('block', selection.activeBlockIndex ?? 0),
    onOpenBlockLibrary: () => chrome.openBlockLibrary(selection.activeBlockIndex),
    onOpenNavigator: () => dialogs.setPageNavigatorOpen(true),
    onExportJson: dialogs.exportPageJson,
    onExit: doc.toggle,
  };
}

type NavigatorScope = Pick<
  VisualEditComposerScope,
  'document' | 'selection' | 'sections' | 'dialogs' | 'actions' | 'chrome'
>;

export function buildVisualEditNavigatorProps(scope: NavigatorScope): NavigatorProps {
  const { document: doc, selection, sections, dialogs, actions, chrome } = scope;
  return {
    open: dialogs.pageNavigatorOpen,
    onClose: () => dialogs.setPageNavigatorOpen(false),
    sections: sections.sections,
    blocks: doc.blocks,
    activeBlockIndex: selection.activeBlockIndex,
    onSelectBlock: (index) => sections.jumpTo(index),
    onMoveBlock: (index, direction) => actions.moveSection(index, direction),
    onReorderBlock: actions.reorderWithConfirmation,
    onDuplicateBlock: (index) => actions.duplicateSection(index),
    onDeleteBlock: (index) => actions.deleteSection(index),
    onOpenComposer: (index, mode = 'block') => actions.openComposer(mode, index),
    onOpenLibrary: (index) => chrome.openBlockLibrary(index ?? null),
  };
}

type DiffScope = Pick<VisualEditComposerScope, 'document' | 'chrome' | 'sections' | 'actions'>;

export function buildVisualEditDiffProps(scope: DiffScope): DiffProps {
  const { document: doc, chrome, actions } = scope;
  return {
    open: chrome.diffOpen,
    onOpenChange: chrome.setDiffOpen,
    modifiedDataPoints: chrome.modifiedDataPoints,
    modifiedBlocks: chrome.modifiedBlocks,
    onRevertDataPoint: chrome.revertDataPoint,
    onSaveAll: () => {
      chrome.saveDocument(
        doc.contentRow ? 'Page saved to Supabase' : 'Page connected to Supabase CMS'
      );
      chrome.setDiffOpen(false);
    },
    isSaving: scope.sections.savingBackend,
    saveBlockedReason: doc.unsaveableReason ?? undefined,
  };
}

type ContextScope = Pick<VisualEditComposerScope, 'context' | 'document' | 'chrome' | 'actions'>;

export function buildVisualEditContextProps(scope: ContextScope): ContextProps | null {
  const { context, actions } = scope;
  if (!context.contextMenu) return null;
  const index = context.contextMenu.blockIndex;
  return {
    blockIndex: index,
    blockCount: scope.document.blocks.length,
    x: context.contextMenu.x,
    y: context.contextMenu.y,
    position: context.contextMenuPosition,
    menuRef: context.contextMenuRef,
    onKeyDown: context.handleContextMenuKeyDown,
    onCustomize: () => {
      actions.openComposer('block', index);
      context.closeContextMenu(true);
    },
    onRowSettings: () => {
      actions.openComposer('section', index);
      context.closeContextMenu(true);
    },
    onEditContent: () => {
      actions.openEditSection(index);
      context.closeContextMenu(true);
    },
    onDuplicate: () => {
      actions.duplicateSection(index);
      context.closeContextMenu(true);
    },
    onMoveUp: () => {
      actions.moveSection(index, 'up');
      context.closeContextMenu(true);
    },
    onMoveDown: () => {
      actions.moveSection(index, 'down');
      context.closeContextMenu(true);
    },
    onAddBelow: () => {
      scope.chrome.openBlockLibrary(index + 1);
      context.closeContextMenu(true);
    },
    onDelete: () => {
      actions.deleteSection(index);
      context.closeContextMenu(true);
    },
  };
}

type ConfirmationScope = Pick<
  VisualEditComposerScope,
  'document' | 'dialogs' | 'sections' | 'selection' | 'chrome' | 'actions'
>;

export function buildVisualEditConfirmationProps(scope: ConfirmationScope): {
  regionSwitch: RegionProps | null;
  deleteConfirm: DeleteProps | null;
  reorderConfirm: ReorderProps | null;
  routeLeave: RouteProps | null;
} {
  const { dialogs, sections, selection, actions, chrome } = scope;
  return {
    regionSwitch:
      dialogs.pendingRegionSwitch?.stage === 'page-confirm'
        ? {
            regionLabel: scope.document.pendingRegionLabel ?? '',
            onKeepEditing: () => dialogs.setPendingRegionSwitch(null),
            onDiscard: chrome.confirmRegionSwitch,
          }
        : null,
    deleteConfirm:
      dialogs.deleteConfirmIndexes !== null
        ? {
            indexes: dialogs.deleteConfirmIndexes,
            sectionLabel:
              sections.sections.find(
                (section) => section.blockIndex === dialogs.deleteConfirmIndexes?.[0]
              )?.label || '',
            saving: sections.savingBackend,
            onCancel: () => dialogs.setDeleteConfirmIndexes(null),
            onConfirm: () => {
              const indexes = dialogs.deleteConfirmIndexes;
              dialogs.setDeleteConfirmIndexes(null);
              if (indexes) void actions.deleteSections(indexes);
            },
          }
        : null,
    reorderConfirm: dialogs.reorderConfirm
      ? {
          label: dialogs.reorderConfirm.label,
          fromIndex: dialogs.reorderConfirm.fromIndex,
          toIndex: dialogs.reorderConfirm.toIndex,
          saving: sections.savingBackend,
          onCancel: () => dialogs.setReorderConfirm(null),
          onConfirm: () => {
            const pending = dialogs.reorderConfirm;
            dialogs.setReorderConfirm(null);
            if (pending) void chrome.moveBlockTo(pending.fromIndex, pending.toIndex);
          },
        }
      : null,
    routeLeave: dialogs.pendingRouteChange
      ? {
          pathname: scope.document.pathname,
          onStay: dialogs.stayOnPendingRoute,
          onDiscard: dialogs.discardPendingRoute,
        }
      : null,
  };
}

export function buildVisualEditA11yProps(
  scope: Pick<VisualEditComposerScope, 'chrome'>
): A11yProps {
  return { isOpen: scope.chrome.a11yOpen, onClose: () => scope.chrome.setA11yOpen(false) };
}

export function buildVisualEditDataPointProps(
  scope: Pick<VisualEditComposerScope, 'chrome'>
): DataPointProps {
  return {
    isOpen: scope.chrome.dataPointDrawerOpen,
    onClose: () => scope.chrome.setDataPointDrawerOpen(false),
  };
}
