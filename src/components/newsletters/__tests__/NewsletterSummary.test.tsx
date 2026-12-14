// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NewsletterSummary } from '@/components/newsletters/NewsletterSummary';
import { LONG_BULLETIN_SUMMARY } from '@/lib/__tests__/fixtures/newsletter-summary';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('NewsletterSummary', () => {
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

  it('renders the shared crop and highlights a search match', async () => {
    await act(async () => {
      root.render(
        <NewsletterSummary variant="card" text={LONG_BULLETIN_SUMMARY} query="rideshare" />
      );
    });

    const summary = container.querySelector('[data-testid="newsletter-card-description"]');
    expect(summary?.textContent).toBe(
      buildNewsletterCardExcerpt(LONG_BULLETIN_SUMMARY, { query: 'rideshare' })
    );
    expect(container.querySelector('mark')?.textContent).toContain('rideshare');
    expect(summary?.className).toContain('break-words');
  });

  it('uses the masthead frame and fallback when the text has no visible crop', async () => {
    await act(async () => {
      root.render(
        <NewsletterSummary
          variant="masthead"
          text={'\u200B'}
          fallback="Open the issue for the complete bulletin."
        />
      );
    });

    const summary = container.querySelector('[data-testid="newsletter-summary"]');
    expect(summary?.textContent).toBe('Open the issue for the complete bulletin.');
    expect(summary?.parentElement?.className).toContain('border-l-2');
    expect(summary?.className).toContain('text-base');
  });

  it('renders nothing when the text and fallback are both blank', async () => {
    await act(async () => {
      root.render(<NewsletterSummary variant="card" text="   " />);
    });

    expect(container.firstElementChild).toBeNull();
  });
});
