import Link from 'next/link';
import { GalleryImage } from '@/components/gallery/GalleryImage';
import { HighlightedText } from '@/components/ui/HighlightedText';
import { NewsSearchExcerpt } from '@/components/ui/NewsSearchExcerpt';
import { CONTENT_CARD_EXCERPT_LENGTH } from '@/lib/content';
import type { PublishedPostSummary } from '@/lib/queries/content';
import { AdminEditLink, PostDate } from './NewsPostMeta';
import { StoryCardFooter } from './StoryCardFooter';

export type StoryCardVariant = 'card' | 'lead';

type StoryCardProps = {
  post: PublishedPostSummary;
  isAdmin: boolean;
  searchQuery?: string;
  variant: StoryCardVariant;
};

const STORY_CARD_MEDIA = {
  card: {
    frame: 'relative aspect-[16/9] overflow-hidden border-b border-border',
    sizes: '(min-width: 768px) 50vw, 100vw',
  },
  lead: {
    frame:
      'relative aspect-[16/10] min-w-0 overflow-hidden border-b border-border lg:col-span-5 lg:aspect-auto lg:min-h-[24rem] lg:border-b-0 lg:border-r',
    sizes: '(min-width: 1024px) 42vw, 100vw',
  },
} as const;

const STORY_CARD_IMAGE_CLASS =
  'object-cover transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none';

const STORY_CARD_STYLES = {
  card: {
    article:
      'civic-panel civic-card-lift group flex min-w-0 flex-col overflow-hidden hover:border-primary/40 dark:hover:border-primary-bright/40',
    column: 'flex min-w-0 flex-1 flex-col justify-between p-5',
    content: 'min-w-0 space-y-3',
    title:
      'line-clamp-2 font-display text-2xl font-semibold leading-snug tracking-[-0.02em] text-foreground transition-colors group-hover:text-primary-ink dark:group-hover:text-primary-on-dark',
    excerpt: 'line-clamp-3 text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark',
    excerptMaxLength: CONTENT_CARD_EXCERPT_LENGTH,
  },
  lead: {
    article: 'civic-panel group min-w-0 overflow-hidden',
    column: 'flex min-w-0 flex-col justify-between p-5 sm:p-7',
    content: undefined,
    title:
      'mt-5 text-balance font-display text-3xl font-semibold leading-[1.04] tracking-[-0.035em] text-foreground transition-colors group-hover:text-primary-ink dark:group-hover:text-primary-on-dark sm:text-4xl',
    excerpt:
      'mt-4 max-w-2xl text-pretty text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark sm:text-base',
    excerptMaxLength: 260,
  },
} as const;

type StoryCardStyles = (typeof STORY_CARD_STYLES)[StoryCardVariant];

const STORY_CARD_LINK_CLASS =
  'rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card';

/**
 * The one blog/news story card for `/news`.
 *
 * Owns the shared story-card anatomy, class map and public story href
 * (`/${post.slug}`): the optional featured-image frame, byline row, lead-story
 * badge, linked title, excerpt paragraph and footer placement. `variant`
 * selects the existing card/lead sizing and spacing. It delegates image
 * loading/fallback to `GalleryImage`, post date display and the admin edit link
 * to `NewsPostMeta` (which delegates date validation and formatting to
 * `src/lib/news-date.ts`), query parsing/matching/snippet cropping to `lib/news-text`
 * and the `HighlightedText`/`NewsSearchExcerpt` renderers, footer labels and
 * share behavior to `StoryCardFooter`/`ArchiveCardShare`, and link navigation
 * to `next/link`.
 *
 * Does not own:
 * - news search state, URL synchronization, archive filtering, load-more or
 *   empty states (`InteractivePostsList`, `NewsArchiveResults`);
 * - query parsing, match highlighting or snippet cropping (`lib/news-text`,
 *   `HighlightedText`, `NewsSearchExcerpt`);
 * - date validation/formatting (`src/lib/news-date.ts`), post date display or
 *   admin edit destination details (`NewsPostMeta`), footer copy/share behavior
 *   (`StoryCardFooter`, `ArchiveCardShare`) or image loading/fallback
 *   (`GalleryImage`);
 * - authorization (the caller passes `isAdmin`), data fetching, persistence,
 *   route resolution or navigation policy (callers frame routes; `next/link`
 *   navigates).
 */
export function StoryCard({ post, isAdmin, searchQuery, variant }: StoryCardProps) {
  const styles = STORY_CARD_STYLES[variant];
  const content = (
    <>
      <StoryCardImage post={post} variant={variant} />
      <StoryCardContent
        post={post}
        isAdmin={isAdmin}
        searchQuery={searchQuery}
        variant={variant}
        styles={styles}
      />
    </>
  );

  return (
    <article className={styles.article}>
      {variant === 'lead' ? <div className="grid min-w-0 lg:grid-cols-12">{content}</div> : content}
    </article>
  );
}

function StoryCardImage({
  post,
  variant,
}: {
  post: PublishedPostSummary;
  variant: StoryCardVariant;
}) {
  if (!post.featured_image) return null;
  const media = STORY_CARD_MEDIA[variant];
  return (
    <div className={media.frame}>
      <GalleryImage
        src={post.featured_image}
        alt=""
        sizes={media.sizes}
        fallbackLabel="Story image unavailable"
        className={STORY_CARD_IMAGE_CLASS}
      />
    </div>
  );
}

function StoryCardContent({
  post,
  isAdmin,
  searchQuery,
  variant,
  styles,
}: StoryCardProps & { styles: StoryCardStyles }) {
  const columnClass =
    variant === 'lead'
      ? `${styles.column} ${post.featured_image ? 'lg:col-span-7' : 'lg:col-span-12'}`
      : styles.column;
  const href = `/${post.slug}`;

  return (
    <div className={columnClass}>
      <div className={styles.content}>
        <StoryCardMeta post={post} isAdmin={isAdmin} variant={variant} />

        <h3 className={styles.title}>
          <Link href={href} className={STORY_CARD_LINK_CLASS}>
            <HighlightedText text={post.title} query={searchQuery} />
          </Link>
        </h3>

        {post.excerpt ? (
          <p className={styles.excerpt}>
            <NewsSearchExcerpt
              text={post.excerpt}
              query={searchQuery}
              maxLength={styles.excerptMaxLength}
            />
          </p>
        ) : null}
      </div>

      <StoryCardFooter href={href} title={post.title} variant={variant} />
    </div>
  );
}

function StoryCardMeta({
  post,
  isAdmin,
  variant,
}: {
  post: PublishedPostSummary;
  isAdmin: boolean;
  variant: StoryCardVariant;
}) {
  const editLink = isAdmin ? <AdminEditLink postId={post.id} /> : null;

  if (variant === 'lead') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex border border-primary bg-primary px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
          Lead story
        </span>
        <div className="flex items-center gap-3">
          <PostDate post={post} />
          {editLink}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <PostDate post={post} />
      {editLink}
    </div>
  );
}
