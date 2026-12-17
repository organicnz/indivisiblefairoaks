'use client';

import { FilePlus2, FileText } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { useDataPoints } from '@/hooks/useDataPoints';
import type { ContentListRow } from '@/lib/actions/content';
import { ContentListFilters } from './ContentListFilters';
import { ContentListPageLink, ContentListPagination } from './ContentListPagination';
import { ContentListTable } from './ContentListTable';
import {
  type ContentListStatus,
  type ContentListType,
  contentListHref,
  normalizeContentListStatus,
  normalizeContentListType,
  parseContentListSearchParams,
} from './content-list-params';
import { useContentListActions } from './useContentListActions';

interface Props {
  initialRows: ContentListRow[];
  initialTotal: number;
  initialPage: number;
  pageSize: number;
  hideUnreachable?: boolean;
  hiddenCount?: number;
}

export function ContentList({
  initialRows,
  initialTotal,
  initialPage,
  pageSize,
  hideUnreachable = false,
  hiddenCount = 0,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dataPoints } = useDataPoints('admin');
  const [isPending, startTransition] = useTransition();
  const { busyId, handleToggle, handleDelete } = useContentListActions(router);
  const routeQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(routeQuery);

  // The list is driven entirely by the URL so a filtered view is shareable and
  // survives a refresh. Local input only seeds the search box.
  const parsed = parseContentListSearchParams(searchParams, { hideUnreachable });
  const { status, type, hideUnreachable: hide } = parsed;
  const q = parsed.query;
  const hasAppliedFilters = Boolean(q || status !== 'all' || type !== 'all' || hide);
  const hasFilters = Boolean(query.trim() || hasAppliedFilters);

  const push = useCallback(
    (
      next: {
        status?: ContentListStatus;
        type?: ContentListType;
        query?: string;
        hideUnreachable?: boolean;
      } = {}
    ) => {
      startTransition(() => {
        router.push(
          contentListHref({
            status,
            type,
            query: q,
            hideUnreachable: hide,
            ...next,
          })
        );
      });
    },
    [hide, q, router, status, type]
  );

  const pageHref = (page: number) =>
    contentListHref({ status, type, query: query.trim(), hideUnreachable: hide }, { page });

  const clearFilters = () => {
    setQuery('');
    push({ status: 'all', type: 'all', query: '', hideUnreachable: false });
  };

  useEffect(() => {
    setQuery(routeQuery);
  }, [routeQuery]);

  const totalPages = Math.max(1, Math.ceil(initialTotal / pageSize));
  const pageOutOfRange = initialRows.length === 0 && initialTotal > 0 && initialPage > totalPages;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.03em] text-foreground">
          {dataPoints['admin.content.title'] || 'Pages & posts'}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/content/new?type=post"
            className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-4 py-2.5 text-sm font-bold text-primary transition-colors hover:bg-primary hover:text-white focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <FilePlus2 size={16} aria-hidden="true" />
            New post
          </Link>
          <Link
            href="/admin/content/new"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-primary-dark focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <FilePlus2 size={16} aria-hidden="true" />
            New page
          </Link>
        </div>
      </div>

      <ContentListFilters
        query={query}
        status={status}
        type={type}
        hideUnreachable={hide}
        hiddenCount={hiddenCount}
        hasFilters={hasFilters}
        onQueryChange={setQuery}
        onStatusChange={(value) =>
          push({ status: normalizeContentListStatus(value), query: query.trim() })
        }
        onTypeChange={(value) =>
          push({ type: normalizeContentListType(value), query: query.trim() })
        }
        onHideChange={(value) => push({ hideUnreachable: value, query: query.trim() })}
        onApply={() => push({ query: query.trim() })}
        onClear={clearFilters}
      />

      <div className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
        {initialRows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <FileText size={32} className="mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-muted-foreground">
              {pageOutOfRange
                ? 'That page is out of range.'
                : hasAppliedFilters
                  ? hide
                    ? 'No reachable pages match these filters.'
                    : 'No pages match these filters.'
                  : 'No pages yet.'}
            </p>
            {pageOutOfRange ? (
              <div className="mt-3">
                <ContentListPageLink label="Go to first page" disabled={false} href={pageHref(1)} />
              </div>
            ) : (
              <Link
                href="/admin/content/new"
                className="mt-3 inline-block text-sm font-semibold text-primary dark:text-primary-on-dark underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-primary"
              >
                {hasAppliedFilters ? 'Create a new page' : 'Create the first page'}
              </Link>
            )}
          </div>
        ) : (
          <ContentListTable
            rows={initialRows}
            busyId={busyId}
            onToggle={(row) => void handleToggle(row)}
            onDelete={(row) => void handleDelete(row)}
          />
        )}
      </div>

      <ContentListPagination
        pageOutOfRange={pageOutOfRange}
        initialPage={initialPage}
        pageSize={pageSize}
        initialTotal={initialTotal}
        totalPages={totalPages}
        isPending={isPending}
        hrefForPage={pageHref}
      />
    </div>
  );
}
