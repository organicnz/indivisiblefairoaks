// @vitest-environment jsdom-same-realm
'use client';

import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor';
import type { EditorDocumentHandle } from '@/components/editor';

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
        />
      );
    });

    const list = container.querySelector('ul[aria-label="Full issue content blocks"]');
    expect(list).not.toBeNull();
    expect(list?.getAttribute('aria-describedby')).toBe('issue-help');
    expect(list?.textContent).toContain('This month');
    expect(list?.textContent).toContain('Body copy.');
  });

  it('serializes an edit through the document boundary', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(<BlockDocumentEditor initialHtml="<p>Before.</p>" onChange={onChange} />);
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
        <BlockDocumentEditor documentRef={ref} initialHtml="<p>Before.</p>" onChange={vi.fn()} />
      );
    });

    await act(async () => {
      ref.current?.replaceHtml('<h2>Restored</h2><p>Snapshot.</p>');
    });

    expect(container.textContent).toContain('Restored');
    expect(container.textContent).toContain('Snapshot.');
    expect(ref.current?.getHtml()).toContain('Restored</h2>');
  });
});
