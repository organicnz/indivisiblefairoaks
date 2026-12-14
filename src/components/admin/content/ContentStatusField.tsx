'use client';

import { CONTENT_STATUS_COPY } from '@/lib/content-status';

type ContentStatusFieldProps = {
  status: 'publish' | 'draft';
  onChange: (status: 'publish' | 'draft') => void;
};

/**
 * The one field for a page's publish state.
 *
 * The content header also has a Publish command, but both controls name the
 * same state and route through the parent's guarded status handler. Keeping the
 * select here means the field, its options and its wording have one owner.
 */
export function ContentStatusField({ status, onChange }: ContentStatusFieldProps) {
  return (
    <label className="block text-xs font-medium text-muted-foreground">
      Status
      <select
        value={status}
        onChange={(event) => onChange(event.target.value as 'publish' | 'draft')}
        className="mt-1 w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
      >
        <option value="draft">{CONTENT_STATUS_COPY.draft}</option>
        <option value="publish">{CONTENT_STATUS_COPY.publish}</option>
      </select>
    </label>
  );
}
