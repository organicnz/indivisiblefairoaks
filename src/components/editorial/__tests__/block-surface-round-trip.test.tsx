// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  parseNewsletterDraft,
  savedNewsletterDraft,
  validateNewsletterDraft,
} from '@/components/admin/news/newsletter-editor-model';
import { canonicalDocumentHtml } from '@/components/editor';
import { EditorialBody } from '@/components/editorial/EditorialBody';
import { NewsletterIssueBody } from '@/components/newsletters/NewsletterIssueBody';
import {
  type Block,
  type ContentBlock,
  createContentBlock,
  parseHtml,
  serializeBlocks,
} from '@/lib/blocks';
import { editorialBodyPlainText, editorialBodyToEditorHtml } from '@/lib/editorial-body';
import { sanitizeWPContent } from '@/lib/sanitize';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Block identity is session-scoped and irrelevant to round-trip equality. */
function withoutIds(blocks: Block[]) {
  return blocks.map(({ id: _id, ...rest }) => rest);
}

function authoredDocument(): Block[] {
  const blocks: ContentBlock[] = [];
  for (const type of [
    'paragraph',
    'heading',
    'bulletList',
    'orderedList',
    'quote',
    'callout',
    'code',
    'image',
    'divider',
    'table',
    'button',
  ] as const) {
    const block = createContentBlock(type);
    blocks.push(
      block.type === 'image'
        ? {
            ...block,
            src: 'https://example.org/rally.jpg',
            alt: 'Rally at the park',
            caption: 'Spring rally',
            width: 1200,
            height: 800,
          }
        : block
    );
  }
  blocks.push({
    id: 'raw',
    type: 'unsupported',
    html: '<div class="legacy-note">Archived note</div>',
  });
  return blocks;
}

const NEWSLETTER_DRAFT = {
  title: 'Fall Bulletin',
  slug: 'fall-bulletin',
  dateLabel: 'October 2026',
  description: 'A short archive summary.',
  topics: ['Election Defense'],
  sortOrder: 10,
  publishedAt: '',
  pdfUrl: '',
  archiveUrl: '',
};

describe('the three authored surfaces save and render the same document', () => {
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

  const blocks = authoredDocument();
  const saved = serializeBlocks(blocks);

  it.each(['Blog post', 'News post'] as const)(
    '%s saves, reopens and renders without losing a block',
    async () => {
      // The blog and the news feed deliberately share one `post` row and one
      // editor; both names are checked because both surfaces read that row.
      expect(sanitizeWPContent(saved)).toBe(saved);
      expect(canonicalDocumentHtml(saved)).toBe(saved);
      expect(withoutIds(parseHtml(editorialBodyToEditorHtml(saved)))).toEqual(withoutIds(blocks));

      await act(async () => {
        root.render(<EditorialBody body={saved} />);
      });
      const surface = container.querySelector('.cw');
      expect(surface).not.toBeNull();
      expect(surface?.querySelector('h2')?.textContent).toContain('New Section Heading');
      expect(surface?.querySelectorAll('ul li')).toHaveLength(2);
      expect(surface?.querySelectorAll('ol li')).toHaveLength(2);
      expect(surface?.querySelector('blockquote')).not.toBeNull();
      expect(surface?.querySelector('.cw-callout')).not.toBeNull();
      expect(surface?.querySelector('pre code')?.textContent).toContain('inline code block');
      expect(surface?.querySelector('figure img')?.getAttribute('src')).toBe(
        'https://example.org/rally.jpg'
      );
      expect(surface?.querySelector('hr')).not.toBeNull();
      expect(surface?.querySelectorAll('table td')).toHaveLength(4);
      expect(surface?.querySelector('a[href="/take-action"]')?.textContent).toBe('Take Action');
      expect(surface?.textContent).toContain('Archived note');
    }
  );

  it('the newsletter saves, reopens and renders the same full issue', async () => {
    expect(
      validateNewsletterDraft({ ...NEWSLETTER_DRAFT, body: saved }, NEWSLETTER_DRAFT.topics, null)
    ).toBeNull();
    const payload = parseNewsletterDraft(
      { ...NEWSLETTER_DRAFT, body: saved },
      NEWSLETTER_DRAFT.topics,
      null
    );
    expect(payload.body).toBe(saved);
    expect(savedNewsletterDraft({ ...NEWSLETTER_DRAFT, body: saved }, payload).body).toBe(saved);
    expect(withoutIds(parseHtml(editorialBodyToEditorHtml(payload.body)))).toEqual(
      withoutIds(blocks)
    );

    const email = editorialBodyPlainText(saved);
    expect(email).toContain('Take Action (/take-action)');
    expect(email).toContain('Archived note');
    expect(email).not.toContain('<p>');

    await act(async () => {
      root.render(
        <NewsletterIssueBody description={NEWSLETTER_DRAFT.description} body={payload.body} />
      );
    });
    const issue = container.querySelector('[data-testid="newsletter-issue-body"]');
    expect(issue).not.toBeNull();
    expect(issue?.querySelector('.cw h2')?.textContent).toContain('New Section Heading');
    expect(issue?.querySelectorAll('ul li')).toHaveLength(2);
    expect(issue?.querySelectorAll('ol li')).toHaveLength(2);
    expect(issue?.querySelector('blockquote')).not.toBeNull();
    expect(issue?.querySelector('.cw-callout')).not.toBeNull();
    expect(issue?.querySelector('pre code')?.textContent).toContain('inline code block');
    expect(issue?.querySelector('figure img')?.getAttribute('src')).toBe(
      'https://example.org/rally.jpg'
    );
    expect(issue?.querySelector('hr')).not.toBeNull();
    expect(issue?.querySelectorAll('table td')).toHaveLength(4);
    expect(issue?.querySelector('a[href="/take-action"]')?.textContent).toBe('Take Action');
    expect(issue?.textContent).toContain('Archived note');
  });
});
