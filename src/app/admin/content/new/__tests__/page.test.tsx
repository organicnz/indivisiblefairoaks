// @vitest-environment node
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const editorProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));

vi.mock('@/components/admin/content/ContentEditorClient', () => ({
  // A capture, not a render: this test is about the initial document and the
  // page title, both of which the route hands to the editor.
  ContentEditor: (props: Record<string, unknown>) => {
    editorProps.current = props;
    return null;
  },
}));
vi.mock('@/lib/admin-auth', () => ({ requireAdminPage: vi.fn() }));

const { default: AdminContentNewPage, generateMetadata } = await import(
  '@/app/admin/content/new/page'
);

describe('AdminContentNewPage', () => {
  it('names each type from its module instead of calling everything a page', async () => {
    const post = await generateMetadata({ searchParams: Promise.resolve({ type: 'post' }) });
    const event = await generateMetadata({ searchParams: Promise.resolve({ type: 'event' }) });
    const action = await generateMetadata({ searchParams: Promise.resolve({ type: 'action' }) });

    // The noun matches the editor's own copy, not the short badge label.
    expect(action.title).toBe('New Action item — Admin · Indivisible Fair Oaks');

    expect(post.title).toBe('New Post — Admin · Indivisible Fair Oaks');
    expect(event.title).toBe('New Event — Admin · Indivisible Fair Oaks');
    expect(event.description).toBe('Write and publish a new event.');
  });

  it('falls back to the page label for a missing or unknown type', async () => {
    const missing = await generateMetadata({ searchParams: Promise.resolve({}) });
    const unknown = await generateMetadata({
      searchParams: Promise.resolve({ type: 'unexpected' }),
    });

    expect(missing.title).toBe('New Page — Admin · Indivisible Fair Oaks');
    expect(unknown.title).toBe('New Page — Admin · Indivisible Fair Oaks');
  });

  it('starts the requested type as a draft, and defaults an unknown type to a page', async () => {
    // The route returns an element; rendering it is what calls the mocked
    // editor and hands back the document it would have received.
    renderToStaticMarkup(
      (await AdminContentNewPage({
        searchParams: Promise.resolve({ type: 'action' }),
      })) as ReactElement
    );
    expect(editorProps.current?.initial).toMatchObject({ type: 'action', status: 'draft' });

    renderToStaticMarkup(
      (await AdminContentNewPage({
        searchParams: Promise.resolve({ type: 'unexpected' }),
      })) as ReactElement
    );
    expect(editorProps.current?.initial).toMatchObject({ type: 'page', status: 'draft' });
  });
});
