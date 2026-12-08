'use client';

// @vitest-environment jsdom-same-realm
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canonicalDocumentHtml, Editor, type EditorDocumentHandle } from '@/components/editor';
import { type Block, blockText, serializeBlocks } from '@/lib/blocks';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Editor.Document', () => {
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

  it('parses the initial document and owns the block composition', () => {
    act(() => {
      root.render(
        <Editor.Document initialHtml="<p>One</p><h2>Two</h2>" onChange={vi.fn()}>
          {({ blocks }) => (
            <ol>
              {blocks.map((block) => (
                <li key={block.id} data-block-type={block.type}>
                  {blockText(block)}
                </li>
              ))}
            </ol>
          )}
        </Editor.Document>
      );
    });

    const items = Array.from(container.querySelectorAll('li'));
    expect(items.map((item) => item.textContent)).toEqual(['One', 'Two']);
    expect(items.map((item) => item.getAttribute('data-block-type'))).toEqual([
      'paragraph',
      'heading',
    ]);
  });

  it('commits reordering as one serialized document change with its undo intent', () => {
    const onChange = vi.fn();
    act(() => {
      root.render(
        <Editor.Document initialHtml="<p>One</p><h2>Two</h2>" onChange={onChange}>
          {({ blocks, update }) => (
            <>
              <button type="button" onClick={() => update([...blocks].reverse(), 'move:document')}>
                reverse
              </button>
              <ol>
                {blocks.map((block) => (
                  <li key={block.id}>{blockText(block)}</li>
                ))}
              </ol>
            </>
          )}
        </Editor.Document>
      );
    });

    act(() => {
      container.querySelector('button')?.click();
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const change = onChange.mock.calls[0][0] as {
      blocks: Block[];
      html: string;
      intent: string | null;
    };
    expect(change.blocks.map(blockText)).toEqual(['Two', 'One']);
    expect(change.html).toBe(serializeBlocks(change.blocks));
    expect(change.intent).toBe('move:document');

    // Calling onChange with the right payload is not enough: the document must
    // also commit the next list to its own state and re-render the surface.
    expect(Array.from(container.querySelectorAll('li')).map((item) => item.textContent)).toEqual([
      'Two',
      'One',
    ]);
  });

  it('replaces a document from outside the editing surface without emitting an edit', () => {
    const ref = createRef<EditorDocumentHandle>();
    const onChange = vi.fn();
    act(() => {
      root.render(
        <Editor.Document ref={ref} initialHtml="<p></p>" onChange={onChange}>
          {({ blocks }) => <span data-testid="count">{blocks.length}</span>}
        </Editor.Document>
      );
    });

    expect(ref.current?.isTransient()).toBe(true);
    expect(ref.current?.getHtml()).toBe('<p></p>');

    let canonical = '';
    act(() => {
      canonical = ref.current?.replaceHtml('<h2>New heading</h2><p>Body copy</p>') ?? '';
    });

    expect(canonical).toBe(canonicalDocumentHtml('<h2>New heading</h2><p>Body copy</p>'));
    expect(ref.current?.getHtml()).toBe(canonical);
    expect(ref.current?.getBlocks().map(blockText)).toEqual(['New heading', 'Body copy']);
    expect(ref.current?.isTransient()).toBe(false);
    expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('2');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps the persisted shape canonical for an empty document', () => {
    const ref = createRef<EditorDocumentHandle>();
    act(() => {
      root.render(
        <Editor.Document ref={ref} initialHtml="" onChange={vi.fn()}>
          {() => null}
        </Editor.Document>
      );
    });

    expect(ref.current?.getHtml()).toBe('<p></p>');
    expect(ref.current?.isTransient()).toBe(true);
  });
});
