import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { ArchiveCardShare } from '@/components/content/ArchiveCardShare';

/**
 * The one blog/news story card footer.
 *
 * `PostCard` and `LeadStory` used to carry their own copy of this border-top
 * link and tag row. The two copies drifted on spacing, arrow size and hover
 * distance, which is how a refactor of one card could leave the other behind.
 * Both cards render this footer through `StoryCard` now; `variant` keeps the
 * original card and lead dimensions, and the labels and tag live here with the
 * markup.
 *
 * The bulletin footer is separate because it owns the full-issue/summary rule,
 * the editable `news.read_bulletin` data point and the PDF/archive links. No
 * blog or news surface renders a bulletin card, so this is the shared footer
 * for post cards rather than a second bulletin surface.
 */
const STORY_CARD_COPY = {
  card: {
    label: 'Read Story',
    tag: 'Dispatch',
  },
  lead: {
    label: 'Read the full story',
    tag: 'Chapter dispatch',
  },
} as const;

const STORY_CARD_LINK =
  'inline-flex min-h-11 items-center rounded-sm text-xs font-bold text-primary-ink transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card dark:text-primary-on-dark';

const STORY_CARD_STYLES = {
  card: {
    container:
      'mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 dark:border-white/10',
    link: `${STORY_CARD_LINK} gap-1.5 group-hover:gap-2.5`,
    arrowSize: 14,
  },
  lead: {
    container:
      'mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 dark:border-white/10',
    link: `${STORY_CARD_LINK} gap-2 group-hover:gap-3`,
    arrowSize: 15,
  },
} as const;

type StoryCardFooterProps = {
  href: string;
  title: string;
  variant: 'card' | 'lead';
};

export function StoryCardFooter({ href, title, variant }: StoryCardFooterProps) {
  const copy = STORY_CARD_COPY[variant];
  const styles = STORY_CARD_STYLES[variant];

  return (
    <div className={styles.container} data-testid="story-card-footer" data-variant={variant}>
      <Link href={href} className={styles.link}>
        <span>{copy.label}</span>
        <ArrowRight size={styles.arrowSize} aria-hidden="true" />
      </Link>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-[11px] font-mono uppercase text-muted-foreground dark:text-ink-muted-on-dark">
          {copy.tag}
        </span>
        <ArchiveCardShare href={href} title={title} />
      </div>
    </div>
  );
}
