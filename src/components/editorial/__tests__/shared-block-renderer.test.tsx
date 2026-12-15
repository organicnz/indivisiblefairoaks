// @vitest-environment jsdom-same-realm
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentReader } from '@/components/content/ContentReader';
import { NewsletterIssueBody } from '@/components/newsletters/NewsletterIssueBody';
import {
  type Block,
  createContentBlock,
  createRowBlock,
  type InsertableBlockType,
  serializeBlocks,
} from '@/lib/blocks';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const DATA_POINTS = {
  'content.published_prefix': 'Published',
  'content.back_home': 'Back to Home',
};

function blockOf(type: InsertableBlockType, patch: Record<string, unknown> = {}): Block {
  return { ...createContentBlock(type), ...patch } as Block;
}

function authoredBody(): string {
  const blocks: Block[] = [
    blockOf('heading', { level: 2, html: 'This month' }),
    blockOf('paragraph', {
      html: 'Join <strong>the action</strong> or read <a href="/events">the events page</a>.',
    }),
    blockOf('bulletList', { items: ['One', 'Two'] }),
    blockOf('orderedList', { items: ['First', 'Second'] }),
    blockOf('quote', { html: 'A constituent quote.' }),
    blockOf('callout', { tone: 'info', html: 'Callout <a href="/news">news</a>' }),
    blockOf('code', { text: 'const ready = true;' }),
    blockOf('image', {
      src: 'https://example.org/rally.jpg',
      alt: 'Rally at the park',
      caption: 'Spring rally',
      width: 1200,
      height: 800,
    }),
    blockOf('divider'),
    blockOf('table', {
      head: ['Name', 'Role'],
      rows: [['Erin', 'Lead']],
    }),
    blockOf('button', { label: 'Take Action', href: '/take-action' }),
  ];
  const row = createRowBlock('row', 2);
  const left = createContentBlock('paragraph', { id: 'row-left' });
  if (left.type === 'paragraph') {
    left.html = 'Left column';
    row.columns[0].blocks.push(left);
  }
  blocks.push(row);
  return serializeBlocks(blocks);
}

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('one shared block renderer across blog, news and newsletter preview', () => {
  let container: HTMLDivElement;
  let root: Root;
  const body = authoredBody();

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function render(node: ReactNode): HTMLElement | null {
    act(() => root.render(node));
    return container.querySelector<HTMLElement>('.cw');
  }

  it('emits identical block markup through each content reader', () => {
    const blog = render(
      <ContentReader
        title="Blog post"
        createdAt="2026-12-01T00:00:00.000Z"
        dataPoints={DATA_POINTS}
        body={body}
        isArticle
      />
    );
    expect(blog).not.toBeNull();
    const blogMarkup = blog?.innerHTML ?? '';

    const news = render(
      <ContentReader
        title="News item"
        createdAt="2026-12-01T00:00:00.000Z"
        dataPoints={DATA_POINTS}
        body={body}
        isArticle
      />
    );
    expect(news?.innerHTML).toBe(blogMarkup);

    render(
      <NewsletterIssueBody
        variant="preview"
        description="The short archive summary."
        body={body}
        issue={newsletterIssuePresentation({ body })}
      />
    );
    const preview = container.querySelector<HTMLElement>(
      '[data-testid="newsletter-issue-body"] .cw'
    );
    expect(preview?.innerHTML).toBe(blogMarkup);

    for (const surface of [blog, news, preview]) {
      expect(surface?.querySelector('h2')?.textContent).toBe('This month');
      expect(surface?.querySelector('blockquote')?.textContent).toContain('A constituent quote.');
      expect(surface?.querySelector('figure img')?.getAttribute('src')).toBe(
        'https://example.org/rally.jpg'
      );
      expect(surface?.querySelector('table td')?.textContent).toBe('Erin');
      expect(surface?.querySelector('a[href="/take-action"]')?.textContent).toBe('Take Action');
      expect(surface?.querySelector('.cw-row')?.textContent).toContain('Left column');
    }
  });
});
