import { NewsletterManagerRow } from '@/components/admin/news/NewsletterManagerRow';
import { NewsletterEmptyState } from '@/components/newsletters/NewsletterEmptyState';
import { newsletterCollectionViewState } from '@/components/newsletters/newsletter-collection';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';

type NewsletterManagerResultsProps = {
  loading: boolean;
  newsletters: CivicNewsletterRecord[];
  query: string;
  filtering: boolean;
  clearLabel: string;
  onEdit: (newsletter: CivicNewsletterRecord) => void;
  onEmail: (newsletter: CivicNewsletterRecord) => void;
  onDelete: (slug: string, title: string) => void;
  onClearFilters: () => void;
};

/** The admin bulletin list's loading, empty and populated states. */
export function NewsletterManagerResults({
  loading,
  newsletters,
  query,
  filtering,
  clearLabel,
  onEdit,
  onEmail,
  onDelete,
  onClearFilters,
}: NewsletterManagerResultsProps) {
  const viewState = newsletterCollectionViewState({
    surface: 'admin',
    loading,
    visibleCount: newsletters.length,
    filtering,
  });
  return (
    <div
      id="admin-newsletter-results"
      className="min-h-[300px] flex-1 space-y-2.5 overflow-y-auto pr-1"
    >
      {viewState === 'loading' ? (
        <NewsletterEmptyState variant="loading" admin />
      ) : viewState === 'archive' || viewState === 'filtered' ? (
        <NewsletterEmptyState
          variant={viewState}
          admin
          clearLabel={clearLabel}
          onClearFilters={onClearFilters}
        />
      ) : (
        newsletters.map((newsletter) => (
          <NewsletterManagerRow
            key={newsletter.slug}
            newsletter={newsletter}
            searchQuery={query || undefined}
            onEdit={onEdit}
            onEmail={onEmail}
            onDelete={onDelete}
          />
        ))
      )}
    </div>
  );
}
