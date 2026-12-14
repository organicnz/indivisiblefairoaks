import { truncateAtWordBoundary } from '@/lib/editor/graphemes';
import { collapseNewsWhitespace } from './normalize';
import type { NewsletterTextFields } from './search';
import { buildNewsSearchSnippet } from './snippet';

/** The public card's summary width; key facts should fit inside it. */
export const NEWSLETTER_CARD_EXCERPT_LENGTH = 220;

/**
 * The one summary crop for every bulletin card surface.
 *
 * The public archive card and the editor preview used to crop independently:
 * the archive rendered the whole description unless a search query matched,
 * while the preview clipped it visually with `line-clamp-6`. The same summary
 * could therefore end at a different word on the two surfaces. This helper is
 * the only place the card boundary is applied.
 *
 * A search still crops around the matching word, because that is the useful
 * excerpt in a result list. When the query does not match this field, the
 * summary is cropped from the start instead of showing the whole record.
 */
export function buildNewsletterCardExcerpt(
  text: string | null | undefined,
  options: { query?: string } = {}
): string {
  const source = collapseNewsWhitespace(text ?? '');
  if (!source) return '';

  // The boundary is deliberately not configurable: a caller that can pass a
  // different length is the divergence this helper exists to remove.
  const maxLength = NEWSLETTER_CARD_EXCERPT_LENGTH;
  const query = options.query?.trim();
  if (query) {
    const snippet = buildNewsSearchSnippet(source, query, maxLength);
    if (snippet !== source) return snippet;
  }

  return truncateAtWordBoundary(source, maxLength);
}

/**
 * Row ordering and merge helpers for the bulletin archive. Text statistics and
 * topic parsing live in `newsletter-stats.ts` and `newsletter-topics.ts` so a
 * change to one does not put the others at risk.
 */

const NEWSLETTER_TITLE_COLLATOR = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Stable archive order: explicit sort order first, then title. */
export function sortNewsletters<T extends NewsletterTextFields>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) =>
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      NEWSLETTER_TITLE_COLLATOR.compare(a.title, b.title)
  );
}

/**
 * The newest bulletin a reader can open, or the first archive row when every
 * row predates `published_at` (legacy rows carry no timestamp).
 *
 * `/news` features this row, and the editor preview never runs this rule: it
 * shows the draft. `/news` reads through `getNewsletters()`, which already
 * hides a scheduled row; a caller that reads the table without that filter
 * passes `now` so a future issue cannot be announced before it opens. Ties
 * fall back to archive order, so two rows with the same instant resolve the
 * way the archive lists them.
 *
 * `now` is optional rather than defaulted to `Date.now()`: this runs while
 * `/news` prerenders, and reading the clock there fails the production build.
 */
export function selectLatestNewsletter<
  T extends NewsletterTextFields & { published_at?: string | null },
>(items: readonly T[], now?: number): T | null {
  const ordered = sortNewsletters(items);
  let latest: T | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;

  for (const item of ordered) {
    const time = item.published_at ? Date.parse(item.published_at) : Number.NaN;
    if (!Number.isFinite(time) || (now !== undefined && time > now)) continue;
    if (time > latestTime) {
      latest = item;
      latestTime = time;
    }
  }

  // The fallback is the first undated row, never the first row blindly. A list
  // that holds only future-dated bulletins has no readable issue yet, and
  // returning one would announce a scheduled issue — the exact case `now` is
  // passed to prevent.
  return latest ?? ordered.find((item) => !item.published_at) ?? null;
}

/**
 * Replace the edited row and remove a stale slug after a rename.
 *
 * Both the public archive and the admin manager previously carried their own
 * filter-and-append logic. A rename changes the slug, so matching only the
 * saved slug left the old card behind and added a second one.
 */
export function mergeNewsletterRows<T extends NewsletterTextFields & { slug: string }>(
  items: readonly T[],
  saved: T,
  previousSlug: string | null
): T[] {
  const withoutOld = items.filter((item) => item.slug !== saved.slug && item.slug !== previousSlug);
  return sortNewsletters([...withoutOld, saved]);
}
