'use client';

import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor';
import { EditorialPanel, EditorialPanelHeading } from '@/components/admin/editorial/EditorialPanel';
import type { EditorDocumentChange, EditorDocumentHandle } from '@/components/editor';
import { surfaceForContentType } from '@/lib/blocks';
import { type ContentType, contentTypeModule } from '@/lib/content-types';

interface ContentEditorDocumentPanelProps {
  title: string;
  contentType: ContentType;
  /** The parent's persisted body, parsed once and never round-tripped on mount. */
  initialHtml: string;
  stats: { words: number; minutes: number };
  composeHref: string | null;
  documentRef: { current: EditorDocumentHandle | null };
  onTitleChange: (value: string) => void;
  onDocumentChange: (change: EditorDocumentChange) => void;
}

/**
 * The title and the block document, and the keyboard hints that make the block
 * editor discoverable. The document owns the blocks; the parent only sees the
 * serialized HTML and the commit callback.
 */
export function ContentEditorDocumentPanel({
  title,
  contentType,
  initialHtml,
  stats,
  composeHref,
  documentRef,
  onTitleChange,
  onDocumentChange,
}: ContentEditorDocumentPanelProps) {
  const typeModule = contentTypeModule(contentType);
  const titlePlaceholder = `${typeModule.singular.charAt(0).toUpperCase()}${typeModule.singular.slice(1)} title`;
  return (
    <div className="space-y-4">
      <EditorialPanel>
        <label
          htmlFor="content-title"
          className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
        >
          Title
        </label>
        <input
          id="content-title"
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder={titlePlaceholder}
          className="mt-1.5 w-full border-0 p-0 font-display text-2xl font-semibold tracking-[-0.03em] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-0"
        />
      </EditorialPanel>

      <EditorialPanel>
        <EditorialPanelHeading
          aside={
            <>
              {stats.words} {stats.words === 1 ? 'word' : 'words'}
              {stats.minutes > 0 && ` · ${stats.minutes} min read`}
            </>
          }
        >
          Content
        </EditorialPanelHeading>
        <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.7rem]">
              /
            </kbd>
            to insert a block
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.7rem]">
              {'Ctrl/⌘'} K
            </kbd>
            to add a link
          </span>
          <span className="inline-flex items-center gap-1.5">
            <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.7rem]">
              {'Ctrl/⌘'} S
            </kbd>
            to save now
          </span>
        </p>
        <BlockDocumentEditor
          documentRef={documentRef}
          initialHtml={initialHtml}
          onChange={onDocumentChange}
          composeHref={composeHref}
          surface={surfaceForContentType(contentType).id}
        />
      </EditorialPanel>
    </div>
  );
}
