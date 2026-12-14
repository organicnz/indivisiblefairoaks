'use client';

type ContentSlugFieldProps = {
  slug: string;
  onChange: (slug: string) => void;
};

/**
 * The editable public URL segment.
 *
 * The leading slash is part of this field's presentation, not stored data, so
 * the input and the address readers see cannot disagree about the path.
 */
export function ContentSlugField({ slug, onChange }: ContentSlugFieldProps) {
  return (
    <label className="block text-xs font-medium text-muted-foreground">
      URL slug
      <div className="mt-1 flex items-center gap-1 rounded-lg border border-border bg-surface-muted px-2 py-1.5">
        <span className="shrink-0 text-xs text-muted-foreground">/</span>
        <input
          type="text"
          value={slug}
          onChange={(event) => onChange(event.target.value)}
          className="w-full bg-transparent text-sm outline-none"
        />
      </div>
    </label>
  );
}
