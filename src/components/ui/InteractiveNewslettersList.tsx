'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useEditContext } from '@/components/layout/useEditContext';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import { NewsletterEmptyState } from '@/components/newsletters/NewsletterEmptyState';
import { NewsletterFilterBar } from '@/components/newsletters/NewsletterFilterBar';
import { NewsletterResultsSummary } from '@/components/newsletters/NewsletterResultsSummary';
import {
  newsletterRecordFromRow,
  newsletterRowFromRecord,
} from '@/components/newsletters/newsletter-records';
import { useNewsletterEditorDialog } from '@/components/newsletters/useNewsletterEditorDialog';
import { useDataPoints } from '@/hooks/useDataPoints';
import { useNewsletterArchive } from '@/hooks/useNewsletterArchive';
import { type CivicNewsletterRecord, deleteCivicNewsletter } from '@/lib/actions/civic';
import { ALL_NEWSLETTER_TOPICS, mergeNewsletterRows, sortNewsletters } from '@/lib/news-text';
import type { NewsletterRow } from '@/lib/queries/civic';

const CivicNewsletterEditorModal = dynamic(
  () =>
    import('@/components/admin/civic/CivicNewsletterEditorModal').then(
      (module) => module.CivicNewsletterEditorModal
    ),
  { ssr: false }
);

export function InteractiveNewslettersList({
  initialNewsletters,
  initialData,
}: {
  initialNewsletters?: NewsletterRow[];
  initialData?: Record<string, string>;
} = {}) {
  const { dataPoints } = useDataPoints('news', initialData);
  const { isAdmin } = useEditContext('/news');

  const [newslettersList, setNewslettersList] = useState<NewsletterRow[]>(() =>
    sortNewsletters(initialNewsletters ?? [])
  );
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
            setNewslettersList(sortNewsletters(data.newsletters));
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
  }, [initialNewsletters]);

  const handleOpenEditModal = (item: NewsletterRow) => {
    // Preserve the real timestamp: this record feeds the edit form, and a
    // missing value used to reset the bulletin to "now" whenever it was edited.
    editorDialog.openEdit(newsletterRecordFromRow(item));
  };

  const handleDeleteNewsletter = async (slug: string, title: string) => {
    try {
      // One authenticated path for both admin surfaces. The old API-first flow
      // could report a 200 from a delete that matched no row, and its fallback
      // made the same click write through two different clients.
      const result = await deleteCivicNewsletter(slug);
      if (result.success) {
        setNewslettersList((prev) => prev.filter((item) => item.slug !== slug));
        toast.success(`Bulletin "${title}" deleted`);
        return;
      }
      toast.error(result.error || 'Failed to delete bulletin');
    } catch {
      toast.error('Failed to delete bulletin');
    }
  };

  const handleNewsletterSaved = (
    savedRecord: CivicNewsletterRecord,
    previousSlug: string | null
  ) => {
    // `useNewsletterSave` calls `onClose` immediately after this callback, so
    // the shared dialog closes and restores focus once.
    const updated = newsletterRowFromRecord(savedRecord);
    setNewslettersList((prev) => mergeNewsletterRows(prev, updated, previousSlug));
    toast.success(`Bulletin "${savedRecord.title}" saved successfully`);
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
              onDelete={(slug, title) => void handleDeleteNewsletter(slug, title)}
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
          onSaved={handleNewsletterSaved}
        />
      ) : null}
    </div>
  );
}
