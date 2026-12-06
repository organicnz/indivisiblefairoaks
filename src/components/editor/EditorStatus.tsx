'use client';

import { cn } from '@/lib/utils';

/** The one `aria-describedby` join for help text plus a live refusal. */
export function editorDescription(...ids: Array<string | null | undefined>): string | undefined {
  return ids.filter((id): id is string => Boolean(id)).join(' ') || undefined;
}

/**
 * The one grapheme counter in the editor family.
 *
 * `Editor.Toolbar`, `Editor.Field` and the summary header used to carry their
 * own copies of this markup. The count always comes from the root's measured
 * value, so a field that transforms its value (the ICE summary strips markup)
 * cannot display one number here and enforce a different one in `commit`.
 */
export function EditorCount({
  count,
  maxGraphemes,
  suffix,
  className,
}: {
  count: number;
  maxGraphemes?: number;
  /** Optional unit text rendered in the same count element. */
  suffix?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'font-mono text-[10px] font-bold tabular-nums text-muted-foreground',
        className
      )}
    >
      {count}
      {maxGraphemes !== undefined ? `/${maxGraphemes}` : ''}
      {suffix ?? ''}
    </span>
  );
}

/** The one refusal announcement for every plain/email surface. */
export function EditorLimitNotice({
  id,
  notice,
  className,
}: {
  id: string;
  notice: string | null;
  className?: string;
}) {
  if (!notice) return null;

  return (
    <p
      id={id}
      role="status"
      className={cn(
        'mt-1 text-[10px] font-bold leading-relaxed text-amber-700 dark:text-amber-300',
        className
      )}
    >
      {notice}
    </p>
  );
}
