import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type NewsEmptyStatePanelProps = {
  /** Decorative icon rendered inside the shared square plate. */
  icon: ReactNode;
  /** Headline copy, owned by the consuming surface. */
  title: ReactNode;
  /** Description and optional reset or authoring action, rendered verbatim. */
  children?: ReactNode;
  /** Optional anchor shared by callers that address the result region. */
  id?: string;
  className?: string;
};

/**
 * Shared public archive empty-state anatomy used by the news story results and
 * the public bulletin archive result surface.
 *
 * Owns the civic-panel shell, 48px (`size-12`) icon plate, centered stacking and
 * headline typography. It renders the caller-supplied icon, title, description and
 * optional reset or authoring action verbatim, so all visible copy stays with
 * the consuming surface.
 *
 * Does not own result-state selection, query or topic filtering, CMS data points
 * (`NewsletterEmptyState` keeps the DataPoint fallback), authorization, routing
 * or navigation, data fetching, persistence, or the admin loading and dense
 * empty treatments, which remain in `NewsletterEmptyState`.
 */
export function NewsEmptyStatePanel({
  icon,
  title,
  children,
  id,
  className,
}: NewsEmptyStatePanelProps) {
  return (
    <div
      id={id}
      className={cn(
        'civic-panel flex flex-col items-center p-8 text-center text-muted-foreground dark:text-ink-muted-on-dark',
        className
      )}
    >
      <span
        className="flex size-12 items-center justify-center border border-border bg-surface-muted text-muted-foreground"
        aria-hidden="true"
      >
        {icon}
      </span>
      <p className="mt-4 font-display text-xl font-semibold tracking-[-0.02em] text-foreground">
        {title}
      </p>
      {children}
    </div>
  );
}
