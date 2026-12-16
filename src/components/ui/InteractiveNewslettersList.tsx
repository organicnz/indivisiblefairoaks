'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { useEditContext } from '@/components/layout/useEditContext';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import { NewsletterEmptyState } from '@/components/newsletters/NewsletterEmptyState';
import { NewsletterFilterBar } from '@/components/newsletters/NewsletterFilterBar';
import { NewsletterResultsSummary } from '@/components/newsletters/NewsletterResultsSummary';
import {
  newsletterRecordFromRow,
  newsletterRowFromRecord,
} from '@/components/newsletters/newsletter-records';
import {
  type NewsletterCollectionOptions,
  useNewsletterCollection,
} from '@/components/newsletters/useNewsletterCollection';
import { useNewsletterEditorDialog } from '@/components/newsletters/useNewsletterEditorDialog';
import { useDataPoints } from '@/hooks/useDataPoints';
import { useNewsletterArchive } from '@/hooks/useNewsletterArchive';
import { ALL_NEWSLETTER_TOPICS } from '@/lib/news-text';
import type { NewsletterRow } from '@/lib/queries/civic';

const CivicNewsletterEditorModal = dynamic(
  () =>
    import('@/components/admin/civic/CivicNewsletterEditorModal').then(
      (module) => module.CivicNewsletterEditorModal
    ),
  { ssr: false }
);

const PUBLIC_COLLECTION_COPY: Pick<
  NewsletterCollectionOptions<NewsletterRow>,
  'savedMessage' | 'deletedMessage' | 'deleteFailedMessage' | 'deleteRejectedMessage'
> = {
  savedMessage: (record) => `Bulletin "${record.title}" saved successfully`,
  deletedMessage: (title) => `Bulletin "${title}" deleted`,
  deleteFailedMessage: 'Failed to delete bulletin',
  deleteRejectedMessage: () => 'Failed to delete bulletin',
};

export function InteractiveNewslettersList({
  initialNewsletters,
  initialData,
}: {
  initialNewsletters?: NewsletterRow[];
  initialData?: Record<string, string>;
} = {}) {
  const { dataPoints } = useDataPoints('news', initialData);
  const { isAdmin } = useEditContext('/news');

  const {
    newsletters: newslettersList,
    replaceNewsletters,
    applySavedNewsletter,
    deleteNewsletter,
  } = useNewsletterCollection({
    initialRows: initialNewsletters,
    rowFromRecord: newsletterRowFromRecord,
    ...PUBLIC_COLLECTION_COPY,
  });
  const editorDialog = useNewsletterEditorDialog();
  const allTopicsLabel = dataPoints['news.topic.all'] || ALL_NEWSLETTER_TOPICS;
  const {
    searchQuery,
    setSearchQuery,
    effectiveQuery,
    activeTopic,
    setActiveTopic,
    allTopics,
    topicCounts,
    results: filteredNewsletters,
    clearFilters,
  } = useNewsletterArchive(newslettersList, { allTopicsLabel, syncUrl: true });

  useEffect(() => {
    // The page already renders the cached server list. Re-fetching it on every
    // mount added a second request and could replace fresh server data with a
    // minutes-old cached API response. Only the caller without server data
    // needs the fallback.
    if (initialNewsletters !== undefined) return;
    let cancelled = false;
    async function loadNewslettersFromApi() {
      try {
        const res = await fetch('/api/civic/newsletters');
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && Array.isArray(data.newsletters)) {
            replaceNewsletters(data.newsletters as NewsletterRow[]);
          }
        }
      } catch {
        // Keep the honest empty state rather than inventing rows.
      }
    }
    void loadNewslettersFromApi();
    return () => {
      cancelled = true;
    };
  }, [initialNewsletters, replaceNewsletters]);

  const handleOpenEditModal = (item: NewsletterRow) => {
    // Preserve the real timestamp: this record feeds the edit form, and a
    // missing value used to reset the bulletin to "now" whenever it was edited.
    editorDialog.openEdit(newsletterRecordFromRow(item));
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <NewsletterFilterBar
          dataPoints={dataPoints}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          topics={allTopics}
          topicCounts={topicCounts}
          activeTopic={activeTopic}
          onTopicChange={setActiveTopic}
          onAdd={isAdmin ? editorDialog.openCreate : undefined}
          resultsId="newsletter-results"
        />
        <NewsletterResultsSummary
          shown={filteredNewsletters.length}
          total={newslettersList.length}
          query={effectiveQuery}
          activeTopic={activeTopic}
          allTopicsLabel={allTopicsLabel}
          onClearFilters={clearFilters}
        />
      </div>

      <div id="newsletter-results" className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {newslettersList.length === 0 ? (
          <NewsletterEmptyState variant="archive" dataPoints={dataPoints} />
        ) : filteredNewsletters.length === 0 ? (
          <NewsletterEmptyState
            variant="filtered"
            dataPoints={dataPoints}
            onClearFilters={clearFilters}
          />
        ) : (
          filteredNewsletters.map((newsletter) => (
            <NewsletterCard
              key={newsletter.slug || newsletter.title}
              newsletter={newsletter}
              dataPoints={dataPoints}
              isAdmin={isAdmin}
              onEdit={handleOpenEditModal}
              onDelete={(slug, title) => void deleteNewsletter(slug, title)}
              searchQuery={effectiveQuery || undefined}
            />
          ))
        )}
      </div>

      {editorDialog.isOpen ? (
        <CivicNewsletterEditorModal
          isOpen={editorDialog.isOpen}
          onClose={editorDialog.close}
          newsletter={editorDialog.editingNewsletter}
          previewQuery={effectiveQuery || undefined}
          onSaved={applySavedNewsletter}
        />
      ) : null}
    </div>
  );
}
