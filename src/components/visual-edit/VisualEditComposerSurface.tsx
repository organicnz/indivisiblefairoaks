'use client';

import { GripVertical } from 'lucide-react';
import { CRMMediaLibraryModal } from '@/components/admin/crm/composer/CRMMediaLibraryModal';
import { LinkGateWarning } from '@/components/admin/editorial/LinkGateWarning';
import { Editor } from '@/components/editor';
import { AltTextDialog } from './AltTextDialog';
import { BatchSelectionBar } from './BatchSelectionBar';
import { BlockContextMenu } from './BlockContextMenu';
import { BlockLibraryModal } from './BlockLibraryModal';
import { BreadcrumbBar } from './BreadcrumbBar';
import { buildVisualEditCanvasProps } from './buildVisualEditCanvasProps';
import {
  buildVisualEditA11yProps,
  buildVisualEditCommandProps,
  buildVisualEditConfirmationProps,
  buildVisualEditContextProps,
  buildVisualEditDataPointProps,
  buildVisualEditDiffProps,
  buildVisualEditNavigatorProps,
} from './buildVisualEditChromeProps';
import {
  buildVisualEditDialogProps,
  buildVisualEditMediaProps,
} from './buildVisualEditDialogProps';
import { buildVisualEditPageChromeProps } from './buildVisualEditPageChromeProps';
import { buildVisualEditSidebarProps } from './buildVisualEditSidebarProps';
import { CommandPalette } from './CommandPalette';
import { CRMPanel } from './CRMPanel';
import { DataPointDrawer } from './DataPointDrawer';
import {
  DeleteSectionsDialog,
  RegionSwitchDialog,
  ReorderSectionDialog,
  RouteLeaveDialog,
} from './EditorConfirmationDialogs';
import { ElementInspectorHud } from './ElementInspectorHud';
import { KeyboardShortcutsDialog } from './KeyboardShortcutsDialog';
import { PageA11yAuditor } from './PageA11yAuditor';
import { PageNavigatorDrawer } from './PageNavigatorDrawer';
import { PageSettingsDialog } from './PageSettingsDialog';
import { RecoveredDraftBanner } from './RecoveredDraftBanner';
import { RevisionsHistoryDialog } from './RevisionsHistoryDialog';
import { SectionOverlayLayer } from './SectionOverlayLayer';
import { SlashCommandMenu } from './SlashCommandMenu';
import { SystemDiagnosticsDialog } from './SystemDiagnosticsDialog';
import { ViewportDeviceBar } from './ViewportDeviceBar';
import { VisualDiffModal } from './VisualDiffModal';
import { VisualEditorSidebar } from './VisualEditorSidebar';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

type Slice<K extends keyof VisualEditComposerScope> = VisualEditComposerScope[K];

/**
 * Explicit slices, one prop each. The surface never receives the overlay or a
 * flat options bag; a child gets only the slices its own contract uses.
 */
export interface VisualEditComposerSurfaceProps {
  document: Slice<'document'>;
  composer: Slice<'composer'>;
  selection: Slice<'selection'>;
  sections: Slice<'sections'>;
  inline: Slice<'inline'>;
  link: Slice<'link'>;
  dialogs: Slice<'dialogs'>;
  chrome: Slice<'chrome'>;
  context: Slice<'context'>;
  drag: Slice<'drag'>;
  actions: Slice<'actions'>;
}

type CanvasProps = Pick<
  VisualEditComposerSurfaceProps,
  'document' | 'sections' | 'selection' | 'inline' | 'link' | 'composer' | 'chrome' | 'actions'
>;

function CanvasSurface(props: CanvasProps) {
  const canvas = buildVisualEditCanvasProps(props);
  return (
    <>
      <RecoveredDraftBanner {...canvas.banner} />
      {canvas.sectionOverlay ? <SectionOverlayLayer {...canvas.sectionOverlay} /> : null}
      {canvas.batchBar ? <BatchSelectionBar {...canvas.batchBar} /> : null}
      {canvas.slashMenu ? <SlashCommandMenu {...canvas.slashMenu} /> : null}
    </>
  );
}

type SidebarSurfaceProps = Pick<
  VisualEditComposerSurfaceProps,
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

function SidebarSurface(props: SidebarSurfaceProps) {
  return (
    <>
      <input
        ref={props.inline.imageFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
        className="hidden"
        onChange={props.inline.onDirectImageUpload}
        aria-hidden="true"
        tabIndex={-1}
      />
      <VisualEditorSidebar {...buildVisualEditSidebarProps(props)} />
    </>
  );
}

type DialogsSurfaceProps = Pick<
  VisualEditComposerSurfaceProps,
  'document' | 'dialogs' | 'inline' | 'chrome' | 'actions' | 'link'
>;

function DialogsSurface(props: DialogsSurfaceProps) {
  const dialogs = buildVisualEditDialogProps(props);
  const media = buildVisualEditMediaProps(props);
  const { link } = props;
  return (
    <>
      <PageSettingsDialog {...dialogs.settings} />
      {media ? <CRMMediaLibraryModal {...media} /> : null}
      <RevisionsHistoryDialog {...dialogs.revisions} />
      <KeyboardShortcutsDialog {...dialogs.shortcuts} />
      <SystemDiagnosticsDialog {...dialogs.diagnostics} />
      {link.entry.isOpen && link.entry.context ? (
        <Editor.LinkDialog
          controller={link.entry}
          presentation="modal"
          title={link.entry.context.editAnchor ? 'Edit link' : 'Insert link'}
          description={
            link.entry.context.editAnchor
              ? 'Change the destination URL for this link.'
              : 'Enter the destination URL for the selected text.'
          }
          editing={Boolean(link.entry.context.editAnchor)}
          quickRoutes={link.quickRoutes}
          insertLabel="Insert link"
          updateLabel={link.entry.context.editAnchor ? 'Save link' : 'Update link'}
        />
      ) : null}
      {dialogs.altText ? <AltTextDialog {...dialogs.altText} /> : null}
      <CRMPanel {...dialogs.crm} />
    </>
  );
}

type ChromeSurfaceProps = Pick<
  VisualEditComposerSurfaceProps,
  | 'document'
  | 'composer'
  | 'selection'
  | 'sections'
  | 'inline'
  | 'dialogs'
  | 'chrome'
  | 'context'
  | 'drag'
  | 'actions'
>;

function ChromeSurface(props: ChromeSurfaceProps) {
  const pageChrome = buildVisualEditPageChromeProps(props);
  const command = buildVisualEditCommandProps(props);
  const navigator = buildVisualEditNavigatorProps(props);
  const diff = buildVisualEditDiffProps(props);
  const context = buildVisualEditContextProps(props);
  const { drag, dialogs, actions } = props;
  const { linkGate } = props.chrome;
  return (
    <>
      {linkGate.links.length > 0 && linkGate.intent ? (
        <div className="fixed inset-x-0 top-3 z-[10030] mx-auto w-[min(40rem,calc(100vw-1.5rem))]">
          <LinkGateWarning
            links={linkGate.links}
            intent={linkGate.intent}
            onConfirm={linkGate.onConfirm}
          />
        </div>
      ) : null}
      <BreadcrumbBar {...pageChrome.breadcrumb} />
      <ViewportDeviceBar {...pageChrome.viewport} />
      <ElementInspectorHud {...pageChrome.inspector} />
      <CommandPalette {...command} />
      <DataPointDrawer {...buildVisualEditDataPointProps(props)} />
      <PageA11yAuditor {...buildVisualEditA11yProps(props)} />
      <VisualDiffModal {...diff} />
      <BlockLibraryModal
        open={dialogs.blockLibraryOpen}
        onClose={() => dialogs.setBlockLibraryOpen(false)}
        insertTargetIndex={dialogs.libraryTargetIndex}
        onInsertBlock={actions.insertTemplate}
      />
      <PageNavigatorDrawer {...navigator} />
      {drag.blockDrag?.indicator ? (
        <div
          data-testid="block-drop-indicator"
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: `${drag.blockDrag.indicator.top - 1.5}px`,
            left: `${drag.blockDrag.indicator.left}px`,
            width: `${drag.blockDrag.indicator.width}px`,
          }}
          className="pointer-events-none z-[10020] h-[3px] rounded-full bg-accent-gold shadow-[0_0_14px_rgba(245,158,11,0.9)]"
        >
          <span className="absolute -left-1 -top-[3px] size-2.5 rounded-full bg-accent-gold" />
        </div>
      ) : null}
      {drag.blockDrag ? (
        <div
          data-testid="block-drag-hud"
          className="pointer-events-none fixed bottom-8 left-1/2 -translate-x-1/2 z-[10025] flex items-center gap-2 rounded-full border border-accent-gold/60 bg-slate-950/95 px-4 py-2 text-xs font-bold text-white shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <GripVertical size={14} className="text-accent-gold" />
          <span>
            Moving Section #{drag.blockDrag.fromIndex + 1} → Position #
            {drag.blockDrag.insertion + 1}
          </span>
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
            Esc to cancel
          </span>
        </div>
      ) : null}
      {context ? <BlockContextMenu {...context} /> : null}
    </>
  );
}

type ConfirmationsSurfaceProps = Pick<
  VisualEditComposerSurfaceProps,
  'document' | 'dialogs' | 'sections' | 'selection' | 'chrome' | 'actions'
>;

function ConfirmationsSurface(props: ConfirmationsSurfaceProps) {
  const confirmations = buildVisualEditConfirmationProps(props);
  return (
    <>
      {confirmations.regionSwitch ? <RegionSwitchDialog {...confirmations.regionSwitch} /> : null}
      {confirmations.deleteConfirm ? (
        <DeleteSectionsDialog {...confirmations.deleteConfirm} />
      ) : null}
      {confirmations.reorderConfirm ? (
        <ReorderSectionDialog {...confirmations.reorderConfirm} />
      ) : null}
      {confirmations.routeLeave ? <RouteLeaveDialog {...confirmations.routeLeave} /> : null}
    </>
  );
}

export function VisualEditComposerSurface(props: VisualEditComposerSurfaceProps) {
  const {
    document,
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
  } = props;
  return (
    <>
      <CanvasSurface
        document={document}
        composer={composer}
        selection={selection}
        sections={sections}
        inline={inline}
        link={link}
        chrome={chrome}
        actions={actions}
      />
      <SidebarSurface
        document={document}
        composer={composer}
        selection={selection}
        sections={sections}
        inline={inline}
        link={link}
        chrome={chrome}
        actions={actions}
        dialogs={dialogs}
      />
      <DialogsSurface
        document={document}
        dialogs={dialogs}
        inline={inline}
        chrome={chrome}
        actions={actions}
        link={link}
      />
      <ChromeSurface
        document={document}
        composer={composer}
        selection={selection}
        sections={sections}
        inline={inline}
        dialogs={dialogs}
        chrome={chrome}
        context={context}
        drag={drag}
        actions={actions}
      />
      <ConfirmationsSurface
        document={document}
        dialogs={dialogs}
        sections={sections}
        selection={selection}
        chrome={chrome}
        actions={actions}
      />
    </>
  );
}
