'use client';

import Link from 'next/link';

export interface ContentListPaginationProps {
  pageOutOfRange: boolean;
  initialPage: number;
  pageSize: number;
  initialTotal: number;
  totalPages: number;
  isPending: boolean;
  hrefForPage: (page: number) => string;
}

/** The list summary and Previous/Next controls, driven by the URL contract. */
export function ContentListPagination({
  pageOutOfRange,
  initialPage,
  pageSize,
  initialTotal,
  totalPages,
  isPending,
  hrefForPage,
}: ContentListPaginationProps) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
      <p className={isPending ? 'opacity-60' : undefined}>
        {pageOutOfRange
          ? 'No rows on this page'
          : initialTotal === 0
            ? 'No results'
            : `${(initialPage - 1) * pageSize + 1}–${Math.min(
                initialPage * pageSize,
                initialTotal
              )} of ${initialTotal}`}
      </p>
      {totalPages > 1 && (
        <div className="flex gap-2">
          <ContentListPageLink
            disabled={initialPage <= 1}
            label="Previous"
            href={hrefForPage(initialPage - 1)}
          />
          <ContentListPageLink
            disabled={initialPage >= totalPages}
            label="Next"
            href={hrefForPage(initialPage + 1)}
          />
        </div>
      )}
    </nav>
  );
}

export function ContentListPageLink({
  label,
  disabled,
  href,
}: {
  label: string;
  disabled: boolean;
  href: string;
}) {
  if (disabled) {
    return (
      <span className="cursor-not-allowed rounded-lg border border-border px-3 py-1.5 text-muted-foreground">
        {label}
      </span>
    );
  }
  return (
    <Link
      href={href}
      className="rounded-lg border border-border px-3 py-1.5 font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
    >
      {label}
    </Link>
  );
}
