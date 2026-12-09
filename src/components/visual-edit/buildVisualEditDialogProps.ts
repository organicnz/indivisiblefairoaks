import type { ComponentProps } from 'react';
import type { AltTextDialog } from './AltTextDialog';
import type { BlockLibraryModal } from './BlockLibraryModal';
import type { CRMPanel } from './CRMPanel';
import type { KeyboardShortcutsDialog } from './KeyboardShortcutsDialog';
import type { PageSettingsDialog } from './PageSettingsDialog';
import type { RevisionsHistoryDialog } from './RevisionsHistoryDialog';
import type { SystemDiagnosticsDialog } from './SystemDiagnosticsDialog';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

type SettingsProps = ComponentProps<typeof PageSettingsDialog>;
type RevisionsProps = ComponentProps<typeof RevisionsHistoryDialog>;
type ShortcutsProps = ComponentProps<typeof KeyboardShortcutsDialog>;
type DiagnosticsProps = ComponentProps<typeof SystemDiagnosticsDialog>;
type AltProps = ComponentProps<typeof AltTextDialog>;
type CrmProps = ComponentProps<typeof CRMPanel>;
type LibraryProps = ComponentProps<typeof BlockLibraryModal>;

export interface VisualEditDialogProps {
  settings: SettingsProps;
  revisions: RevisionsProps;
  shortcuts: ShortcutsProps;
  diagnostics: DiagnosticsProps;
  altText: AltProps | null;
  crm: CrmProps;
  library: LibraryProps;
}

type DialogScope = Pick<
  VisualEditComposerScope,
  'document' | 'dialogs' | 'inline' | 'chrome' | 'actions'
>;

export function buildVisualEditDialogProps(scope: DialogScope): VisualEditDialogProps {
  const { document: doc, dialogs, inline, chrome, actions } = scope;
  return {
    settings: {
      open: dialogs.settingsOpen,
      onOpenChange: dialogs.setSettingsOpen,
      titleId: dialogs.titleId,
      slugId: dialogs.slugId,
      featuredImageId: dialogs.featuredImageId,
      title: doc.pageTitle,
      slug: doc.pageSlug,
      featuredImage: doc.pageFeaturedImage,
      status: doc.pageStatus,
      onTitleChange: dialogs.setPageTitle,
      onSlugChange: dialogs.setPageSlug,
      onFeaturedImageChange: dialogs.setPageFeaturedImage,
      onStatusChange: dialogs.setPageStatus,
      activeRegion: doc.activeRegion as SettingsProps['activeRegion'],
      pathname: doc.pathname,
      previewTab: dialogs.previewTab,
      onPreviewTabChange: dialogs.setPreviewTab,
      onOpenMedia: () => actions.openMedia('featured'),
      onSave: dialogs.savePageSettings,
      onExport: dialogs.exportPageJson,
      onImport: dialogs.importPageJson,
      exportDisabled: Boolean(doc.documentReadRefusal()),
      exportTitle: doc.documentReadRefusal() ?? 'Export page document and blocks as JSON',
      importDisabled: dialogs.importDisabled,
      importTitle: dialogs.importTitle,
      saveDisabled: dialogs.saveDisabled,
      saveTitle: doc.unsaveableReason ?? 'Save page settings to Supabase',
      savingBackend: dialogs.savingBackend,
    },
    revisions: {
      open: dialogs.revisionsOpen,
      onOpenChange: (open) => {
        dialogs.setRevisionsOpen(open);
        if (!open) dialogs.setRevisionsContentId(null);
      },
      dirty: doc.dirty,
      revisionsLoading: dialogs.revisionsLoading,
      revisions: dialogs.revisions,
      restoreDisabled: dialogs.restoreDisabled,
      onRestore: dialogs.restoreRevision,
    },
    shortcuts: { open: dialogs.shortcutsOpen, onOpenChange: dialogs.setShortcutsOpen },
    diagnostics: {
      open: dialogs.diagnosticsOpen,
      onOpenChange: dialogs.setDiagnosticsOpen,
      backendStatus: dialogs.backendStatus,
      backendSummary: dialogs.backendSummary,
      statusLoading: dialogs.statusLoading,
      onProbe: dialogs.probeBackend,
    },
    altText: inline.altTextModal
      ? {
          value: inline.altTextModal.value,
          saving: inline.isSavingAlt,
          readRefusal: doc.documentReadRefusal(),
          onValueChange: inline.setAltTextValue,
          onCancel: inline.cancelAltModal,
          onSave: inline.saveAltText,
        }
      : null,
    crm: {
      isOpen: dialogs.crmOpen,
      onClose: () => dialogs.setCrmOpen(false),
      initialTab: dialogs.crmTab,
    },
    library: {
      open: dialogs.blockLibraryOpen,
      onClose: () => dialogs.setBlockLibraryOpen(false),
      insertTargetIndex: dialogs.libraryTargetIndex,
      onInsertBlock: actions.insertTemplate,
    },
  };
}

export function buildVisualEditMediaProps(scope: Pick<VisualEditComposerScope, 'dialogs'>) {
  const { dialogs } = scope;
  return dialogs.mediaOpen
    ? ({
        isOpen: true,
        onClose: () => dialogs.setMediaOpen(false),
        onSelectMedia: dialogs.selectMedia,
        initialFolder: 'content' as const,
      } as const)
    : null;
}
