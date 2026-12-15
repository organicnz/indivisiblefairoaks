'use client';

import { useCallback, useRef, useState } from 'react';
import { useAutoSlug } from '@/components/admin/editorial/useAutoSlug';
import {
  canonicalDocumentHtml,
  type EditorDocumentChange,
  type EditorDocumentHandle,
} from '@/components/editor';
import { type ContentType, slugifyTitle } from '@/lib/content';
import { type ContentEditorInitial, fieldsFromInitial } from './content-editor-model';
import type { EditorFields } from './editor-fields';

/**
 * The document state a page, post or news editor owns.
 *
 * It holds one `EditorFields` object rather than nine independent pieces of
 * state, so every edit produces exactly one snapshot for dirty tracking, undo
 * and save. The block document remains the writer of `body`; external
 * replacements (undo, draft recovery, revision restore) go through the document
 * handle and adopt the canonical HTML it returns.
 */
export function useContentEditorFields(initial: ContentEditorInitial) {
  const [fields, setFields] = useState<EditorFields>(() => {
    // Keep the stored HTML as the document's initial and persisted value. A
    // canonicalization here re-parsed and re-serialized it before the block
    // document saw it, which dropped an empty heading and duplicated nested
    // table rows even when the author only edited the title.
    return fieldsFromInitial(initial);
  });
  // A slug is only auto-derived while the author has not taken it over. An
  // existing page starts "touched" so saving never renames a live URL by
  // accident, however the title is edited afterwards. The bulletin modal runs
  // the same rule through the same hook.
  const { markTouched, deriveSlug } = useAutoSlug({
    initialTouched: Boolean(initial.id),
    slugify: slugifyTitle,
  });
  const documentRef = useRef<EditorDocumentHandle>(null);
  /**
   * A block-model change counter, separate from `body`.
   *
   * The autosave effect must restart when the author reorders or converts a
   * block even in the rare case where the serialized HTML is byte-identical;
   * the old `blocks` dependency did that implicitly. `body` alone cannot, so the
   * document increments this on every committed change.
   */
  const [documentRevision, setDocumentRevision] = useState(0);

  /**
   * External replacement of the whole document: undo, redo, draft recovery or a
   * revision restore. The document owns the blocks; `body` is the canonical
   * string the rest of the editor snapshots and saves.
   */
  const applyFields = useCallback((next: EditorFields): EditorFields => {
    const canonical =
      documentRef.current?.replaceHtml(next.body) ?? canonicalDocumentHtml(next.body);
    const applied = { ...next, body: canonical };
    setFields(applied);
    setDocumentRevision((revision) => revision + 1);
    // Return the canonical document so a restore can mark the exact document
    // the editor now shows as saved. Marking the raw row would leave a legacy
    // plain-text revision dirty after the body was converted to blocks.
    return applied;
  }, []);

  const applySnapshot = useCallback(
    (value: string) => {
      try {
        const parsed = JSON.parse(value) as Partial<EditorFields>;
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          typeof parsed.title !== 'string' ||
          typeof parsed.body !== 'string'
        ) {
          return false;
        }
        applyFields(parsed as EditorFields);
        return true;
      } catch {
        // A malformed snapshot leaves the document on screen intact.
        return false;
      }
    },
    [applyFields]
  );

  /**
   * The one path a block edit takes into the document. The document serializes
   * the next block list; this hook only keeps the persisted string. Intent is
   * captured by the caller at the same moment the model changes.
   */
  const handleDocumentChange = useCallback(({ html }: EditorDocumentChange) => {
    setFields((previous) => ({ ...previous, body: html }));
    setDocumentRevision((revision) => revision + 1);
  }, []);

  const handleTitleChange = useCallback(
    (value: string) => {
      setFields((previous) => ({
        ...previous,
        title: value,
        slug: deriveSlug(value, previous.slug),
      }));
    },
    [deriveSlug]
  );

  const handleSlugChange = useCallback(
    (value: string) => {
      markTouched();
      setFields((previous) => ({ ...previous, slug: value }));
    },
    [markTouched]
  );

  const handleTypeChange = useCallback((type: ContentType) => {
    setFields((previous) => ({ ...previous, type }));
  }, []);

  const handleFeaturedImageChange = useCallback((featuredImage: string) => {
    setFields((previous) => ({ ...previous, featuredImage }));
  }, []);

  const handleMetaTitleChange = useCallback((metaTitle: string) => {
    setFields((previous) => ({ ...previous, metaTitle }));
  }, []);

  const handleMetaDescriptionChange = useCallback((metaDescription: string) => {
    setFields((previous) => ({ ...previous, metaDescription }));
  }, []);

  const handleExcerptChange = useCallback((excerpt: string) => {
    setFields((previous) => ({ ...previous, excerpt }));
  }, []);

  const setStatus = useCallback((status: 'publish' | 'draft') => {
    setFields((previous) => ({ ...previous, status }));
  }, []);

  return {
    fields,
    documentRef,
    documentRevision,
    applyFields,
    applySnapshot,
    handleDocumentChange,
    handleTitleChange,
    handleSlugChange,
    handleTypeChange,
    handleFeaturedImageChange,
    handleMetaTitleChange,
    handleMetaDescriptionChange,
    handleExcerptChange,
    setStatus,
  };
}
