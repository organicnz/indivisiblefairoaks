// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterReaderFields } from '@/components/admin/news/NewsletterReaderFields';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('NewsletterReaderFields', () => {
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

  it('opens the full issue in the shared block editor', async () => {
    await act(async () => {
      root.render(
        <NewsletterReaderFields
          body="<h2>This month</h2><p>Join the action.</p>"
          pdfUrl=""
          archiveUrl=""
          onBodyChange={vi.fn()}
          onPdfUrlChange={vi.fn()}
          onArchiveUrlChange={vi.fn()}
        />
      );
    });

    const list = container.querySelector('ul[aria-label="Full issue content blocks"]');
    expect(list).not.toBeNull();
    expect(list?.textContent).toContain('This month');
    expect(list?.textContent).toContain('Join the action.');
    expect(container.textContent).toContain('Full issue');
    expect(container.textContent).toContain('5 words · 1 min read');
    expect(container.querySelector('label[for="civic-news-body"]')).toBeNull();
  });

  it('keeps a legacy plain-text issue editable', async () => {
    await act(async () => {
      root.render(
        <NewsletterReaderFields
          body={'First paragraph.\n\nSecond paragraph.'}
          pdfUrl=""
          archiveUrl=""
          onBodyChange={vi.fn()}
          onPdfUrlChange={vi.fn()}
          onArchiveUrlChange={vi.fn()}
        />
      );
    });

    const list = container.querySelector('ul[aria-label="Full issue content blocks"]');
    const paragraphs = list?.querySelectorAll('li[data-block-type="paragraph"]') ?? [];
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.textContent).toContain('First paragraph.');
    expect(paragraphs[1]?.textContent).toContain('Second paragraph.');
  });

  it('warns before a save that would exceed the server limit', async () => {
    await act(async () => {
      root.render(
        <NewsletterReaderFields
          body={'x'.repeat(NEWSLETTER_LIMITS.body + 1)}
          pdfUrl=""
          archiveUrl=""
          onBodyChange={vi.fn()}
          onPdfUrlChange={vi.fn()}
          onArchiveUrlChange={vi.fn()}
        />
      );
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(`The limit is ${NEWSLETTER_LIMITS.body}`);
  });
});
