// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import { NewsletterCardFooter } from '@/components/newsletters/NewsletterCardFooter';
import { CARD_BULLETIN as BULLETIN } from '@/lib/__tests__/fixtures/card-fixtures';
import { NewsletterPreview } from '@/lib/content-types/previews/newsletter';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PUBLIC_HREF = '/newsletters/test-bulletin';

/**
 * The footer is the one place that decides "Read Full Issue" or "Read Summary".
 * These cases run the real component in both states and in both surfaces. The
 * full-issue case deliberately has no PDF or archive URL: a readable body alone
 * must open the full-issue branch, and the footer must say "On-site issue".
 */
const CASES = [
  { state: 'summary', body: '<p></p>', label: 'Read Summary' },
  { state: 'full issue', body: '<p>The complete bulletin.</p>', label: 'Read Full Issue' },
] as const;

describe('NewsletterCardFooter', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  const renderFooter = async (body: string, href?: string) => {
    await act(async () => {
      root.render(
        <NewsletterCardFooter issue={newsletterIssuePresentation({ body })} href={href} />
      );
    });
  };

  const cta = () => {
    const element = container.firstElementChild?.firstElementChild;
    if (!(element instanceof HTMLElement)) throw new Error('Footer CTA did not render');
    return element;
  };

  for (const { state, body, label } of CASES) {
    it(`renders the public ${state} label as a link to the issue`, async () => {
      await renderFooter(body, PUBLIC_HREF);

      expect(cta().tagName).toBe('A');
      expect(cta().getAttribute('href')).toBe(PUBLIC_HREF);
      expect(cta().textContent).toBe(label);
      expect(container.textContent).toBe(`${label}On-site issue`);
      expect(container.querySelector('a[target="_blank"]')).toBeNull();

      const point = cta().querySelector('[data-data-point="news.read_bulletin"]');
      if (state === 'full issue') {
        expect(point?.textContent).toBe(label);
      } else {
        expect(point).toBeNull();
      }
    });

    it(`renders the preview ${state} label without a destination`, async () => {
      await renderFooter(body);

      expect(cta().tagName).toBe('SPAN');
      expect(cta().getAttribute('href')).toBeNull();
      expect(cta().textContent).toBe(label);
      expect(container.textContent).toBe(`${label}On-site issue`);
      expect(container.querySelector('a')).toBeNull();
    });
  }

  it('renders trimmed PDF and archive links independently and falls back to onsite issue only when both are blank', async () => {
    const issue = newsletterIssuePresentation({ body: '<p>The complete bulletin.</p>' });
    const cases = [
      {
        pdfUrl: '  https://example.org/issue.pdf  ',
        archiveUrl: '  https://example.org/archive  ',
        expected: ['https://example.org/issue.pdf', 'https://example.org/archive'],
      },
      {
        pdfUrl: '  https://example.org/only.pdf  ',
        archiveUrl: '   ',
        expected: ['https://example.org/only.pdf'],
      },
      {
        pdfUrl: null,
        archiveUrl: '  https://example.org/only-archive  ',
        expected: ['https://example.org/only-archive'],
      },
      {
        pdfUrl: undefined,
        archiveUrl: '  https://example.org/undefined-pdf-archive  ',
        expected: ['https://example.org/undefined-pdf-archive'],
      },
      {
        pdfUrl: '  https://example.org/only.pdf  ',
        archiveUrl: null,
        expected: ['https://example.org/only.pdf'],
      },
      {
        pdfUrl: '   ',
        archiveUrl: '',
        expected: [],
      },
      {
        pdfUrl: undefined,
        archiveUrl: undefined,
        expected: [],
      },
    ] as const;

    for (const entry of cases) {
      const expected: string[] = [...entry.expected];
      await act(async () => {
        root.render(
          <NewsletterCardFooter
            issue={issue}
            pdfUrl={entry.pdfUrl}
            archiveUrl={entry.archiveUrl}
            href={PUBLIC_HREF}
            title="Test Bulletin"
          />
        );
      });

      expect(
        [...container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')].map((link) =>
          link.getAttribute('href')
        )
      ).toEqual(expected);
      if (expected.includes('https://example.org/issue.pdf')) {
        expect(
          container.querySelector('a[href="https://example.org/issue.pdf"]')?.textContent
        ).toContain('PDF');
      }
      if (expected.includes('https://example.org/archive')) {
        expect(
          container.querySelector('a[href="https://example.org/archive"]')?.textContent
        ).toContain('Archive');
      }
      expect(container.textContent?.includes('On-site issue')).toBe(expected.length === 0);
    }
  });

  it('treats href and title independently for the CTA and share control', async () => {
    const issue = newsletterIssuePresentation({ body: '<p></p>' });

    await act(async () => {
      root.render(<NewsletterCardFooter issue={issue} href={PUBLIC_HREF} />);
    });
    expect(cta().tagName).toBe('A');
    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();

    await act(async () => {
      root.render(<NewsletterCardFooter issue={issue} title="Test Bulletin" />);
    });
    expect(cta().tagName).toBe('SPAN');
    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();

    await act(async () => {
      root.render(<NewsletterCardFooter issue={issue} href={PUBLIC_HREF} title="Test Bulletin" />);
    });
    expect(cta().tagName).toBe('A');
    expect(container.querySelector('[data-testid="share-link-button"]')).not.toBeNull();
  });

  it('trims padded destinations through the public card and the editor preview', async () => {
    await act(async () => {
      root.render(
        <NewsletterCard
          newsletter={{
            ...BULLETIN,
            pdf_url: '  https://example.org/card.pdf  ',
            archive_url: '  https://example.org/card-archive  ',
          }}
          dataPoints={{}}
          isAdmin={false}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(
      container.querySelector<HTMLAnchorElement>('a[href="https://example.org/card.pdf"]')
    ).not.toBeNull();
    expect(
      container.querySelector<HTMLAnchorElement>('a[href="https://example.org/card-archive"]')
    ).not.toBeNull();

    await act(async () => {
      root.render(
        <NewsletterPreview
          input={{
            previewKey: 'newsletter',
            dateLabel: BULLETIN.date_label,
            title: BULLETIN.title,
            description: BULLETIN.description,
            body: BULLETIN.body ?? '',
            pdfUrl: '  https://example.org/preview.pdf  ',
            archiveUrl: '  https://example.org/preview-archive  ',
            topics: BULLETIN.topics,
            scheduled: false,
          }}
        />
      );
    });

    expect(
      container.querySelector<HTMLAnchorElement>('a[href="https://example.org/preview.pdf"]')
    ).not.toBeNull();
    expect(
      container.querySelector<HTMLAnchorElement>('a[href="https://example.org/preview-archive"]')
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();
  });

  it('renders the shared footer through the public card and the editor preview', async () => {
    await act(async () => {
      root.render(
        <NewsletterCard
          newsletter={BULLETIN}
          dataPoints={{}}
          isAdmin={false}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    const publicCta = [...container.querySelectorAll<HTMLAnchorElement>('a')].find(
      (link) => link.textContent === 'Read Full Issue'
    );
    expect(publicCta?.getAttribute('href')).toBe(PUBLIC_HREF);
    expect(publicCta?.querySelector('[data-data-point="news.read_bulletin"]')?.textContent).toBe(
      'Read Full Issue'
    );
    expect(container.textContent).toContain('On-site issue');

    await act(async () => {
      root.render(
        <NewsletterPreview
          input={{
            previewKey: 'newsletter',
            dateLabel: BULLETIN.date_label,
            title: BULLETIN.title,
            description: BULLETIN.description,
            body: BULLETIN.body ?? '',
            pdfUrl: BULLETIN.pdf_url ?? '',
            archiveUrl: BULLETIN.archive_url ?? '',
            topics: BULLETIN.topics,
            scheduled: false,
          }}
        />
      );
    });

    const previewCta = container.querySelector('[data-data-point="news.read_bulletin"]');
    expect(previewCta?.textContent).toBe('Read Full Issue');
    expect(previewCta?.closest('a')).toBeNull();
    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();
    expect(container.textContent).toContain('On-site issue');
  });
});
