'use client';

import { Eye } from 'lucide-react';
import { EditorialPanel } from '@/components/admin/editorial/EditorialPanel';

type ContentSearchPreviewProps = {
  title: string;
  slug: string;
  siteHost: string;
  metaTitle: string;
  metaDescription: string;
  derivedExcerpt: string;
  untitledLabel: string;
};

/**
 * The search-result preview for the meta title and description.
 *
 * It is a preview, not a claim about Google's output. The browser URL and
 * snippet fall back to the same values `generateMetadata` uses when the meta
 * fields are empty.
 */
export function ContentSearchPreview({
  title,
  slug,
  siteHost,
  metaTitle,
  metaDescription,
  derivedExcerpt,
  untitledLabel,
}: ContentSearchPreviewProps) {
  return (
    <EditorialPanel className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xs font-semibold tracking-[-0.01em] text-muted-foreground">
          Search preview
        </h2>
        <Eye size={14} className="text-muted-foreground" aria-hidden="true" />
      </div>
      <p className="truncate text-sm font-medium text-[#1a0dab]">
        {metaTitle.trim() || title || untitledLabel}
      </p>
      <p className="truncate text-xs text-[#0d6528]">
        {siteHost}/{slug || '…'}
      </p>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {metaDescription.trim() || derivedExcerpt || 'No summary yet.'}
      </p>
    </EditorialPanel>
  );
}
