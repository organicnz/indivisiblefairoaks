import { Archive, ArrowLeft, FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShareLinkButton } from '@/components/content/ShareLinkButton';
import { NewsletterIssueBody } from '@/components/newsletters/NewsletterIssueBody';
import { NewsletterIssueHeader } from '@/components/newsletters/NewsletterIssueHeader';
import { NEWSLETTER_CARD_COPY } from '@/components/newsletters/newsletter-card-copy';
import { ROBOTS, siteUrl } from '@/config/site';
import { metaDescription, pageMetadata } from '@/lib/metadata';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';
import { newsletterFileDestinations } from '@/lib/newsletter-reader-files';
import { getDataPointsForKeys, getNewsletterBySlug } from '@/lib/queries/civic';

type NewsletterDetailPageProps = {
  params: Promise<{ slug: string }>;
};

// Deliberate Cache Components opt-out (Block): the slug and issue body are
// request-time. Without this, accessing `params` during prerender aborts the
// route, hides the global header, and serves a page with no h1.
export const instant = false;

export async function generateMetadata({ params }: NewsletterDetailPageProps): Promise<Metadata> {
  const slug = (await params).slug;
  const newsletter = await getNewsletterBySlug(slug);

  if (!newsletter) {
    return { title: 'Bulletin Not Found', robots: ROBOTS.noindex };
  }

  return pageMetadata({
    title: newsletter.title,
    description: metaDescription(newsletter.description || newsletter.body || ''),
    path: `/newsletters/${newsletter.slug}`,
    type: 'article',
    publishedTime: newsletter.published_at ?? undefined,
    authors: ['Indivisible Fair Oaks-Carmichael'],
  });
}

export default async function NewsletterDetailPage({ params }: NewsletterDetailPageProps) {
  const slug = (await params).slug;
  const [newsletter, newsCopy] = await Promise.all([
    getNewsletterBySlug(slug),
    getDataPointsForKeys(['news.bulletin_tag']),
  ]);

  if (!newsletter) notFound();

  const body = newsletter.body?.trim() || '';
  const { pdfUrl, archiveUrl } = newsletterFileDestinations({
    pdfUrl: newsletter.pdf_url,
    archiveUrl: newsletter.archive_url,
  });
  // One presentation drives the shared header status, the body label and the
  // file panel. No child recomputes the full-issue rule. Reader-facing file
  // destinations come from the shared helper; this page owns the file panel
  // markup and its fallback copy.
  const issue = newsletterIssuePresentation({ body, pdfUrl, archiveUrl });
  // Read the same tag as the cards; the shared copy is the fallback. Use the
  // card's emptiness rule so a whitespace-only value cannot blank the eyebrow.
  const tag = newsCopy['news.bulletin_tag'];
  const eyebrow = tag && tag.trim() !== '' ? tag : NEWSLETTER_CARD_COPY.tag;
  const shareUrl = siteUrl(`/newsletters/${newsletter.slug}`);

  return (
    <div className="civic-page w-full min-h-screen bg-background pb-20 text-foreground pt-(--header-clearance)">
      <NewsletterIssueHeader
        variant="page"
        eyebrow={eyebrow}
        title={newsletter.title}
        dateLabel={newsletter.date_label}
        description={newsletter.description}
        topics={newsletter.topics}
        issue={issue}
      />

      <div className="site-shell site-shell--reading py-12">
        <Link
          href="/newsletters"
          className="inline-flex min-h-10 items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-primary-on-dark"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          All bulletins
        </Link>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <article className="min-w-0">
            <NewsletterIssueBody issue={issue} description={newsletter.description} body={body} />

            <div className="mt-8 border-t border-border pt-6">
              <Link
                href="/newsletters"
                className="inline-flex min-h-10 items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Back to the bulletin archive
              </Link>
            </div>
          </article>

          <aside aria-label="Issue files" className="lg:pt-1">
            <div className="civic-panel p-5">
              <p className="civic-section-index">Issue files</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.03em]">
                Take it with you
              </h2>

              {issue.hasFile ? (
                <div className="mt-4 space-y-2">
                  {pdfUrl ? (
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-11 items-center justify-between gap-3 border border-border bg-surface-muted/40 px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary/40 hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
                    >
                      <span className="inline-flex items-center gap-2">
                        <FileText size={14} aria-hidden="true" />
                        Download PDF
                      </span>
                      <span aria-hidden="true">&rarr;</span>
                    </a>
                  ) : null}
                  {archiveUrl ? (
                    <a
                      href={archiveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-11 items-center justify-between gap-3 border border-border bg-surface-muted/40 px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary/40 hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Archive size={14} aria-hidden="true" />
                        Open archive
                      </span>
                      <span aria-hidden="true">&rarr;</span>
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  No separate PDF or external archive is attached to this bulletin.
                </p>
              )}

              <div className="mt-5 space-y-3 border-t border-border pt-4">
                <ShareLinkButton url={shareUrl} title={newsletter.title} />
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  Published by Indivisible Fair Oaks-Carmichael. This page is the durable reader
                  destination for the issue.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
