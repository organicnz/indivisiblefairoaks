// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicNewsletterEditorModal } from '@/components/admin/civic/CivicNewsletterEditorModal';
import { ContentEditor } from '@/components/admin/content/ContentEditor';
import { EditorialBody } from '@/components/editorial/EditorialBody';
import { NewsletterIssueBody } from '@/components/newsletters/NewsletterIssueBody';
import {
  type Block,
  createContentBlock,
  createRowBlock,
  parseHtml,
  serializeBlocks,
} from '@/lib/blocks';
import { CONTENT_TYPE_MODULES, contentTypeModule } from '@/lib/content-types';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';

const saveContent = vi.hoisted(() => vi.fn());
const setContentStatus = vi.hoisted(() => vi.fn());
const deleteContent = vi.hoisted(() => vi.fn());
const duplicateContent = vi.hoisted(() => vi.fn());
const getContentRevisions = vi.hoisted(() => vi.fn());
const restoreContentRevision = vi.hoisted(() => vi.fn());
const uploadContentImage = vi.hoisted(() => vi.fn());
const deleteContentImage = vi.hoisted(() => vi.fn());
const saveCivicNewsletter = vi.hoisted(() => vi.fn());
const sendCivicNewsletterTest = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('@/lib/actions/content', () => ({
  saveContent,
  setContentStatus,
  deleteContent,
  duplicateContent,
  getContentRevisions,
  restoreContentRevision,
  uploadContentImage,
  deleteContentImage,
}));
vi.mock('@/lib/actions/civic', () => ({ saveCivicNewsletter }));
vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({ sendCivicNewsletterTest }));
vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), push: vi.fn() }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function authoredDocument(): Block[] {
  const blocks: Block[] = [];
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
        : block.type === 'callout'
          ? {
              ...block,
              html: 'Callout <strong>Alert</strong> with <mark>urgent</mark> <a href="/news">news</a>',
            }
          : block
    );
  }
  blocks.push({
    id: 'raw',
    type: 'unsupported',
    html: '<div class="legacy-note">Archived note</div>',
  });
  const row = createRowBlock('row-1', 2);
  const child = createContentBlock('paragraph', { id: 'row-child' });
  if (child.type !== 'paragraph') throw new Error('expected a paragraph starter');
  child.html = 'Column copy';
  row.columns[0].blocks.push(child);
  blocks.push(row);
  return blocks;
}

const BLOCKS = authoredDocument();
const INITIAL_BODY = serializeBlocks(BLOCKS);
const NEWSLETTER = {
  slug: 'fall-bulletin',
  title: 'Fall Bulletin',
  date_label: 'October 2026',
  description: 'A short archive summary.',
  body: INITIAL_BODY,
  pdf_url: '',
  archive_url: '',
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-10-01T00:00:00.000Z',
};

function expectAllBlocksRendered(root: ParentNode) {
  expect(root.querySelector('.cw h2')?.textContent).toContain('New Section Heading');
  expect(root.querySelectorAll('ul li')).toHaveLength(2);
  expect(root.querySelectorAll('ol li')).toHaveLength(2);
  expect(root.querySelector('blockquote')?.textContent?.trim().length).toBeGreaterThan(0);
  const callout = root.querySelector('.cw-callout');
  expect(callout?.textContent?.trim().length).toBeGreaterThan(0);
  expect(callout?.querySelector('strong')?.textContent).toBe('Alert');
  expect(callout?.querySelector('mark')?.textContent).toBe('urgent');
  expect(callout?.querySelector('a[href="/news"]')?.textContent).toBe('news');
  expect(root.querySelector('pre code')?.textContent).toContain('inline code block');
  expect(root.querySelector('figure img')?.getAttribute('src')).toBe(
    'https://example.org/rally.jpg'
  );
  expect(root.querySelector('figure img')?.getAttribute('alt')).toBe('Rally at the park');
  expect(root.querySelector('figcaption')?.textContent).toContain('Spring rally');
  expect(root.querySelector('hr')).not.toBeNull();
  expect(root.querySelectorAll('table td')).toHaveLength(4);
  expect(root.querySelector('table')?.textContent?.trim().length).toBeGreaterThan(0);
  expect(root.querySelector('a[href="/take-action"]')?.textContent).toBe('Take Action');
  expect(root.querySelector('.cw-row')).not.toBeNull();
  expect(root.querySelector('.cw-row')?.textContent).toContain('Column copy');
  expect(root.textContent).toContain('Archived note');
}

function withoutIds(blocks: Block[]): unknown[] {
  return blocks.map((block) => {
    if (block.type === 'row') {
      return {
        ...block,
        id: undefined,
        columns: block.columns.map((column) => ({
          ...column,
          id: undefined,
          blocks: withoutIds(column.blocks),
        })),
      };
    }
    return { ...block, id: undefined };
  });
}

function expectSameDocument(body: string, expectedBody: string) {
  expect(withoutIds(parseHtml(body))).toEqual(withoutIds(parseHtml(expectedBody)));
}

function setEditableText(text: string) {
  const editable = document.querySelector<HTMLElement>('[contenteditable="true"]');
  if (!editable) throw new Error('the shared block editor did not render an editable');
  act(() => {
    editable.innerHTML = text;
    editable.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const EDITED_BODY = serializeBlocks(
  parseHtml(INITIAL_BODY).map((block) =>
    block.type === 'paragraph' && block.html.includes('Add section copy here')
      ? { ...block, html: 'Edited intro copy.' }
      : block
  )
);

async function flushBlockInput() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
}

describe('the three authored surfaces save through their real editors', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    for (const mock of [
      saveContent,
      setContentStatus,
      deleteContent,
      duplicateContent,
      getContentRevisions,
      restoreContentRevision,
      uploadContentImage,
      deleteContentImage,
      saveCivicNewsletter,
      sendCivicNewsletterTest,
    ]) {
      mock.mockReset();
    }
    saveContent.mockResolvedValue({
      success: true,
      data: { id: 7, updatedAt: '2026-12-11T00:00:00.000Z', publishedAt: null },
      status: 'draft',
    });
    saveCivicNewsletter.mockResolvedValue({ success: true, data: NEWSLETTER });
    toast.error.mockReset();
    toast.success.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('blog and news resolve the one shared post module', () => {
    // There is no separate blog route: the blog/news story is one `post` row.
    // Assert the module object, not a title label, so the two names cannot
    // drift into different content behaviour.
    expect(contentTypeModule('post')).toBe(CONTENT_TYPE_MODULES.post);
    expect(contentTypeModule('post').type).toBe('post');
  });

  it('saves every block through the real blog/news post ContentEditor', async () => {
    const postModule = contentTypeModule(CONTENT_TYPE_MODULES.post.type);

    await act(async () => {
      root.render(
        <ContentEditor
          initial={{
            id: 7,
            slug: 'shared-post',
            title: 'Shared post',
            body: INITIAL_BODY,
            excerpt: '',
            type: postModule.type,
            status: 'draft',
            featuredImage: '',
            publishedAt: null,
          }}
          siteHost="indivisiblefairoaks.org"
        />
      );
    });

    // The real post editor must state the post surface, not inherit the page
    // default. This marker is the proof that the production wiring ran.
    expect(container.querySelector('[data-block-surface="post"]')).not.toBeNull();

    setEditableText('Edited intro copy.');
    await flushBlockInput();

    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Save'
    ) as HTMLButtonElement | undefined;
    expect(save).toBeDefined();

    await act(async () => {
      save?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    const payload = saveContent.mock.calls[0]?.[0] as { body: string };
    expect(payload.body).toContain('Edited intro copy.');
    expectSameDocument(payload.body, EDITED_BODY);

    await act(async () => {
      root.render(<EditorialBody body={payload.body} />);
    });
    const surface = container.querySelector('.cw');
    expect(surface).not.toBeNull();
    if (surface) expectAllBlocksRendered(surface);
  });

  it('saves every block through the bulletin editor and renders the public issue', async () => {
    await act(async () => {
      root.render(
        <CivicNewsletterEditorModal
          isOpen={true}
          onClose={vi.fn()}
          newsletter={NEWSLETTER}
          onSaved={vi.fn()}
        />
      );
    });

    // A bulletin is its own surface, and it cannot compose. The dialog portals
    // to the body, so the marker is outside the test's own container.
    expect(document.querySelector('[data-block-surface="newsletter"]')).not.toBeNull();

    setEditableText('Edited bulletin intro.');
    await flushBlockInput();

    const form = document.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form?.requestSubmit();
      await Promise.resolve();
    });

    expect(saveCivicNewsletter).toHaveBeenCalledTimes(1);
    const payload = saveCivicNewsletter.mock.calls[0]?.[0] as { body: string };
    expect(payload.body).toContain('Edited bulletin intro.');
    expectSameDocument(
      payload.body,
      serializeBlocks(
        parseHtml(INITIAL_BODY).map((block) =>
          block.type === 'paragraph' && block.html.includes('Add section copy here')
            ? { ...block, html: 'Edited bulletin intro.' }
            : block
        )
      )
    );

    await act(async () => {
      root.render(
        <NewsletterIssueBody
          issue={newsletterIssuePresentation({ body: payload.body })}
          description={NEWSLETTER.description}
          body={payload.body}
        />
      );
    });
    const issue = document.querySelector('[data-testid="newsletter-issue-body"]');
    expect(issue).not.toBeNull();
    if (issue) expectAllBlocksRendered(issue);
  });

  it('reloads every saved block in the bulletin editor without losing a type', async () => {
    const renderModal = (newsletter: typeof NEWSLETTER) => (
      <CivicNewsletterEditorModal
        isOpen={true}
        onClose={vi.fn()}
        newsletter={newsletter}
        onSaved={vi.fn()}
      />
    );
    const issueList = () =>
      document.querySelector<HTMLElement>('ul[aria-label="Full issue content blocks"]');
    const blockTypes = () =>
      [...(issueList()?.querySelectorAll<HTMLElement>('li[data-block-type]') ?? [])].map((item) =>
        item.getAttribute('data-block-type')
      );

    await act(async () => {
      root.render(renderModal(NEWSLETTER));
    });
    expect(issueList()).not.toBeNull();
    setEditableText('Edited bulletin intro.');
    await flushBlockInput();

    const form = document.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form?.requestSubmit();
      await Promise.resolve();
    });
    expect(saveCivicNewsletter).toHaveBeenCalledTimes(1);
    const firstPayload = saveCivicNewsletter.mock.calls[0]?.[0] as { body: string };
    const expectedTypes = parseHtml(INITIAL_BODY).map((block) => block.type);
    expect(blockTypes()).toEqual(expectedTypes);

    // Close the dialog and reopen the stored row, as a page reload would.
    act(() => root.unmount());
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(renderModal({ ...NEWSLETTER, body: firstPayload.body }));
    });

    expect(blockTypes()).toEqual(expectedTypes);
    expect(issueList()?.textContent).toContain('New Section Heading');
    expect(issueList()?.textContent).toContain('Callout Alert');
    expect(issueList()?.textContent).toContain('Column copy');
    expect(issueList()?.textContent).toContain('<div class="legacy-note">Archived note</div>');
    const controlValues = [...(issueList()?.querySelectorAll<HTMLInputElement>('input') ?? [])].map(
      (input) => input.value
    );
    expect(controlValues).toContain('Spring rally');
    expect(controlValues).toContain('Take Action');

    setEditableText('Reloaded bulletin intro.');
    await flushBlockInput();
    await act(async () => {
      document.querySelector('form')?.requestSubmit();
      await Promise.resolve();
    });
    expect(saveCivicNewsletter).toHaveBeenCalledTimes(2);
    const secondPayload = saveCivicNewsletter.mock.calls[1]?.[0] as { body: string };
    expect(secondPayload.body).toContain('Reloaded bulletin intro.');
    expectSameDocument(
      secondPayload.body,
      serializeBlocks(
        parseHtml(firstPayload.body).map((block) =>
          block.type === 'paragraph' && block.html.includes('Edited bulletin intro.')
            ? { ...block, html: 'Reloaded bulletin intro.' }
            : block
        )
      )
    );
  });
});
