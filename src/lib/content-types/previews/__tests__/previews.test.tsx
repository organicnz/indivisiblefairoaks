// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorPreview } from '@/components/admin/editorial/EditorPreview';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import { LONG_BULLETIN_SUMMARY } from '@/lib/__tests__/fixtures/newsletter-summary';
import type { PreviewInput } from '@/lib/content-types/previews/types';
import { buildNewsletterCardExcerpt, NEWSLETTER_CARD_EXCERPT_LENGTH } from '@/lib/news-text';

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const postInput = (title: string): PreviewInput => ({
  previewKey: 'post',
  title,
  body: '<p>March agenda</p>',
  featuredImage: 'https://example.org/hero.jpg',
  createdAt: '2026-03-02T12:00:00.000Z',
});

const newsletterInput: PreviewInput = {
  previewKey: 'newsletter',
  dateLabel: 'July 2026',
  title: 'Summer Bulletin',
  description: 'Summer organizing update.',
  body: 'The full summer issue.',
  pdfUrl: 'https://example.org/summer.pdf',
  archiveUrl: 'https://example.org/archive/summer',
  topics: ['Election Defense', 'Choir'],
  scheduled: false,
};

describe('shared editor preview', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (input: PreviewInput) => {
    act(() => {
      root.render(
        input.previewKey === 'newsletter' ? (
          <EditorPreview input={input} />
        ) : (
          <EditorPreview input={input} onClose={vi.fn()} />
        )
      );
    });
  };

  const dialog = () => document.body.querySelector('[role="dialog"]');

  it('renders a blog post and a news post through the shared post renderer', () => {
    for (const title of ['Blog post', 'News post']) {
      render(postInput(title));

      const el = dialog();
      expect(el).not.toBeNull();
      expect(el?.textContent).toContain('Draft preview — not published');
      expect(el?.textContent).toContain(title);
      expect(el?.textContent).toContain('March agenda');
      expect(el?.textContent).toContain('Back to Home');
      expect(el?.querySelector('time')?.getAttribute('datetime')).toBe('2026-03-02T12:00:00.000Z');
      expect(el?.querySelector('img')?.getAttribute('src')).toBe('https://example.org/hero.jpg');
      expect(el?.querySelector('img')?.parentElement?.className).toBe(
        'mb-12 aspect-[16/9] w-full overflow-hidden rounded-3xl bg-surface-muted shadow-lg'
      );
      expect(el?.querySelector('.site-shell')?.className).toContain('site-shell--prose');
      expect(el?.querySelector('[data-testid="share-link-button"]')).toBeNull();
    }
  });

  it('renders a bulletin inline through the same shell with the archive-card markup', () => {
    render(newsletterInput);

    expect(dialog()).toBeNull();
    const card = document.querySelector('[aria-label="Public archive preview"]');
    expect(card).not.toBeNull();
    expect(card?.className).toBe(
      'border-t border-border bg-surface-muted/30 p-5 sm:p-6 lg:border-l lg:border-t-0'
    );
    expect(card?.textContent).toContain('Public card preview');
    expect(card?.textContent).toContain('Chapter Bulletin');
    expect(card?.textContent).toContain('Summer Bulletin');
    expect(card?.textContent).toContain('Election Defense');
    expect(card?.textContent).toContain('Choir');
    expect(card?.textContent).toContain('Read Full Issue');
    expect(card?.textContent).toContain('PDF');
    expect(card?.textContent).toContain('Archive');
    expect(card?.textContent).toContain('Publishes now');
  });

  it('trims padded bulletin file destinations in the preview card', () => {
    render({
      ...newsletterInput,
      pdfUrl: '  https://example.org/preview.pdf  ',
      archiveUrl: '  https://example.org/preview-archive  ',
    });

    const card = document.querySelector('[aria-label="Public archive preview"]');
    expect(
      card?.querySelector<HTMLAnchorElement>('a[href="https://example.org/preview.pdf"]')
    ).not.toBeNull();
    expect(
      card?.querySelector<HTMLAnchorElement>('a[href="https://example.org/preview-archive"]')
    ).not.toBeNull();
    expect(card?.textContent).not.toContain('On-site issue');
  });

  it('omits whitespace-only file destinations in the preview card', () => {
    render({
      ...newsletterInput,
      body: '<p></p>',
      pdfUrl: '   ',
      archiveUrl: '\n\t',
    });

    const card = document.querySelector('[aria-label="Public archive preview"]');
    expect(card?.textContent).toContain('Read Summary');
    expect(card?.textContent).toContain('On-site issue');
    expect(card?.querySelector('a[target="_blank"]')).toBeNull();
  });

  it('switches from the archive card to the full issue body in the bulletin preview', () => {
    render({
      ...newsletterInput,
      body: '<h2>This month</h2><p>Join <a href="/events">an event</a>.</p><script>alert(1)</script>',
    });

    const cardButton = document.querySelector<HTMLButtonElement>(
      '[data-testid="newsletter-preview-card"]'
    );
    const issueButton = document.querySelector<HTMLButtonElement>(
      '[data-testid="newsletter-preview-issue"]'
    );
    expect(cardButton?.getAttribute('aria-pressed')).toBe('true');
    expect(issueButton?.getAttribute('aria-pressed')).toBe('false');

    act(() => issueButton?.click());

    const issue = document.querySelector('[data-testid="newsletter-issue-preview"]');
    const panel = issue?.querySelector<HTMLElement>('[data-testid="newsletter-issue-body"]');
    // The panel must own its public scope, not rely on the preview shell. This
    // is the assertion that fails when the panel loses its cream plate and
    // 11px/700 label in a future refactor.
    expect(issue?.classList.contains('civic-page')).toBe(false);
    expect(panel?.parentElement?.classList.contains('civic-page')).toBe(true);
    // The title block has its own scope for the date label and topic chips.
    expect(issue?.firstElementChild?.classList.contains('civic-page')).toBe(true);
    expect(panel?.classList.contains('civic-panel')).toBe(true);
    expect(panel?.classList.contains('border')).toBe(false);
    expect(panel?.classList.contains('shadow-xs')).toBe(false);
    expect(issueButton?.getAttribute('aria-pressed')).toBe('true');
    expect(cardButton?.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelector('[aria-label="Public issue preview"]')).not.toBeNull();
    expect(issue?.textContent).toContain('Summer Bulletin');
    // The preview header mirrors the public masthead summary and status.
    expect(issue?.textContent).toContain('Summer organizing update.');
    expect(issue?.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Full issue'
    );
    expect(issue?.textContent).toContain('The full issue');
    expect(issue?.textContent).toContain('From the chapter');
    expect(issue?.textContent).toContain('This month');
    expect(issue?.textContent).toContain('Join an event.');
    expect(issue?.querySelector('script')).toBeNull();
    expect(issue?.querySelector('[data-testid="share-link-button"]')).toBeNull();
    expect(issue?.textContent).not.toContain('Read Full Issue');

    act(() => cardButton?.click());
    expect(document.querySelector('[aria-label="Public archive preview"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="newsletter-issue-preview"]')).toBeNull();
  });

  it('crops the issue-preview summary exactly like the public masthead', () => {
    render({ ...newsletterInput, description: LONG_BULLETIN_SUMMARY });

    act(() =>
      document.querySelector<HTMLButtonElement>('[data-testid="newsletter-preview-issue"]')?.click()
    );

    const issue = document.querySelector('[data-testid="newsletter-issue-preview"]');
    const summary = issue?.firstElementChild?.querySelector('p');
    const expected = buildNewsletterCardExcerpt(LONG_BULLETIN_SUMMARY);

    expect(summary?.textContent).toBe(expected);
    expect(expected.length).toBeLessThanOrEqual(NEWSLETTER_CARD_EXCERPT_LENGTH + 1);
    expect(summary?.textContent).not.toContain('rideshare pickup corner');
  });

  it('shows the summary branch of the issue preview when no full issue exists', () => {
    render({
      ...newsletterInput,
      description: 'Only the summary is available for this bulletin.',
      body: '<p></p>',
      pdfUrl: '',
      archiveUrl: '',
    });

    act(() =>
      document.querySelector<HTMLButtonElement>('[data-testid="newsletter-preview-issue"]')?.click()
    );

    const issue = document.querySelector('[data-testid="newsletter-issue-preview"]');
    expect(issue?.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Issue summary'
    );
    expect(issue?.textContent).toContain('What this issue covers');
    expect(issue?.textContent).toContain('Only the summary is available for this bulletin.');
    expect(issue?.textContent).toContain('archived as a summary');
  });

  it('crops a summary over 220 characters to the same words on the preview and the public card', () => {
    const longDescription = LONG_BULLETIN_SUMMARY;
    expect(longDescription.length).toBeGreaterThan(NEWSLETTER_CARD_EXCERPT_LENGTH);

    act(() => {
      root.render(
        <>
          <EditorPreview input={{ ...newsletterInput, description: longDescription }} />
          <NewsletterCard
            newsletter={{
              slug: 'summer-bulletin',
              title: 'Summer Bulletin',
              date_label: 'July 2026',
              description: longDescription,
              body: '',
              topics: ['Election Defense', 'Choir'],
              sort_order: 10,
              published_at: null,
            }}
            dataPoints={{}}
            isAdmin={false}
            onEdit={vi.fn()}
            onDelete={vi.fn()}
          />
        </>
      );
    });

    const descriptions = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="newsletter-card-description"]'),
    ];
    const expected = buildNewsletterCardExcerpt(longDescription);

    expect(descriptions).toHaveLength(2);
    expect(descriptions.map((element) => element.textContent)).toEqual([expected, expected]);
    // The budget is actually used: a crop that regressed to 100 characters
    // would still match on both surfaces and pass a parity-only assertion.
    expect(expected.length).toBeGreaterThan(NEWSLETTER_CARD_EXCERPT_LENGTH - 30);
    expect(expected.length).toBeLessThanOrEqual(NEWSLETTER_CARD_EXCERPT_LENGTH + 1);
    expect(expected.endsWith('…')).toBe(true);
    expect(expected).not.toContain('rideshare pickup corner');
    // Both surfaces render the same paragraph with no visual clamp: a clamp
    // would cut the shared crop at a different word on a different width.
    expect(descriptions[0]?.className).toBe(descriptions[1]?.className);
    for (const description of descriptions) {
      expect(description.className).not.toMatch(/line-clamp/);
      expect(description.className).toContain('break-words');
    }
  });

  it('crops a searched summary around the same word on the preview and the public card', () => {
    const query = 'rideshare';

    act(() => {
      root.render(
        <>
          <EditorPreview
            input={{ ...newsletterInput, description: LONG_BULLETIN_SUMMARY, query }}
          />
          <NewsletterCard
            newsletter={{
              slug: 'summer-bulletin',
              title: 'Summer Bulletin',
              date_label: 'July 2026',
              description: LONG_BULLETIN_SUMMARY,
              body: '',
              topics: ['Election Defense', 'Choir'],
              sort_order: 10,
              published_at: null,
            }}
            dataPoints={{}}
            isAdmin={false}
            onEdit={vi.fn()}
            onDelete={vi.fn()}
            searchQuery={query}
          />
        </>
      );
    });

    const descriptions = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="newsletter-card-description"]'),
    ];
    const expected = buildNewsletterCardExcerpt(LONG_BULLETIN_SUMMARY, { query });

    // This query matches the summary, so both cards center the same words.
    // A title-only match would leave the summary's front crop in place.
    expect(expected).toContain(query);
    expect(expected).not.toBe(buildNewsletterCardExcerpt(LONG_BULLETIN_SUMMARY));
    expect(descriptions.map((element) => element.textContent)).toEqual([expected, expected]);
  });

  it('takes the untitled dialog label from the content type module', () => {
    const labels = {
      page: 'page',
      post: 'post',
      action: 'action item',
      event: 'event',
    } as const;

    for (const [previewKey, singular] of Object.entries(labels)) {
      render({
        previewKey: previewKey as keyof typeof labels,
        title: '',
        body: '<p>Body</p>',
        featuredImage: '',
        createdAt: null,
      });

      expect(dialog()?.textContent).toContain(`Preview of Untitled ${singular}`);
    }
  });

  it('keeps the scheduled and full-text branches of the bulletin card', () => {
    render({
      ...newsletterInput,
      pdfUrl: '',
      archiveUrl: '',
      scheduled: true,
    });

    const card = document.querySelector('[aria-label="Public archive preview"]');
    expect(card?.textContent).toContain('Scheduled');
    expect(card?.textContent).toContain('Read Full Issue');
    expect(card?.textContent).toContain('On-site issue');
  });

  it('omits the post-only date and back link from every standard content preview', () => {
    for (const previewKey of ['page', 'action', 'event'] as const) {
      render({
        previewKey,
        title: `${previewKey} title`,
        body: '<p>Standalone body</p>',
        featuredImage: '',
        createdAt: '2026-03-02T12:00:00.000Z',
      });

      const el = dialog();
      expect(el).not.toBeNull();
      expect(el?.textContent).toContain(`${previewKey} title`);
      expect(el?.querySelector('time')).toBeNull();
      expect(el?.textContent).not.toContain('Back to Home');
    }
  });
});
