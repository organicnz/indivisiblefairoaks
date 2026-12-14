'use client';

import { EditorialPanel } from '@/components/admin/editorial/EditorialPanel';
import { Editor } from '@/components/editor';
import { countPersistedGraphemes } from '@/lib/editor/graphemes';
import { SerpCharacterCount } from './SerpCharacterCount';

type ContentSeoFieldsProps = {
  title: string;
  metaTitle: string;
  metaDescription: string;
  derivedExcerpt: string;
  onMetaTitleChange: (value: string) => void;
  onMetaDescriptionChange: (value: string) => void;
  untitledLabel: string;
};

/**
 * The SEO title and description, with their result-list budgets.
 *
 * These are stored in `content.metadata`, not in the card summary. The panel
 * owns both fields so a call site cannot pair a field with the other one's
 * budget or fallback.
 */
export function ContentSeoFields({
  title,
  metaTitle,
  metaDescription,
  derivedExcerpt,
  onMetaTitleChange,
  onMetaDescriptionChange,
  untitledLabel,
}: ContentSeoFieldsProps) {
  const metaDescriptionCount = countPersistedGraphemes(metaDescription);

  return (
    <EditorialPanel className="space-y-3">
      <h2 className="font-display text-xs font-semibold tracking-[-0.01em] text-muted-foreground">
        SEO
      </h2>
      <label className="block text-xs font-medium text-muted-foreground">
        Meta title
        <input
          id="content-meta-title"
          type="text"
          value={metaTitle}
          onChange={(event) => onMetaTitleChange(event.target.value)}
          placeholder={title || untitledLabel}
          maxLength={80}
          className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
        />
        <SerpCharacterCount field="meta-title" count={metaTitle.length} />
      </label>
      <div>
        <label
          htmlFor="content-meta-description"
          className="block text-xs font-medium text-muted-foreground"
        >
          Meta description
        </label>
        <Editor.Root
          id="content-meta-description"
          value={metaDescription}
          onChange={onMetaDescriptionChange}
          maxGraphemes={200}
        >
          <Editor.Toolbar features={['emoji']} className="mb-1" />
          <Editor.Content
            rows={3}
            placeholder={derivedExcerpt || 'No summary yet.'}
            className="w-full resize-none rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
          />
        </Editor.Root>
        <SerpCharacterCount field="meta-description" count={metaDescriptionCount} />
      </div>
    </EditorialPanel>
  );
}
