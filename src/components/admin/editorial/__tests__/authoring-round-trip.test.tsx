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
import { type Block, parseHtml, serializeBlocks } from '@/lib/blocks';
import { editorialBodyPlainText, editorialBodyToEditorHtml } from '@/lib/editorial-body';
import { sanitizeWPContent } from '@/lib/sanitize';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Block identity is session-scoped and irrelevant to round-trip equality. */
function withoutIds(blocks: Block[]) {
  return blocks.map(({ id: _id, ...rest }) => rest);
}

/**
 * One document, built from the leaf modules pages, posts and bulletins share.
 *
 * Every type is present, because the failure this covers is never "paragraphs
 * stopped working": it is one surface agreeing with the editor while another
 * quietly drops a block — an image losing its dimensions, a table losing a
 * column, a button losing its link in the email.
 */
function authoredDocument(): Block[] {
  return [
    { id: 'h', type: 'heading', level: 2, html: 'Neighborhood meeting' },
    { id: 'p', type: 'paragraph', html: 'We meet on <strong>Tuesday</strong> at the library.' },
    { id: 'ul', type: 'bulletList', items: ['Bring a neighbor', 'Sign the petition'] },
    { id: 'ol', type: 'orderedList', items: ['Check in', 'Take a seat'] },
    { id: 'q', type: 'quote', html: 'Democracy is a practice.' },
    { id: 'c', type: 'callout', tone: 'action', html: 'Doors open at 6:30 pm.' },
    { id: 'code', type: 'code', text: 'const ok = a < b;' },
    {
      id: 'img',
      type: 'image',
      src: 'https://example.org/rally.jpg',
      alt: 'Rally at the park',
      caption: 'Spring rally',
      width: 1200,
      height: 800,
    },
    { id: 'hr', type: 'divider' },
    { id: 'table', type: 'table', head: ['Office', 'Phone'], rows: [['Bera', '555-0100']] },
    { id: 'btn', type: 'button', label: 'RSVP', href: '/events' },
    // The pass-through leaf: markup the editor does not model is preserved
    // verbatim, so a migration or a paste never loses content it cannot edit.
    {
      id: 'raw',
      type: 'unsupported',
      html: '<div class="legacy-note">Archived note</div>',
    },
  ];
}

/**
 * The save-and-reopen chain every authoring surface runs, end to end.
 *
 * A post and a news item are `content` rows: the editor's `getHtml()` calls
 * `serializeBlocks`, `saveContent` stores that string, and the reader sanitizes
 * it in `ContentSurface`. A bulletin stores the same string through
 * `newsletterInputSchema`, renders it through the same `EditorialBody`, and
 * reduces it to plain text for the broadcast email. Each step is a production
 * function — nothing here re-implements the save shape — so a test that passes
 * is a statement about the shipped document, not about a copy of it.
 */
describe('the shared authoring document', () => {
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

  it('round-trips one document through the post/news save, the bulletin save, the email and the reader', async () => {
    const blocks = authoredDocument();
    const saved = serializeBlocks(blocks);

    // The stored body is already the sanitizer's fixed point: rendering it does
    // not rewrite it, so the preview and the public page show one document.
    expect(sanitizeWPContent(saved)).toBe(saved);

    // Reopening in the shared editor produces the same blocks, and saving
    // without an edit produces the same bytes. This is the editor's own
    // canonicalizer, not a test-local parse.
    const reopened = parseHtml(editorialBodyToEditorHtml(saved));
    expect(withoutIds(reopened)).toEqual(withoutIds(blocks));
    expect(canonicalDocumentHtml(saved)).toBe(saved);

    // A bulletin stores that body through its own contract. The validation
    // step reads the same schema the server action reads.
    const draft = {
      title: 'Fall Bulletin',
      slug: 'fall-bulletin',
      dateLabel: 'October 2026',
      description: 'A summary for the archive card, kept short.',
      body: saved,
      pdfUrl: '',
      archiveUrl: '',
      topics: ['Election Defense'],
      sortOrder: 10,
      publishedAt: '',
    };
    expect(validateNewsletterDraft(draft, draft.topics, null)).toBeNull();
    const payload = parseNewsletterDraft(draft, draft.topics, null);
    expect(payload.body).toBe(saved);
    // The stored baseline the modal adopts keeps the body it just wrote.
    expect(savedNewsletterDraft(draft, payload).body).toBe(saved);
    // And the next open parses the same blocks.
    expect(withoutIds(parseHtml(editorialBodyToEditorHtml(payload.body)))).toEqual(
      withoutIds(blocks)
    );

    // The email is plain text, and a button that lost its destination would be
    // a label the reader cannot follow.
    const email = editorialBodyPlainText(saved);
    for (const text of [
      'Neighborhood meeting',
      'Bring a neighbor',
      'Sign the petition',
      'Take a seat',
      'Democracy is a practice.',
      'Doors open at 6:30 pm.',
      'const ok = a < b;',
      'Spring rally',
      'Bera',
      '555-0100',
      'RSVP (/events)',
      'Archived note',
    ]) {
      expect(email).toContain(text);
    }
    expect(email).not.toContain('<p>');

    // The reader both content routes and the bulletin issue share. Rendering it
    // is the last step: the stored document must still be there after the
    // sanitizer and the DOM.
    await act(async () => {
      root.render(<EditorialBody body={saved} />);
    });
    const surface = container.querySelector('.cw');
    expect(surface).not.toBeNull();
    expect(surface?.querySelector('h2')?.textContent).toBe('Neighborhood meeting');
    expect(surface?.querySelector('p strong')?.textContent).toBe('Tuesday');
    expect([...(surface?.querySelectorAll('ul li') ?? [])].map((li) => li.textContent)).toEqual([
      'Bring a neighbor',
      'Sign the petition',
    ]);
    expect([...(surface?.querySelectorAll('ol li') ?? [])].map((li) => li.textContent)).toEqual([
      'Check in',
      'Take a seat',
    ]);
    expect(surface?.querySelector('blockquote')?.textContent).toContain('Democracy is a practice.');
    const callout = surface?.querySelector('.cw-callout--action');
    expect(callout?.textContent).toContain('Doors open at 6:30 pm.');
    expect(surface?.textContent).toContain('Archived note');
    expect(surface?.querySelector('pre code')?.textContent).toBe('const ok = a < b;');
    const image = surface?.querySelector('figure img');
    expect(image?.getAttribute('src')).toBe('https://example.org/rally.jpg');
    expect(image?.getAttribute('alt')).toBe('Rally at the park');
    expect(image?.getAttribute('width')).toBe('1200');
    expect(image?.getAttribute('height')).toBe('800');
    expect(surface?.querySelector('figcaption')?.textContent).toBe('Spring rally');
    expect(surface?.querySelector('hr')).not.toBeNull();
    expect([...(surface?.querySelectorAll('table td') ?? [])].map((td) => td.textContent)).toEqual([
      'Bera',
      '555-0100',
    ]);
    const cta = surface?.querySelector('a[href="/events"]');
    expect(cta?.textContent).toBe('RSVP');
  });
});
