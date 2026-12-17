'use client';

import { Search } from 'lucide-react';
import { CONTENT_TYPES } from '@/lib/content';
import type { ContentListStatus, ContentListType } from './content-list-params';

export interface ContentListFiltersProps {
  query: string;
  status: ContentListStatus;
  type: ContentListType;
  hideUnreachable: boolean;
  hiddenCount: number;
  hasFilters: boolean;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onHideChange: (value: boolean) => void;
  onApply: () => void;
  onClear: () => void;
}

/**
 * The `/admin/content` search, status/type selects and unreachable toggle.
 * Local search input stays here; every submit and filter change goes through
 * the URL contract owned by `content-list-params.ts`.
 */
export function ContentListFilters({
  query,
  status,
  type,
  hideUnreachable,
  hiddenCount,
  hasFilters,
  onQueryChange,
  onStatusChange,
  onTypeChange,
  onHideChange,
  onApply,
  onClear,
}: ContentListFiltersProps) {
  return (
    <form
      className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-surface-card p-5 shadow-xs sm:grid-cols-[2fr_1fr_1fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        onApply();
      }}
    >
      <div className="relative">
        <Search
          size={16}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search titles and slugs…"
          aria-label="Search pages"
          className="w-full rounded-xl border border-border bg-surface-muted/50 py-2.5 pl-10 pr-4 text-sm focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary"
        />
      </div>
      <select
        value={status}
        onChange={(e) => onStatusChange(e.target.value)}
        aria-label="Filter by status"
        className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2.5 text-sm focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary"
      >
        <option value="all">All statuses</option>
        <option value="publish">Published</option>
        <option value="draft">Drafts</option>
      </select>
      <select
        value={type}
        onChange={(e) => onTypeChange(e.target.value)}
        aria-label="Filter by type"
        className="rounded-xl border border-border bg-surface-muted/50 px-3 py-2.5 text-sm focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary"
      >
        <option value="all">All types</option>
        {CONTENT_TYPES.map((option) => (
          <option key={option} value={option}>
            {option[0].toUpperCase() + option.slice(1)}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <label className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={hideUnreachable}
            onChange={(e) => onHideChange(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-primary focus-visible:ring-2 focus-visible:ring-primary"
          />
          Hide unreachable
        </label>
        {hideUnreachable && hiddenCount > 0 ? (
          <span className="text-xs text-muted-foreground">
            {hiddenCount} unreachable {hiddenCount === 1 ? 'row' : 'rows'} hidden
          </span>
        ) : null}
        {hasFilters ? (
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-semibold text-primary underline underline-offset-2 hover:no-underline focus-visible:ring-2 focus-visible:ring-primary dark:text-primary-on-dark"
          >
            Clear filters
          </button>
        ) : null}
        <button
          type="submit"
          className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
        >
          Apply
        </button>
      </div>
    </form>
  );
}
