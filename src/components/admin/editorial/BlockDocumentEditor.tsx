'use client';

import type { Ref } from 'react';
import { BlockEditor } from '@/components/admin/content/BlockEditor';
import { Editor, type EditorDocumentChange, type EditorDocumentHandle } from '@/components/editor';
import { BlockSurfaceProvider } from '@/components/editor/blocks/block-surface-context';
import { type BlockSurfaceId, surfaceById } from '@/lib/blocks/surfaces';

/**
 * The marker every shared-editor document carries and the deploy check scans
 * for in the served client bundle. Keep this value in sync with
 * `scripts/check-editor-bundle.sh`; a source-level test fails if they drift.
 */
export const SHARED_BLOCK_EDITOR_MARKER = 'shared-block-document-editor';

/**
 * The block document surface, independent of a content type.
 *
 * The content editor needs undo intent, autosave and a ref; a newsletter needs
 * only the serialized HTML. Both get the same `Editor.Document` + `BlockEditor`
 * pair here, so a block added to the library appears in every authoring surface
 * without a second implementation.
 *
 * `surface` states which block types this document offers and which chrome it
 * gets. The insert menu and slash menu read it from the provider, so the
 * composition is one entry in `src/lib/blocks/surfaces.ts` rather than a list
 * repeated in each menu.
 *
 * Rows are edited in the shared row studio inside `BlockEditor`; the composer
 * link is an optional secondary route on a surface that has one.
 */
export function BlockDocumentEditor({
  initialHtml,
  onChange,
  composeHref = null,
  documentRef,
  ariaLabel,
  ariaDescribedBy,
  surface: surfaceId,
}: {
  initialHtml: string;
  onChange: (change: EditorDocumentChange) => void;
  /** Optional secondary route to the visual composer for a saved row. */
  composeHref?: string | null;
  documentRef?: Ref<EditorDocumentHandle>;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  /**
   * Required on purpose. A default would give a new surface the page menu and
   * the composer while looking correct, because every surface enables the same
   * blocks today. The document boundary is where a missing surface must fail.
   */
  surface: BlockSurfaceId;
}) {
  const surface = surfaceById(surfaceId);
  return (
    <BlockSurfaceProvider surface={surface}>
      <div className="contents" data-shared-block-editor={SHARED_BLOCK_EDITOR_MARKER}>
        <Editor.Document ref={documentRef} initialHtml={initialHtml} onChange={onChange}>
          {({ blocks, update }) => (
            <BlockEditor
              blocks={blocks}
              onChange={update}
              // A surface that cannot compose never gets the link, even if a
              // caller has a stale one for the row.
              composeHref={surface.compose ? composeHref : null}
              ariaLabel={ariaLabel ?? `${surface.label} content blocks`}
              ariaDescribedBy={ariaDescribedBy}
            />
          )}
        </Editor.Document>
      </div>
    </BlockSurfaceProvider>
  );
}
