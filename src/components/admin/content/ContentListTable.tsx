'use client';

import { ArrowUpDown, Loader2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { ContentStatusBadge } from '@/components/ui/ContentStatusBadge';
import type { ContentListRow } from '@/lib/actions/content';
import { contentComposeHref, contentPublicHref, describeSlugConflict } from '@/lib/content';
import { contentTypeModule } from '@/lib/content-types';
import { formatNewsDate } from '@/lib/news-date';

export interface ContentListTableProps {
  rows: ContentListRow[];
  busyId: number | null;
  onToggle: (row: ContentListRow) => void;
  onDelete: (row: ContentListRow) => void;
}

/**
 * The admin content table: one row per page/post with the shared status
 * badges, Compose/View/Preview links and publish/delete controls.
 */
export function ContentListTable({ rows, busyId, onToggle, onDelete }: ContentListTableProps) {
  return (
    <>
      {rows.some((row) => describeSlugConflict(row.slug)) ? (
        <p className="border-b border-border bg-amber-50/60 px-4 py-2.5 text-xs text-amber-900">
          <strong className="font-semibold">Unreachable</strong> rows have a slug served by a coded
          route or a legacy redirect. Editing them still saves, but their own URL will not show this
          content.
        </p>
      ) : null}
      {/*
        The table is 46rem wide and so scrolls horizontally on any laptop. An
        `overflow-x-auto` box stopped being focusable in Chrome and Firefox,
        which meant a keyboard user could not scroll it at all. Same rule as
        `ProductCard` and the table block.
      */}
      <section
        className="overflow-x-auto"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA scrollable region, see AGENTS.md "Scrollable regions must be focusable"
        tabIndex={0}
        aria-label="Pages and posts, scrollable"
      >
        <table className="w-full min-w-[46rem] text-left text-sm">
          <caption className="sr-only">Pages and posts</caption>
          <thead className="border-b border-border bg-surface-muted text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3 font-bold">
                Title
              </th>
              <th scope="col" className="px-4 py-3 font-bold">
                Type
              </th>
              <th scope="col" className="px-4 py-3 font-bold">
                Status
              </th>
              <th scope="col" className="px-4 py-3 font-bold">
                <span className="inline-flex items-center gap-1">
                  <ArrowUpDown size={12} aria-hidden="true" />
                  Updated
                </span>
              </th>
              <th scope="col" className="px-4 py-3 text-right font-bold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => (
              <tr key={row.id} className="transition-colors hover:bg-surface-muted/70">
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/content/${row.id}`}
                      className="font-semibold text-foreground underline-offset-2 hover:text-primary dark:hover:text-primary-on-dark hover:underline focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {row.title}
                    </Link>
                    <UnreachableBadge slug={row.slug} />
                  </div>
                  {/* A draft's slug is not yet a live URL, so it is dimmed to
                    match: the path is real, the page behind it is not. */}
                  <p
                    className={`mt-0.5 truncate font-mono text-xs ${
                      row.status === 'publish' ? 'text-muted-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    /{row.slug}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <ContentTypeBadge type={row.type} />
                </td>
                <td className="px-4 py-3">
                  <ContentStatusBadge status={row.status} variant="table" />
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">
                  {row.updated_at
                    ? (formatNewsDate(row.updated_at, 'short', { locale: null }) ?? 'Invalid Date')
                    : '—'}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    {busyId === row.id ? (
                      <Loader2
                        size={15}
                        className="animate-spin text-muted-foreground"
                        aria-label="Working"
                      />
                    ) : (
                      <>
                        {/*
                          A draft has no public page — `getPublishedContent`
                          filters to published rows, so a View link on a draft
                          landed on an HTTP 200 "Page Not Found" that the
                          author could not tell apart from a typo'd slug.
                          The action now names the state it will actually
                          reach: View only when the page is live, Preview
                          (into the editor, which renders unsaved work
                          through the real sanitizer) when it is not.
                        */}
                        <Link
                          href={contentComposeHref(row)}
                          target="_blank"
                          rel="noreferrer"
                          title={`Compose ${contentComposeHref(row)} visually`}
                          className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          Compose
                        </Link>
                        {(() => {
                          const publicHref = contentPublicHref(row);
                          return publicHref ? (
                            <Link
                              href={publicHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`View ${publicHref}`}
                              className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              View
                            </Link>
                          ) : (
                            <Link
                              href={`/admin/content/${row.id}`}
                              title={
                                row.status === 'publish'
                                  ? 'Its slug is served by a coded route or redirect — opens the editor'
                                  : 'Not published yet — opens the editor to preview it'
                              }
                              className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              Preview
                            </Link>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => onToggle(row)}
                          className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {row.status === 'publish' ? 'Unpublish' : 'Publish'}
                        </button>
                        <ConfirmAction
                          label={`Delete ${row.title}`}
                          message={`Delete “${row.title}”? This cannot be undone.`}
                          danger
                          idleClassName="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-rose-50 hover:text-accent-red focus-visible:ring-2 focus-visible:ring-primary"
                          onConfirm={() => onDelete(row)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span className="sr-only">Delete {row.title}</span>
                        </ConfirmAction>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function ContentTypeBadge({ type }: { type: string | null }) {
  const typeModule = contentTypeModule(type);
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${typeModule.badgeClassName}`}
    >
      {typeModule.badgeLabel}
    </span>
  );
}

function UnreachableBadge({ slug }: { slug: string }) {
  const reason = describeSlugConflict(slug);
  if (!reason) return null;

  return (
    <span
      className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800"
      title={reason}
    >
      Unreachable
      <span className="sr-only">: {reason}</span>
    </span>
  );
}
