// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewsletterDetailPage, { generateMetadata } from '@/app/newsletters/[slug]/page';
import { EditorPreview } from '@/components/admin/editorial/EditorPreview';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import { NEWSLETTER_CARD_COPY } from '@/components/newsletters/newsletter-card-copy';
import { siteUrl } from '@/config/site';
import { restoreNavigatorStub, stubNavigator } from '@/lib/__tests__/fixtures/navigator-stub';
import { LONG_BULLETIN_SUMMARY } from '@/lib/__tests__/fixtures/newsletter-summary';
import { buildNewsletterCardExcerpt, NEWSLETTER_CARD_EXCERPT_LENGTH } from '@/lib/news-text';
import { getDataPointsForKeys, getNewsletterBySlug } from '@/lib/queries/civic';

vi.mock('@/lib/queries/civic', () => ({
  getDataPointsForKeys: vi.fn(),
  getNewsletterBySlug: vi.fn(),
}));

const bulletin = {
  slug: 'summer-action-bulletin-2026',
  title: 'Summer Action Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing priorities for the chapter.',
  body: 'First paragraph of the full issue.\n\nSecond paragraph with the action list.',
  pdf_url: 'https://example.org/summer-bulletin.pdf',
  archive_url: 'https://example.org/archive/summer-bulletin',
  topics: ['Election Defense', 'Choir Actions'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00Z',
};

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('NewsletterDetailPage', () => {
  let container: HTMLDivElement;
  let root: Root;
  const getBulletin = vi.mocked(getNewsletterBySlug);
  const getNewsCopy = vi.mocked(getDataPointsForKeys);

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    getBulletin.mockResolvedValue(bulletin);
    getNewsCopy.mockResolvedValue({ 'news.bulletin_tag': 'Chapter Bulletin' });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    getBulletin.mockReset();
    getNewsCopy.mockReset();
    restoreNavigatorStub();
  });

  const renderPage = async (tag?: string) => {
    getNewsCopy.mockResolvedValue(tag === undefined ? {} : { 'news.bulletin_tag': tag });
    const page = await NewsletterDetailPage({
      params: Promise.resolve({ slug: bulletin.slug }),
    });
    await act(async () => {
      root.render(page);
    });
  };

  const renderPageWithCard = async (tag: string) => {
    getNewsCopy.mockResolvedValue({ 'news.bulletin_tag': tag });
    const page = await NewsletterDetailPage({
      params: Promise.resolve({ slug: bulletin.slug }),
    });
    await act(async () => {
      root.render(
        <>
          {page}
          <NewsletterCard
            newsletter={bulletin}
            dataPoints={{ 'news.bulletin_tag': tag }}
            isAdmin={false}
            onEdit={vi.fn()}
            onDelete={vi.fn()}
          />
        </>
      );
    });
  };

  it('renders the full issue and durable PDF/archive links', async () => {
    const page = await NewsletterDetailPage({
      params: Promise.resolve({ slug: bulletin.slug }),
    });
    await act(async () => {
      root.render(page);
    });

    expect(container.textContent).toContain('Summer Action Bulletin');
    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Full issue'
    );
    expect(container.querySelector('[data-testid="newsletter-issue-body"]')).not.toBeNull();
    expect(container.textContent).toContain('First paragraph of the full issue.');
    expect(container.textContent).toContain('Second paragraph with the action list.');
    expect(container.textContent).toContain('Download PDF');
    expect(container.textContent).toContain('Open archive');

    const pdf = container.querySelector<HTMLAnchorElement>(
      'a[href="https://example.org/summer-bulletin.pdf"]'
    );
    expect(pdf?.target).toBe('_blank');
    expect(pdf?.rel).toContain('noopener');
    expect(
      container.querySelector<HTMLAnchorElement>(
        'a[href="https://example.org/archive/summer-bulletin"]'
      )
    ).not.toBeNull();

    const archiveLinks = [
      ...container.querySelectorAll<HTMLAnchorElement>('a[href="/newsletters"]'),
    ];
    expect(archiveLinks.length).toBeGreaterThanOrEqual(2);
  });

  it('trims padded PDF and archive URLs and renders both file links', async () => {
    getBulletin.mockResolvedValue({
      ...bulletin,
      pdf_url: '  https://example.org/padded.pdf  ',
      archive_url: '  https://example.org/padded-archive  ',
    });

    await renderPage();

    expect(
      container.querySelector<HTMLAnchorElement>('a[href="https://example.org/padded.pdf"]')
    ).not.toBeNull();
    expect(
      container.querySelector<HTMLAnchorElement>('a[href="https://example.org/padded-archive"]')
    ).not.toBeNull();
    expect(container.textContent).toContain('Download PDF');
    expect(container.textContent).toContain('Open archive');
    expect(container.textContent).not.toContain(
      'No separate PDF or external archive is attached to this bulletin.'
    );
  });

  it('renders each file destination independently and falls back when both are blank', async () => {
    const cases = [
      {
        pdf_url: '  https://example.org/only.pdf  ',
        archive_url: '   ',
        expectedPdf: 'https://example.org/only.pdf',
        expectedArchive: null,
      },
      {
        pdf_url: '',
        archive_url: '  https://example.org/only-archive  ',
        expectedPdf: null,
        expectedArchive: 'https://example.org/only-archive',
      },
      {
        pdf_url: null,
        archive_url: '  https://example.org/null-pdf-archive  ',
        expectedPdf: null,
        expectedArchive: 'https://example.org/null-pdf-archive',
      },
      {
        pdf_url: '  https://example.org/null-archive.pdf  ',
        archive_url: null,
        expectedPdf: 'https://example.org/null-archive.pdf',
        expectedArchive: null,
      },
      {
        pdf_url: undefined,
        archive_url: '  https://example.org/undefined-pdf-archive  ',
        expectedPdf: null,
        expectedArchive: 'https://example.org/undefined-pdf-archive',
      },
      {
        pdf_url: '  https://example.org/undefined-archive.pdf  ',
        archive_url: undefined,
        expectedPdf: 'https://example.org/undefined-archive.pdf',
        expectedArchive: null,
      },
      {
        pdf_url: '   ',
        archive_url: '',
        expectedPdf: null,
        expectedArchive: null,
      },
      {
        pdf_url: undefined,
        archive_url: undefined,
        expectedPdf: null,
        expectedArchive: null,
      },
    ] as const;

    for (const entry of cases) {
      getBulletin.mockResolvedValue({
        ...bulletin,
        body: '<p></p>',
        pdf_url: entry.pdf_url,
        archive_url: entry.archive_url,
      });

      await renderPage();

      expect(
        [...container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')].map((link) =>
          link.getAttribute('href')
        )
      ).toEqual([entry.expectedPdf, entry.expectedArchive].filter(Boolean));
      expect(container.textContent?.includes('Download PDF')).toBe(Boolean(entry.expectedPdf));
      expect(container.textContent?.includes('Open archive')).toBe(Boolean(entry.expectedArchive));

      if (!entry.expectedPdf && !entry.expectedArchive) {
        expect(container.textContent).toContain(
          'No separate PDF or external archive is attached to this bulletin.'
        );
        expect(container.textContent).toContain('Issue summary');
      } else {
        expect(container.textContent).not.toContain(
          'No separate PDF or external archive is attached to this bulletin.'
        );
        expect(
          container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent
        ).toBe('Full issue');
      }
    }
  });

  it('keeps Full issue status while showing the file fallback for a readable body with no file', async () => {
    getBulletin.mockResolvedValue({
      ...bulletin,
      body: '<p>Readable full issue.</p>',
      pdf_url: null,
      archive_url: '   ',
    });

    await renderPage();

    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Full issue'
    );
    expect(container.textContent).toContain(
      'No separate PDF or external archive is attached to this bulletin.'
    );
    expect(container.querySelector('a[target="_blank"]')).toBeNull();
    expect(container.textContent).not.toContain('Download PDF');
    expect(container.textContent).not.toContain('Open archive');
  });

  it('uses the shared card crop and the bulletin tag on the masthead', async () => {
    const longDescription = LONG_BULLETIN_SUMMARY;
    expect(longDescription.length).toBeGreaterThan(NEWSLETTER_CARD_EXCERPT_LENGTH);
    getBulletin.mockResolvedValue({
      ...bulletin,
      description: longDescription,
      body: '<p></p>',
      pdf_url: null,
      archive_url: null,
    });

    const page = await NewsletterDetailPage({
      params: Promise.resolve({ slug: bulletin.slug }),
    });
    await act(async () => {
      root.render(page);
    });

    const masthead = container.querySelector('section');
    const intro = masthead?.querySelector('p');

    expect(masthead?.querySelector('.civic-kicker')?.textContent).toBe('Chapter Bulletin');
    expect(intro?.textContent).toBe(buildNewsletterCardExcerpt(longDescription));
    expect(intro?.textContent).not.toContain('rideshare pickup corner');
    // The issue body is the reader's full record, not a second card crop.
    expect(container.textContent).toContain(longDescription);
    expect(container.textContent).toContain('Issue summary');
    expect(container.textContent).toContain('What this issue covers');
  });

  it('shows the same edited tag on the masthead and the archive card', async () => {
    await renderPageWithCard('Chapter Dispatch');

    const eyebrow = container.querySelector('.civic-kicker')?.textContent;
    const cardTag = container.querySelector('[data-testid="newsletter-card-tag"]')?.textContent;

    expect(eyebrow).toBe('Chapter Dispatch');
    expect(cardTag).toBe('Chapter Dispatch');
    expect(eyebrow).toBe(cardTag);
  });

  it('falls back to the shared card tag when the bulletin tag is empty', async () => {
    await renderPage();

    expect(container.querySelector('.civic-kicker')?.textContent).toBe(NEWSLETTER_CARD_COPY.tag);
  });

  it('matches the archive card when the bulletin tag is only whitespace', async () => {
    await renderPageWithCard('   ');

    const eyebrow = container.querySelector('.civic-kicker')?.textContent;
    const cardTag = container.querySelector('[data-testid="newsletter-card-tag"]')?.textContent;

    expect(eyebrow).toBe(NEWSLETTER_CARD_COPY.tag);
    expect(cardTag).toBe(NEWSLETTER_CARD_COPY.tag);
    expect(eyebrow).toBe(cardTag);
  });

  it('renders a block-format issue through the shared sanitized reader', async () => {
    getBulletin.mockResolvedValue({
      ...bulletin,
      body: '<h2>This month</h2><p>Join <a href="/events">an event</a>.</p><script>alert(1)</script>',
    });

    const page = await NewsletterDetailPage({
      params: Promise.resolve({ slug: bulletin.slug }),
    });
    await act(async () => {
      root.render(page);
    });

    expect(container.querySelector('.cw h2')?.textContent).toBe('This month');
    expect(container.querySelector('.cw a[href="/events"]')?.textContent).toBe('an event');
    expect(container.querySelector('script')).toBeNull();
  });

  it('renders the same 220-character masthead crop in the page and the preview', async () => {
    const longDescription = LONG_BULLETIN_SUMMARY;
    getBulletin.mockResolvedValue({ ...bulletin, description: longDescription });

    const page = await NewsletterDetailPage({
      params: Promise.resolve({ slug: bulletin.slug }),
    });
    await act(async () => {
      root.render(
        <>
          {page}
          <EditorPreview
            input={{
              previewKey: 'newsletter',
              dateLabel: bulletin.date_label,
              title: bulletin.title,
              description: longDescription,
              body: bulletin.body,
              pdfUrl: '',
              archiveUrl: '',
              topics: bulletin.topics,
              scheduled: false,
            }}
          />
        </>
      );
    });

    act(() => {
      document
        .querySelector<HTMLButtonElement>('[data-testid="newsletter-preview-issue"]')
        ?.click();
    });

    const expected = buildNewsletterCardExcerpt(longDescription);
    const masthead = container.querySelector('section');
    const preview = container.querySelector('[data-testid="newsletter-issue-preview"]');
    const publicSummary = masthead?.querySelector('.mt-6 p')?.textContent;
    const previewSummary = preview?.firstElementChild?.querySelector('p')?.textContent;

    expect(publicSummary).toBe(expected);
    expect(previewSummary).toBe(expected);
    expect(expected.length).toBeLessThanOrEqual(NEWSLETTER_CARD_EXCERPT_LENGTH + 1);
    expect(expected).not.toContain('rideshare pickup corner');

    // The status row and topic chips come from the one shared composition, so
    // both readers must print the same values, not only the same crop.
    const status = (root: ParentNode | null | undefined) =>
      root?.querySelector('[data-testid="newsletter-issue-status"]')?.textContent;
    const topics = (root: ParentNode | null | undefined) =>
      [...(root?.querySelectorAll('[data-testid="newsletter-topic-pills"] > span') ?? [])].map(
        (chip) => chip.textContent
      );

    expect(status(masthead)).toBe('Full issue');
    expect(status(preview)).toBe(status(masthead));
    expect(topics(masthead)).toEqual(['Election Defense', 'Choir Actions']);
    expect(topics(preview)).toEqual(topics(masthead));
  });

  it('shares the canonical public issue URL from the issue panel', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });

    await renderPage();
    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    expect(share?.getAttribute('aria-label')).toBe('Share Summer Action Bulletin');

    await act(async () => {
      share?.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(siteUrl(`/newsletters/${bulletin.slug}`));
    expect(document.querySelector('[data-testid="share-link-status"]')?.textContent).toBe(
      'Link copied to clipboard'
    );
  });

  it('publishes canonical article metadata for the detail route', async () => {
    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: bulletin.slug }),
    });

    expect(metadata.title).toBe(bulletin.title);
    expect(metadata.alternates?.canonical?.toString()).toContain(`/newsletters/${bulletin.slug}`);
    expect(metadata.openGraph?.url?.toString()).toContain(`/newsletters/${bulletin.slug}`);
  });
});
