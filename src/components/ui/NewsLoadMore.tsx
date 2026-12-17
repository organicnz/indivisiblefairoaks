import { ChevronDown } from 'lucide-react';

type NewsLoadMoreProps = {
  visibleCount: number;
  totalCount: number;
  hasOlderPosts: boolean;
  onLoadMore: () => void;
};

/** The `/news` browse footer: older-story button and announced count. */
export function NewsLoadMore({
  visibleCount,
  totalCount,
  hasOlderPosts,
  onLoadMore,
}: NewsLoadMoreProps) {
  return (
    <div className="mt-6 flex flex-col items-center gap-3 border-t border-border pt-6">
      {hasOlderPosts ? (
        <button
          type="button"
          onClick={onLoadMore}
          aria-controls="news-results"
          className="inline-flex min-h-11 items-center justify-center gap-2 border border-border bg-surface-card px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-foreground transition-colors hover:border-primary hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ChevronDown size={15} aria-hidden="true" />
          Load older stories
        </button>
      ) : null}
      <p aria-live="polite" className="text-[11px] text-muted-foreground">
        Showing {visibleCount} of {totalCount} published stories
      </p>
    </div>
  );
}
