// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NewslettersCallout } from '@/components/news/NewslettersCallout';
import type { NewsletterRow } from '@/lib/queries/civic';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bulletin: NewsletterRow = {
  slug: 'summer-action-bulletin-2026',
  title: 'Summer Action Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing priorities for the chapter.',
  body: '<p>Read the full summer issue.</p>',
  pdf_url: null,
  archive_url: null,
  topics: ['Election Defense', 'Choir Actions'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00.000Z',
};

describe('NewslettersCallout', () => {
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

  const render = (latest?: NewsletterRow | null) => {
    act(() => {
      root.render(<NewslettersCallout latest={latest} />);
    });
  };

  it('features the newest real bulletin with the issue status and summary', () => {
    render(bulletin);

    expect(container.textContent).toContain('Latest bulletin');
    expect(container.textContent).toContain('Summer Action Bulletin');
    expect(container.textContent).toContain('July 2026');
    expect(container.textContent).toContain('Summer organizing priorities for the chapter.');
    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Full issue'
    );

    const latestLink = container.querySelector<HTMLAnchorElement>(
      'a[href="/newsletters/summer-action-bulletin-2026"]'
    );
    expect(latestLink?.textContent).toContain('Read the latest bulletin');

    const archiveLink = container.querySelector<HTMLAnchorElement>('a[href="/newsletters"]');
    expect(archiveLink?.textContent).toContain('All bulletins');
  });

  it('keeps the open prompt when the description has no visible text', () => {
    render({ ...bulletin, description: '\u200B' });

    expect(container.textContent).toContain('Open the issue for the complete bulletin.');
    expect(container.querySelector('[data-testid="newsletter-summary"]')?.textContent).toBe(
      'Open the issue for the complete bulletin.'
    );
  });

  it('says summary when the featured bulletin has no full issue', () => {
    render({ ...bulletin, body: '<p></p>', pdf_url: null, archive_url: null });

    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Issue summary'
    );
    expect(container.textContent).toContain('Read the latest summary');
  });

  it('uses the shared reader file rule for the callout status and CTA', () => {
    render({ ...bulletin, body: '<p></p>', pdf_url: '   ', archive_url: '\n\t' });
    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Issue summary'
    );
    expect(container.textContent).toContain('Read the latest summary');

    render({
      ...bulletin,
      body: '<p></p>',
      pdf_url: '  https://example.org/issue.pdf  ',
      archive_url: null,
    });
    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Full issue'
    );
    expect(container.textContent).toContain('Read the latest bulletin');

    render({
      ...bulletin,
      body: '<p></p>',
      pdf_url: null,
      archive_url: '  https://example.org/archive  ',
    });
    expect(container.querySelector('[data-testid="newsletter-issue-status"]')?.textContent).toBe(
      'Full issue'
    );
  });

  it('keeps the archive description before any bulletin exists', () => {
    render(null);

    expect(container.textContent).toContain('Bulletins & news blasts');
    expect(container.textContent).toContain(
      'Monthly bulletins and the legacy newsletter PDFs have a dedicated archive'
    );
    expect(container.querySelector('a[href="/newsletters"]')?.textContent).toContain(
      'Read newsletters & bulletins'
    );
    expect(container.querySelector('[data-testid="newsletter-issue-status"]')).toBeNull();
  });
});
