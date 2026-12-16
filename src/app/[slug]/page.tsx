import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ContentPageBody } from '@/components/content/ContentPageBody';
import { ContentPageSkeleton } from '@/components/content/ContentPageSkeleton';
import { ROBOTS } from '@/config/site';
import { contentTypeModule } from '@/lib/content-types';
import { pageMetadata } from '@/lib/metadata';
import { isOwnImageUrl } from '@/lib/own-media';
import { getAllPublishedSlugs, getPublishedContent } from '@/lib/queries/content';
import { htmlToExcerpt } from '@/lib/sanitize';

export async function generateStaticParams() {
  return getAllPublishedSlugs();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const slug = (await params).slug;
  const content = await getPublishedContent(slug);

  if (!content) {
    // A missing row must not render an indexable page. Without this, an
    // unpublished or mistyped slug returns the site chrome with a 200 and a
    // "Not Found" title — a soft 404 that Google is happy to index.
    return { title: 'Page Not Found', robots: ROBOTS.noindex };
  }

  const metadata = (content.metadata ?? {}) as Record<string, string>;
  const metaTitle = metadata.meta_title?.trim();
  const metaDescription = metadata.meta_description?.trim();
  const hero = content.featured_image?.trim() || '';
  const heroSrc = hero && isOwnImageUrl(hero) ? hero : '';
  const typeModule = contentTypeModule(content.type);
  const isArticle = typeModule.reader === 'article';

  return pageMetadata({
    // Meta fields win when set — that is what Google uses. The derived title /
    // body excerpt is the fallback for pages authored before SEO existed.
    title: metaTitle || content.title,
    description: metaDescription || htmlToExcerpt(content.body || ''),
    path: `/${slug}`,
    type: isArticle ? 'article' : 'website',
    publishedTime: content.created_at ?? undefined,
    modifiedTime: content.updated_at ?? content.created_at ?? undefined,
    authors: ['Indivisible Fair Oaks-Carmichael'],
    // The authored hero is the best card this page can offer. Next *replaces*
    // openGraph rather than merging it, so this has to be stated here — the
    // `opengraph-image` file convention's output is otherwise discarded the
    // moment a page declares its own `images`.
    ...(heroSrc ? { images: [{ url: heroSrc, width: 1200, height: 630 }] } : {}),
  });
}

/**
 * A missing row is served as HTTP 200 with a "Page Not Found" title, not a 404.
 *
 * This route uses `generateStaticParams`, and with `cacheComponents` on it is
 * Partial Prerendered: the static shell is flushed with a 200 before the
 * streamed body resolves the slug, and a status already sent cannot be
 * rewritten. `instant = false` and hoisting the lookup above the Suspense
 * boundary were both tried and neither changes it. The body renders the 404
 * view inline because the special not-found file does not get a body through
 * this streaming path.
 *
 * The consequence is bounded: `generateMetadata` emits `noindex, nofollow` for a
 * missing row, so search engines will not index it. What is affected is
 * monitoring — an uptime check or analytics report records a broken CMS link as a
 * success. Closing it properly means either a per-request existence check in
 * middleware (a Supabase round trip on every request, on a shared 4 hr/30-day
 * Fluid CPU pool) or dropping prerendering for this segment, which is why it is
 * left as a documented limitation rather than changed unilaterally.
 */
export default function ContentPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense fallback={<ContentPageSkeleton />}>
      <ContentPageBody params={params} />
    </Suspense>
  );
}
