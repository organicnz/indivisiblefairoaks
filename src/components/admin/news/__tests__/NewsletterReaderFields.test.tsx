// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorDocumentField } from '@/components/admin/editorial/EditorDocumentField';
import {
  NewsletterReaderFields,
  newsletterDocumentFieldProps,
} from '@/components/admin/news/NewsletterReaderFields';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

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

  const renderDocumentField = async (body: string) => {
    const props = newsletterDocumentFieldProps({
      body,
      onBodyChange: vi.fn(),
    });
    expect(props.surface).toBe('newsletter');
    await act(async () => {
      root.render(<EditorDocumentField {...props} />);
    });
    return props;
  };

  const fieldRoot = (field: 'pdf' | 'archive') =>
    container.querySelector<HTMLElement>(
      `[data-testid="newsletter-link-field"][data-field="${field}"]`
    );

  const setInputValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const renderReaderFields = async (
    pdfUrl = '',
    archiveUrl = '',
    callbacks: {
      onPdfUrlChange?: (value: string) => void;
      onArchiveUrlChange?: (value: string) => void;
    } = {}
  ) => {
    await act(async () => {
      root.render(
        <NewsletterReaderFields
          documentField={<span data-testid="shared-document-field">Full issue field</span>}
          pdfUrl={pdfUrl}
          archiveUrl={archiveUrl}
          onPdfUrlChange={callbacks.onPdfUrlChange ?? vi.fn()}
          onArchiveUrlChange={callbacks.onArchiveUrlChange ?? vi.fn()}
        />
      );
    });
  };

  it('builds the full issue config for the shared block editor', async () => {
    await renderDocumentField('<h2>This month</h2><p>Join the action.</p>');

    const list = container.querySelector('ul[aria-label="Full issue content blocks"]');
    expect(list).not.toBeNull();
    expect(list?.textContent).toContain('This month');
    expect(list?.textContent).toContain('Join the action.');
    expect(container.textContent).toContain('Full issue');
    expect(container.textContent).toContain('5 words · 1 min read');
    expect(container.querySelector('label[for="civic-news-body"]')).toBeNull();
  });

  it('keeps a legacy plain-text issue editable', async () => {
    await renderDocumentField('First paragraph.\n\nSecond paragraph.');

    const list = container.querySelector('ul[aria-label="Full issue content blocks"]');
    const paragraphs = list?.querySelectorAll('li[data-block-type="paragraph"]') ?? [];
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.textContent).toContain('First paragraph.');
    expect(paragraphs[1]?.textContent).toContain('Second paragraph.');
  });

  it('renders both optional links through the shared field beside the document slot', async () => {
    await renderReaderFields(
      'https://example.org/bulletin.pdf',
      'https://example.org/archive/issue'
    );

    expect(container.querySelector('[data-testid="shared-document-field"]')?.textContent).toBe(
      'Full issue field'
    );
    const fields = container.querySelectorAll<HTMLElement>('[data-testid="newsletter-link-field"]');
    expect(fields).toHaveLength(2);

    const pdf = fieldRoot('pdf');
    const archive = fieldRoot('archive');
    const pdfInput = pdf?.querySelector<HTMLInputElement>('input');
    const archiveInput = archive?.querySelector<HTMLInputElement>('input');

    expect(pdf?.querySelector('label')?.textContent).toBe('PDF link');
    expect(pdfInput?.value).toBe('https://example.org/bulletin.pdf');
    expect(pdfInput?.type).toBe('url');
    expect(pdfInput?.getAttribute('inputmode')).toBe('url');
    expect(pdfInput?.maxLength).toBe(NEWSLETTER_LIMITS.url);
    expect(pdfInput?.placeholder).toBe('https://…/bulletin.pdf');
    expect(pdfInput?.getAttribute('aria-describedby')).toBe('civic-news-pdf-url-help');
    expect(pdf?.querySelector('p')?.textContent).toBe('Optional. A direct, durable PDF address.');

    expect(archive?.querySelector('label')?.textContent).toBe('Archive link');
    expect(archiveInput?.value).toBe('https://example.org/archive/issue');
    expect(archiveInput?.type).toBe('url');
    expect(archiveInput?.getAttribute('inputmode')).toBe('url');
    expect(archiveInput?.maxLength).toBe(NEWSLETTER_LIMITS.url);
    expect(archiveInput?.placeholder).toBe('https://…/archive/issue');
    expect(archiveInput?.getAttribute('aria-describedby')).toBe('civic-news-archive-url-help');
    expect(archive?.querySelector('p')?.textContent).toBe(
      'Optional. An existing campaign or email archive page.'
    );

    // A second unshared copy beside either field would duplicate these.
    expect(container.querySelectorAll('#civic-news-pdf-url')).toHaveLength(1);
    expect(container.querySelectorAll('#civic-news-archive-url')).toHaveLength(1);
    expect(container.textContent?.split('PDF link')).toHaveLength(2);
    expect(container.textContent?.split('Archive link')).toHaveLength(2);
    expect(container.textContent?.split('Optional. A direct, durable PDF address.')).toHaveLength(
      2
    );
    expect(
      container.textContent?.split('Optional. An existing campaign or email archive page.')
    ).toHaveLength(2);
  });

  it('sends each link edit to its own callback', async () => {
    const onPdfUrlChange = vi.fn();
    const onArchiveUrlChange = vi.fn();
    await renderReaderFields('', '', { onPdfUrlChange, onArchiveUrlChange });

    const pdfInput = container.querySelector<HTMLInputElement>('#civic-news-pdf-url');
    const archiveInput = container.querySelector<HTMLInputElement>('#civic-news-archive-url');
    if (!pdfInput || !archiveInput) throw new Error('link fields did not render');

    setInputValue(pdfInput, 'https://example.org/new.pdf');
    setInputValue(archiveInput, 'https://example.org/new-archive');

    expect(onPdfUrlChange).toHaveBeenCalledTimes(1);
    expect(onPdfUrlChange).toHaveBeenCalledWith('https://example.org/new.pdf');
    expect(onArchiveUrlChange).toHaveBeenCalledTimes(1);
    expect(onArchiveUrlChange).toHaveBeenCalledWith('https://example.org/new-archive');
  });

  it('warns before a save that would exceed the server limit', async () => {
    await renderDocumentField('x'.repeat(NEWSLETTER_LIMITS.body + 1));

    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(`The limit is ${NEWSLETTER_LIMITS.body}`);
  });
});
