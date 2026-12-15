'use client';

import type { ReactNode } from 'react';
import { EditorialPanel } from '@/components/admin/editorial/EditorialPanel';
import { type ContentType, contentTypeModule } from '@/lib/content-types';

interface ContentEditorDocumentPanelProps {
  title: string;
  contentType: ContentType;
  /** The shared document field, mounted by `EditorComposition`. */
  documentField: ReactNode;
  onTitleChange: (value: string) => void;
}

/**
 * The title panel and the panel frame around the composition-mounted document
 * field. The shared composition owns the field and its block editor; this
 * panel only places them in the content editor's main column.
 */
export function ContentEditorDocumentPanel({
  title,
  contentType,
  documentField,
  onTitleChange,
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

      <EditorialPanel>{documentField}</EditorialPanel>
    </div>
  );
}
