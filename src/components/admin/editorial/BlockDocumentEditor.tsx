'use client';

import type { Ref } from 'react';
import { BlockEditor } from '@/components/admin/content/BlockEditor';
import { Editor, type EditorDocumentChange, type EditorDocumentHandle } from '@/components/editor';

/**
 * The block document surface, independent of a content type.
 *
 * The content editor needs undo intent, autosave and a ref; a newsletter needs
 * only the serialized HTML. Both get the same `Editor.Document` + `BlockEditor`
 * pair here, so a block added to the library appears in every authoring surface
 * without a second implementation.
 */
export function BlockDocumentEditor({
  initialHtml,
  onChange,
  composeHref = null,
  documentRef,
  ariaLabel = 'Page content blocks',
  ariaDescribedBy,
}: {
  initialHtml: string;
  onChange: (change: EditorDocumentChange) => void;
  /** Where the visual composer opens, when the document has a saved row. */
  composeHref?: string | null;
  documentRef?: Ref<EditorDocumentHandle>;
  ariaLabel?: string;
  ariaDescribedBy?: string;
}) {
  return (
    <Editor.Document ref={documentRef} initialHtml={initialHtml} onChange={onChange}>
      {({ blocks, update }) => (
        <BlockEditor
          blocks={blocks}
          onChange={update}
          composeHref={composeHref}
          ariaLabel={ariaLabel}
          ariaDescribedBy={ariaDescribedBy}
        />
      )}
    </Editor.Document>
  );
}
