import { contentStatusLabel } from '@/lib/content-status';
import { cn } from '@/lib/utils';

type ContentStatusBadgeProps = {
  status: string | null | undefined;
  /** The three existing badge treatments; the label stays the same. */
  variant: 'table' | 'dashboard' | 'composer';
};

const BADGE_STYLES = {
  table: {
    base: 'rounded-full border px-2 py-0.5 text-xs font-semibold',
    publish: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    draft: 'bg-surface-muted text-foreground border-border',
  },
  dashboard: {
    base: 'text-[10px] font-black uppercase tracking-widest rounded-full px-2.5 py-1',
    publish: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    draft: 'bg-surface-muted text-muted-foreground',
  },
  composer: {
    base: '',
    publish: 'text-primary-ink',
    draft: 'text-accent-gold',
  },
} as const;

/**
 * The one publish-state badge for admin content surfaces.
 *
 * The table, the dashboard, and the composer header used to carry their own
 * copies of the same conditional span. This keeps the marker and the exact
 * wording in one place; the consumer tests require one shared marker per
 * surface, so a surface that inlines its own badge again fails the suite.
 */
export function ContentStatusBadge({ status, variant }: ContentStatusBadgeProps) {
  const published = status === 'publish';
  const styles = BADGE_STYLES[variant];

  return (
    <span
      data-testid="content-status-badge"
      data-variant={variant}
      data-status={published ? 'publish' : 'draft'}
      className={cn(styles.base, published ? styles.publish : styles.draft)}
    >
      {contentStatusLabel(status)}
    </span>
  );
}
