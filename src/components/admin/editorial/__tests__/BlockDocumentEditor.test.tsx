// @vitest-environment jsdom-same-realm
'use client';

import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor';
import type { EditorDocumentHandle } from '@/components/editor';
import { createContentBlock, createRowBlock, serializeBlocks } from '@/lib/blocks';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('BlockDocumentEditor', () => {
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

  it('renders the shared block surface with a caller-owned accessible name', async () => {
    await act(async () => {
      root.render(
        <BlockDocumentEditor
          ariaLabel="Full issue content blocks"
          ariaDescribedBy="issue-help"
          initialHtml="<h2>This month</h2><p>Body copy.</p>"
          onChange={vi.fn()}
          surface="newsletter"
        />
      );
    });

    const list = container.querySelector('ul[aria-label="Full issue content blocks"]');
    expect(list).not.toBeNull();
    expect(list?.getAttribute('aria-describedby')).toBe('issue-help');
    expect(list?.textContent).toContain('This month');
    expect(list?.textContent).toContain('Body copy.');
    // The surface travels with the document, so a test or an e2e can see which
    // composition the editor actually used.
    expect(container.querySelector('[data-block-surface="newsletter"]')).not.toBeNull();
    // The deploy check greps the built client bundle for this exact marker.
    expect(
      container.querySelector('[data-shared-block-editor="shared-block-document-editor"]')
    ).not.toBeNull();
  });

  it('serializes an edit through the document boundary', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <BlockDocumentEditor initialHtml="<p>Before.</p>" onChange={onChange} surface="page" />
      );
    });

    const editable = container.querySelector<HTMLElement>('[contenteditable="true"]');
    if (!editable) throw new Error('block editor did not render an editable');

    await act(async () => {
      editable.innerHTML = 'After.';
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 180));
    });

    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls.at(-1)?.[0].html).toContain('After.');
  });

  it('replaces the document from an external snapshot', async () => {
    const ref = createRef<EditorDocumentHandle>();

    await act(async () => {
      root.render(
        <BlockDocumentEditor
          documentRef={ref}
          initialHtml="<p>Before.</p>"
          onChange={vi.fn()}
          surface="page"
        />
      );
    });

    await act(async () => {
      ref.current?.replaceHtml('<h2>Restored</h2><p>Snapshot.</p>');
    });

    expect(container.textContent).toContain('Restored');
    expect(container.textContent).toContain('Snapshot.');
    expect(ref.current?.getHtml()).toContain('Restored</h2>');
  });

  it('offers the composer only on a surface that can compose', async () => {
    const row = createRowBlock('row-1', 2);
    const child = createContentBlock('paragraph', { id: 'child-1' });
    if (child.type !== 'paragraph') throw new Error('expected a paragraph starter');
    child.html = 'Column copy';
    row.columns[0].blocks.push(child);
    const html = serializeBlocks([row]);

    await act(async () => {
      root.render(
        <BlockDocumentEditor
          composeHref="/compose/7"
          initialHtml={html}
          onChange={vi.fn()}
          surface="page"
        />
      );
    });
    expect(container.querySelector('a[href="/compose/7"]')?.textContent).toContain(
      'Edit in Composer'
    );
    expect(container.querySelector('button[aria-label^="Edit row"]')).not.toBeNull();

    // A bulletin gets the same blocks but no composer, so a stale link on the
    // row must not reach the editor.
    act(() => root.unmount());
    root = createRoot(container);
    await act(async () => {
      root.render(
        <BlockDocumentEditor
          composeHref="/compose/7"
          initialHtml={html}
          onChange={vi.fn()}
          surface="newsletter"
        />
      );
    });
    expect(container.querySelector('a[href="/compose/7"]')).toBeNull();
    // The newsletter surface gets the same row editor, even without a composer.
    expect(container.querySelector('button[aria-label^="Edit row"]')).not.toBeNull();
  });
});
