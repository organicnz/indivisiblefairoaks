import NotFoundPage from '@/app/not-found';
import { ContentHero } from '@/components/content/ContentHero';
import { ContentReader } from '@/components/content/ContentReader';
import { siteUrl } from '@/config/site';
import { contentTypeModule } from '@/lib/content-types';
import { isCopyRegionSlug } from '@/lib/copy-regions';
import { isOwnImageUrl } from '@/lib/own-media';
import { getDataPoints } from '@/lib/queries/civic';
import { getPublishedContent } from '@/lib/queries/content';
import { htmlToExcerpt } from '@/lib/sanitize';
import { serializeJsonLd } from '@/lib/utils';

/**
 * Streamed body of the public `/[slug]` route, split out of the route file so
 * the article/page reader wiring can be rendered in tests without Suspense.
 */
export async function ContentPageBody({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;

  // A copy region is a *slice* of a coded page, rendered inside that page — it
  // is not a page of its own. Requesting `copy-home-hero` directly would
  // otherwise serve the slice at its own URL with the site chrome around it: a
  // duplicate of content that already lives on `/`, reachable by anyone who can
  // guess the prefix. `getAllPublishedSlugs` keeps the prefix out of the static
  // set; this closes the on-demand render of the same path.
  //
  // PPR flushes this segment's shell before the streamed body runs, and the
  // special not-found file does not get a body in that path. Rendering the
  // same 404 view inline keeps a broken link from becoming a blank page.
  if (isCopyRegionSlug(slug)) return <NotFoundPage />;

  const [content, dataPoints] = await Promise.all([
    getPublishedContent(slug),
    getDataPoints('content'),
  ]);

  if (!content) {
    // A renamed page is redirected by middleware, before this PPR shell is
    // sent. A redirect thrown here would already be too late to change the 200:
    // the static shell is flushed first, and the body only supplies the view.
    return <NotFoundPage />;
  }

  const canonical = siteUrl(`/${slug}`);
  // Only ours: the sanitizer's outbound-link rule is for anchors a reader can
  // follow, but this is a URL the page hands to next/image, and an authored
  // value from an unvetted host is not one we want to fetch.
  const hero = content.featured_image?.trim() || '';
  const heroSrc = hero && isOwnImageUrl(hero) ? hero : '';
  const typeModule = contentTypeModule(content.type);
  const isArticle = typeModule.reader === 'article';

  // Breadcrumbs for every CMS page, not just product pages. Referencing the
  // organization node by @id links this page into the entity graph declared in the
  // root layout rather than emitting a second, conflicting definition.
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: siteUrl('/') },
      { '@type': 'ListItem', position: 2, name: content.title, item: canonical },
    ],
  };

  // Google requires `image` and a `publisher.logo` of at least 112x112 for Article
  // rich results. Both were missing, so no migrated post qualified for a rich
  // result at all.
  const articleJsonLd = isArticle
    ? {
        '@context': 'https://schema.org',
        '@type': 'Article',
        '@id': `${canonical}#article`,
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
        url: canonical,
        headline: content.title,
        description: htmlToExcerpt(content.body || ''),
        image: [heroSrc || siteUrl('/icon-512.png')],
        inLanguage: 'en-US',
        datePublished: content.created_at ?? undefined,
        dateModified: content.updated_at ?? content.created_at ?? undefined,
        author: { '@id': `${siteUrl('/')}#organization` },
        publisher: { '@id': `${siteUrl('/')}#organization` },
      }
    : null;

  const jsonLd = [breadcrumbJsonLd, articleJsonLd].filter(Boolean);

  return (
    <div className="civic-page relative min-h-screen bg-background pb-16 pt-(--header-clearance) text-foreground transition-colors duration-300">
      {jsonLd.length > 0 && (
        <script
          type="application/ld+json"
          // Structured data, not WP content: sanitizeWPContent intentionally not applied
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
        />
      )}
      {/* One reader for every authored article: the public page and the draft
          preview render the same title, hero frame, body, back link and
          public-only share action. */}
      <ContentReader
        className="relative z-10"
        title={content.title}
        createdAt={content.created_at}
        dataPoints={dataPoints}
        isArticle={isArticle}
        body={content.body || ''}
        visualEditRoot
        shareUrl={isArticle ? canonical : undefined}
        hero={heroSrc ? <ContentHero src={heroSrc} priority={isArticle} /> : undefined}
      />
    </div>
  );
}
