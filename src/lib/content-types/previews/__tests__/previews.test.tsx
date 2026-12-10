// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorPreview } from '@/components/admin/editorial/EditorPreview';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import type { PreviewInput } from '@/lib/content-types/previews/types';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';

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

  it('crops the inline preview and the public card at the same word', () => {
    const longDescription =
      'Neighborhood canvassing teams met at the community center before the weekend action. ' +
      'They reviewed the phone-bank script, confirmed the food-drive drop-off times, and shared ' +
      'the choir rehearsal schedule with every volunteer who asked for a role. The final note ' +
      'lists the next meeting, the accessibility contact, and the rideshare pickup corner.';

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
    expect(expected.length).toBeLessThan(longDescription.length);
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
