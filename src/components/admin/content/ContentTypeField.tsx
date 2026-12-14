'use client';

import { CONTENT_TYPES, type ContentType } from '@/lib/content';
import { CONTENT_TYPE_MODULES } from '@/lib/content-types';

type ContentTypeFieldProps = {
  type: ContentType;
  onChange: (type: ContentType) => void;
};

/**
 * The page/post/news type selector.
 *
 * The options come from the same module map the public routes use, so a new
 * content type appears here with no second list to maintain.
 */
export function ContentTypeField({ type, onChange }: ContentTypeFieldProps) {
  return (
    <label className="block text-xs font-medium text-muted-foreground">
      Type
      <select
        value={type}
        onChange={(event) => onChange(event.target.value as ContentType)}
        className="mt-1 w-full rounded-lg border border-border bg-surface-card px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
      >
        {CONTENT_TYPES.map((value) => (
          <option key={value} value={value}>
            {CONTENT_TYPE_MODULES[value].adminLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
