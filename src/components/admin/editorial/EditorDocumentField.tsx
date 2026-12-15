'use client';

import type { ReactNode, Ref } from 'react';
import type { EditorDocumentChange, EditorDocumentHandle } from '@/components/editor';
import type { BlockSurfaceId } from '@/lib/blocks/surfaces';
import { BlockDocumentEditor } from './BlockDocumentEditor';
import { EditorialPanelHeading } from './EditorialPanel';

export interface EditorDocumentFieldProps {
  label: ReactNode;
  /** Reading stats or character count, aligned opposite the label. */
  aside?: ReactNode;
  /** Keyboard or authoring guidance above the block document. */
  hints?: ReactNode;
  /** Guidance under the block document, referenced by `ariaDescribedBy`. */
  help?: ReactNode;
  helpId?: string;
  /** A field-level validation warning, such as the bulletin length limit. */
  warning?: ReactNode;
  /** Optional wrapper id, used by callers that link the field to a label. */
  editorId?: string;
  documentRef?: Ref<EditorDocumentHandle>;
  initialHtml: string;
  onChange: (change: EditorDocumentChange) => void;
  composeHref?: string | null;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  surface: BlockSurfaceId;
}

/**
 * The shared block-document field composite.
 *
 * The content editor and the bulletin editor both show a labelled block
 * document with a stats line, helper copy, a shared `BlockDocumentEditor` and
 * an optional limit warning. This component owns that composition so the
 * surfaces only supply their copy, limits and surface id.
 */
export function EditorDocumentField({
  label,
  aside,
  hints,
  help,
  helpId,
  warning,
  editorId,
  documentRef,
  initialHtml,
  onChange,
  composeHref,
  ariaLabel,
  ariaDescribedBy,
  surface,
}: EditorDocumentFieldProps) {
  return (
    <div data-editor-document-field={surface}>
      <EditorialPanelHeading aside={aside}>{label}</EditorialPanelHeading>
      {hints ? (
        <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {hints}
        </p>
      ) : null}
      <div id={editorId}>
        <BlockDocumentEditor
          documentRef={documentRef}
          ariaLabel={ariaLabel}
          ariaDescribedBy={ariaDescribedBy}
          initialHtml={initialHtml}
          onChange={onChange}
          composeHref={composeHref}
          surface={surface}
        />
      </div>
      {help ? (
        <p id={helpId} className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
          {help}
        </p>
      ) : null}
      {warning}
    </div>
  );
}
