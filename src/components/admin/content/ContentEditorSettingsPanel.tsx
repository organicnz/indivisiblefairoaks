'use client';

import { EditorialPanel } from '@/components/admin/editorial/EditorialPanel';
import type { ContentType } from '@/lib/content';
import { contentTypeModule } from '@/lib/content-types';
import { ContentExcerptField } from './ContentExcerptField';
import { ContentImageInput } from './ContentImageInput';
import { ContentSearchPreview } from './ContentSearchPreview';
import { ContentSeoFields } from './ContentSeoFields';
import { ContentSlugField } from './ContentSlugField';
import { ContentStatusField } from './ContentStatusField';
import { ContentTypeField } from './ContentTypeField';

interface ContentEditorSettingsPanelProps {
  title: string;
  status: 'publish' | 'draft';
  onStatusChange: (status: 'publish' | 'draft') => void;
  type: ContentType;
  onTypeChange: (type: ContentType) => void;
  slug: string;
  onSlugChange: (slug: string) => void;
  featuredImage: string;
  onFeaturedImageChange: (url: string) => void;
  metaTitle: string;
  onMetaTitleChange: (value: string) => void;
  metaDescription: string;
  onMetaDescriptionChange: (value: string) => void;
  siteHost: string;
  derivedExcerpt: string;
  excerpt: string;
  onExcerptChange: (value: string) => void;
  generatedSummaryText?: string;
  onGeneratedSummaryUse?: () => void;
}

/**
 * The settings rail as a composition of named field components.
 *
 * Each control owns its own markup, ids and limits: status, type, slug, hero
 * media, card summary, SEO meta fields and the search preview. This panel only
 * groups them, so a field can be rendered and tested alone and the two content
 * surfaces cannot grow a second copy of it.
 */
export function ContentEditorSettingsPanel({
  title,
  status,
  onStatusChange,
  type,
  onTypeChange,
  slug,
  onSlugChange,
  featuredImage,
  onFeaturedImageChange,
  metaTitle,
  onMetaTitleChange,
  metaDescription,
  onMetaDescriptionChange,
  siteHost,
  derivedExcerpt,
  excerpt,
  onExcerptChange,
  generatedSummaryText,
  onGeneratedSummaryUse,
}: ContentEditorSettingsPanelProps) {
  const untitledLabel = `Untitled ${contentTypeModule(type).singular}`;

  return (
    <aside className="space-y-4">
      <EditorialPanel className="space-y-3">
        <h2 className="font-display text-xs font-semibold tracking-[-0.01em] text-muted-foreground">
          Content settings
        </h2>

        {/* Both this field and the header's Publish command route through the
            parent's guarded status handler, so neither can write status alone. */}
        <ContentStatusField status={status} onChange={onStatusChange} />
        <ContentTypeField type={type} onChange={onTypeChange} />
        <ContentSlugField slug={slug} onChange={onSlugChange} />

        {/* The hero uses the same uploader as an image block, not a bare URL
            field. The CMS uploader produces the only URLs `saveContent` accepts
            in production, so the control and the rule have to agree. */}
        <ContentImageInput
          value={featuredImage}
          onChange={onFeaturedImageChange}
          label="Featured image"
          hint="The hero at the top of the page, and the share card on social media."
          aspect="wide"
        />
      </EditorialPanel>

      <EditorialPanel className="space-y-3">
        <h2 className="font-display text-xs font-semibold tracking-[-0.01em] text-muted-foreground">
          Card summary
        </h2>
        <ContentExcerptField
          excerpt={excerpt}
          derivedExcerpt={derivedExcerpt}
          onChange={onExcerptChange}
          generatedSummaryText={generatedSummaryText}
          onGeneratedSummaryUse={onGeneratedSummaryUse}
        />
      </EditorialPanel>

      <ContentSeoFields
        title={title}
        metaTitle={metaTitle}
        metaDescription={metaDescription}
        derivedExcerpt={derivedExcerpt}
        onMetaTitleChange={onMetaTitleChange}
        onMetaDescriptionChange={onMetaDescriptionChange}
        untitledLabel={untitledLabel}
      />

      <ContentSearchPreview
        title={title}
        slug={slug}
        siteHost={siteHost}
        metaTitle={metaTitle}
        metaDescription={metaDescription}
        derivedExcerpt={derivedExcerpt}
        untitledLabel={untitledLabel}
      />
    </aside>
  );
}
