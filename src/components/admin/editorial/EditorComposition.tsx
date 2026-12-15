'use client';

import { Eye } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import type {
  ContentPreviewInput,
  NewsletterPreviewInput,
} from '@/lib/content-types/previews/types';
import { cn } from '@/lib/utils';
import { DocumentEditorAlerts, type DocumentEditorAlertsProps } from './DocumentEditorAlerts';
import { EditorActionBar, type EditorActionBarProps } from './EditorActionBar';
import { EditorDocumentField, type EditorDocumentFieldProps } from './EditorDocumentField';
import { EditorPreview } from './EditorPreview';
import { EditorWorkspace } from './EditorWorkspace';
import type { EditorWorkspaceHistory } from './editor-action-state';

type EditorPreviewConfig =
  | {
      /** Page, post, action and event previews open the shared dialog. */
      mode: 'dialog';
      input: ContentPreviewInput;
    }
  | {
      /** The bulletin archive card is always visible in the workspace rail. */
      mode: 'rail';
      input: NewsletterPreviewInput;
    };

type EditorActionBarConfig = Omit<EditorActionBarProps, 'placement' | 'history' | 'actions'> & {
  actions?: ReactNode;
};

interface EditorCompositionBaseProps {
  /** `header` puts the action bar above the workspace; `footer` below it. */
  placement: 'header' | 'footer';
  /** One history stack for the document toolbars and the shared action bar. */
  history: EditorWorkspaceHistory;
  alerts: DocumentEditorAlertsProps;
  actionBar: EditorActionBarConfig;
  /** Leading header chrome on surfaces with an inline page header. */
  headerLeading?: ReactNode;
  /** Surface chrome between the header and the workspace (revisions, link gate). */
  beforeWorkspace?: ReactNode;
  /** Surface chrome between the workspace and a footer action bar (link gate). */
  afterWorkspace?: ReactNode;
  /** Two-column grid classes for the workspace shell. */
  workspaceClassName?: string;
  /** Classes for the document main column. */
  mainClassName?: string;
  /** The live block-document field config; the composition mounts the field. */
  documentField: EditorDocumentFieldProps;
  /**
   * Main-column fields. Receives the mounted shared document field so each
   * surface can place it in its own layout without mounting it locally.
   */
  children: (documentField: ReactNode) => ReactNode;
}

type EditorCompositionProps = EditorCompositionBaseProps &
  (
    | {
        preview: Extract<EditorPreviewConfig, { mode: 'dialog' }>;
        /** Companion column for a dialog-preview surface (settings). */
        rail: ReactNode;
      }
    | {
        preview: Extract<EditorPreviewConfig, { mode: 'rail' }>;
        rail?: never;
      }
    | {
        /** An unsaved new document has no preview yet. */
        preview: null;
        rail: ReactNode;
      }
  );

/**
 * The one shared editor composition for authored documents.
 *
 * It owns the workspace shell, the alert stack, the action bar, the document
 * field mount, the document history scope and the preview controller. A surface
 * supplies its fields, companion rail (when the preview is modal) and one
 * preview config: the composition owns the open/close state, trigger placement
 * and the choice between a dialog preview and an always-visible rail preview.
 */
export function EditorComposition({
  placement,
  history,
  alerts,
  actionBar,
  preview,
  headerLeading,
  beforeWorkspace,
  afterWorkspace,
  rail,
  workspaceClassName,
  mainClassName,
  documentField,
  children,
}: EditorCompositionProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewMode = preview?.mode ?? 'none';
  const documentFieldNode = <EditorDocumentField {...documentField} />;

  const previewTrigger =
    preview?.mode === 'dialog' ? (
      <button
        type="button"
        data-editor-preview-trigger="dialog"
        onClick={() => setPreviewOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Eye size={15} aria-hidden="true" />
        Preview
      </button>
    ) : null;

  const actionBarNode = (
    <EditorActionBar
      placement={placement}
      history={history}
      {...actionBar}
      actions={
        previewTrigger ? (
          <>
            {actionBar.actions}
            {previewTrigger}
          </>
        ) : (
          actionBar.actions
        )
      }
    />
  );

  return (
    <div
      data-editor-composition={placement}
      data-editor-preview-mode={previewMode}
      className={cn(placement === 'header' ? 'space-y-6' : 'flex min-h-0 flex-1 flex-col')}
    >
      {placement === 'header' ? (
        <div
          data-editor-composition-header=""
          className="flex flex-wrap items-center justify-between gap-3"
        >
          {headerLeading}
          {actionBarNode}
        </div>
      ) : null}

      {beforeWorkspace}

      <EditorWorkspace
        history={history}
        className={workspaceClassName}
        mainClassName={mainClassName}
        rail={preview?.mode === 'rail' ? <EditorPreview input={preview.input} /> : rail}
      >
        <DocumentEditorAlerts {...alerts} />
        {children(documentFieldNode)}
      </EditorWorkspace>

      {afterWorkspace}

      {placement === 'footer' ? actionBarNode : null}

      {preview?.mode === 'dialog' && previewOpen ? (
        <EditorPreview input={preview.input} onClose={() => setPreviewOpen(false)} />
      ) : null}
    </div>
  );
}
