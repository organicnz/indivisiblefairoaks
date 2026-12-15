// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WriteToBlockArgs } from '@/components/visual-edit/useBlockWriter';
import {
  type InlineEditCommitApi,
  type InlineEditCommitOptions,
  useInlineEditCommit,
} from '@/components/visual-edit/useInlineEditCommit';
import type { InlineEditSession } from '@/components/visual-edit/visual-edit-types';
import type { Block } from '@/lib/blocks';

const toast = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const paragraph: Block = { id: 'block-1', type: 'paragraph', html: 'Old text' };

function sessionFor(element: HTMLElement): InlineEditSession {
  return {
    element,
    initialHtml: element.innerHTML,
    dataPointKey: null,
    copyRegionId: null,
    blockIndex: 0,
    href: null,
    top: 0,
    left: 0,
  };
}

describe('useInlineEditCommit', () => {
  let container: HTMLDivElement;
  let root: Root;
  let api: InlineEditCommitApi;
  let options: InlineEditCommitOptions;
  let writeToBlock: ReturnType<typeof vi.fn<(args: WriteToBlockArgs) => Promise<boolean>>>;

  beforeEach(() => {
    toast.info.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    writeToBlock = vi.fn<(args: WriteToBlockArgs) => Promise<boolean>>(async () => true);
    options = {
      documentReadRefusal: () => null,
      describeUnsaveableDocument: () => null,
      locate: () => container.querySelector('p'),
      blocksRef: { current: [paragraph] },
      writeToBlock,
      writeToCopyRegion: vi.fn(async () => true),
      router: { refresh: vi.fn() },
      setSavingBackend: vi.fn(),
      inlineSessionRef: { current: null },
      setInlineSession: vi.fn(),
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: InlineEditCommitOptions }) {
    api = useInlineEditCommit(value);
    return null;
  }

  const render = () => {
    act(() => {
      root.render(<Probe value={options} />);
    });
  };

  it('commits a paragraph as the block html and closes the session', async () => {
    container.innerHTML = '<p contenteditable="true" class="visual-inline-active">Old text</p>';
    const element = container.querySelector('p') as HTMLParagraphElement;
    Object.defineProperty(element, 'contentEditable', { value: 'true', writable: true });
    const session = sessionFor(element);
    render();

    element.innerHTML = 'New text';
    await act(async () => {
      await api.commitInlineEdit(session);
    });

    expect(element.hasAttribute('contenteditable')).toBe(false);
    expect(element.classList.contains('visual-inline-active')).toBe(false);
    expect(writeToBlock).toHaveBeenCalledTimes(1);
    const args = writeToBlock.mock.calls[0][0] as WriteToBlockArgs;
    expect(args.blockIndex).toBe(0);
    expect(args.mutate(paragraph)).toEqual({ ...paragraph, html: 'New text' });
    expect(options.setInlineSession).toHaveBeenCalledWith(null);
  });

  it('cancels by restoring the initial markup and leaving no write', () => {
    container.innerHTML = '<p contenteditable="true" class="visual-inline-active">Changed</p>';
    const element = container.querySelector('p') as HTMLParagraphElement;
    Object.defineProperty(element, 'contentEditable', { value: 'true', writable: true });
    const session = sessionFor(element);
    session.initialHtml = 'Original';
    render();

    act(() => {
      api.cancelInlineEdit(session);
    });

    expect(element.innerHTML).toBe('Original');
    expect(element.hasAttribute('contenteditable')).toBe(false);
    expect(element.classList.contains('visual-inline-active')).toBe(false);
    expect(writeToBlock).not.toHaveBeenCalled();
    expect(options.setInlineSession).toHaveBeenCalledWith(null);
    expect(toast.info).toHaveBeenCalledWith('Changes cancelled');
  });

  it('unwraps a quote wrapper paragraph through the shared live-block reader', async () => {
    const quote: Block = { id: 'quote-1', type: 'quote', html: 'Old quote' };
    options.blocksRef.current = [quote];
    options.locate = () => container.querySelector('blockquote');
    render();
    container.innerHTML =
      '<blockquote class="cw-quote" contenteditable="true"><p>New quote</p></blockquote>';
    const element = container.querySelector('blockquote') as HTMLElement;
    const session = sessionFor(element);
    session.initialHtml = '<p>Old quote</p>';

    await act(async () => {
      await api.commitInlineEdit(session);
    });

    const args = writeToBlock.mock.calls[0]?.[0] as WriteToBlockArgs;
    expect(args.mutate(quote)).toEqual({ ...quote, html: 'New quote' });
  });

  it('commits a button label and destination through its action wrapper', async () => {
    const button: Block = {
      id: 'button-1',
      type: 'button',
      label: 'Old label',
      href: '/old',
    };
    options.blocksRef.current = [button];
    options.locate = () => container.querySelector('.cw-action');
    render();
    container.innerHTML =
      '<div class="cw cw-action"><a class="cw-button" href="/old">Old label</a></div>';
    const anchor = container.querySelector('a') as HTMLAnchorElement;
    const session = sessionFor(anchor);
    session.href = anchor.href;

    await act(async () => {
      anchor.textContent = 'New label';
      anchor.setAttribute('href', '/new');
      await api.commitInlineEdit(session);
    });

    const args = writeToBlock.mock.calls[0]?.[0] as WriteToBlockArgs;
    expect(args.mutate(button)).toEqual({
      ...button,
      label: 'New label',
      href: '/new',
    });
  });

  it('rolls a blocked commit back to the initial markup and says why', async () => {
    options.documentReadRefusal = () => 'The saved document is still opening.';
    container.innerHTML = '<p contenteditable="true">Changed</p>';
    const element = container.querySelector('p') as HTMLParagraphElement;
    const session = sessionFor(element);
    render();

    await act(async () => {
      await api.commitInlineEdit(session);
    });

    expect(element.innerHTML).toBe('Changed');
    expect(writeToBlock).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('The saved document is still opening.');
    expect(options.setInlineSession).toHaveBeenCalledWith(null);
  });
});
