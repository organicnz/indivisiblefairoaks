// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readComposerStylesFromBlock,
  VisualComposerInspector,
} from '@/components/visual-edit/VisualComposerInspector';
import type { Block } from '@/lib/blocks';
import { readDraft, writeDraft } from '@/lib/draft-recovery';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const block: Block = {
  id: 'b1',
  type: 'paragraph',
  html: 'Mission',
};
const scope = 'composer:page-7:b1';

function contentEditor(): HTMLElement {
  const editor = document.querySelector<HTMLElement>(
    'aside[role="dialog"] [contenteditable="true"]'
  );
  if (!editor) throw new Error('expected a visual content editor');
  return editor;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const propsKey = Object.keys(input).find((key) => key.startsWith('__reactProps$'));
  if (!propsKey) throw new Error('React props were not attached to the input');
  const props = (
    input as unknown as Record<
      string,
      { onChange?: (event: { target: { value: string } }) => void }
    >
  )[propsKey];
  if (!props?.onChange) throw new Error('input has no onChange handler');
  props.onChange({ target: { value } });
}

describe('VisualComposerInspector shared history and recovery', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.localStorage.clear();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const mount = async ({
    onClose = vi.fn(),
    onSaveBlock = vi.fn(() => undefined),
    recoveryScope = scope,
  }: {
    onClose?: () => void;
    onSaveBlock?: (updated: Block) => boolean | undefined;
    recoveryScope?: string;
  } = {}) => {
    await act(async () => {
      root.render(
        <VisualComposerInspector
          open={true}
          onClose={onClose}
          block={block}
          blockIndex={0}
          onSaveBlock={onSaveBlock}
          recoveryScope={recoveryScope}
        />
      );
    });
    return { onClose, onSaveBlock };
  };

  const typeIntoContent = async (html: string) => {
    const editor = contentEditor();
    await act(async () => {
      editor.focus();
      editor.innerHTML = html;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const toolbarUndo = () =>
    document.querySelector<HTMLButtonElement>('aside[role="dialog"] button[aria-label="Undo"]');
  const toolbarRedo = () =>
    document.querySelector<HTMLButtonElement>('aside[role="dialog"] button[aria-label="Redo"]');
  const footerUndo = () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Undo last change"]');
  const footerRedo = () =>
    document.querySelector<HTMLButtonElement>('button[aria-label="Redo last undone change"]');

  it('renders shared toolbar undo/redo and keeps an emoji insertion discrete', async () => {
    await mount();
    const editor = contentEditor();
    await typeIntoContent('Join us');

    // Focus at the end, the way a writer leaves the caret before opening the picker.
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    await act(async () => {
      editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    const trigger = document.querySelector<HTMLButtonElement>(
      'aside[role="dialog"] button[aria-label="Insert emoji"]'
    );
    await act(async () => {
      trigger?.click();
    });
    const picker = document.querySelector<HTMLElement>('[data-emoji-picker="true"]');
    if (!picker) throw new Error('emoji picker did not open');
    const search = picker.querySelector<HTMLInputElement>('input[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji search missing');
    await act(async () => {
      setInputValue(search, 'grinning face');
    });
    const option = picker.querySelector<HTMLButtonElement>(
      'button[aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('grinning face option missing');
    await act(async () => {
      option.click();
    });

    expect(editor.textContent).toBe('Join us😀');
    expect(toolbarUndo()?.disabled).toBe(false);

    await act(async () => {
      toolbarUndo()?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
    });
    expect(editor.textContent).toBe('Join us');

    await act(async () => {
      toolbarRedo()?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
    });
    expect(editor.textContent).toBe('Join us😀');

    // A keyboard redo inside the contenteditable addresses the composer draft,
    // not the browser's own DOM history.
    await act(async () => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await act(async () => {
      editor.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    expect(editor.textContent).toBe('Join us');
    expect(footerUndo()?.disabled).toBe(false);
  });

  it('offers a stored composer draft without applying it and restores through history', async () => {
    const storedBlock: Block = { ...block, html: 'Recovered mission' };
    const stored = {
      styles: readComposerStylesFromBlock(block),
      block: storedBlock,
    };
    writeDraft(scope, JSON.stringify(stored));

    const { onSaveBlock } = await mount();

    const notice = document.querySelector<HTMLElement>('[data-testid="draft-recovery-notice"]');
    expect(notice).not.toBeNull();
    expect(notice?.textContent).toContain('Unsaved changes from');
    // Offered, never auto-applied.
    expect(contentEditor().textContent).toBe('Mission');
    expect(readDraft(scope)?.snapshot).toBe(JSON.stringify(stored));

    const restore = Array.from(notice?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Restore them'
    );
    await act(async () => {
      restore?.click();
    });
    expect(contentEditor().textContent).toBe('Recovered mission');
    expect(document.querySelector('[data-testid="draft-recovery-notice"]')).toBeNull();

    // Accepting goes through history: undo returns to the server copy.
    expect(footerUndo()?.disabled).toBe(false);
    await act(async () => {
      footerUndo()?.click();
    });
    expect(contentEditor().textContent).toBe('Mission');
    await act(async () => {
      footerRedo()?.click();
    });
    expect(contentEditor().textContent).toBe('Recovered mission');

    const save = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Save Block'
    );
    await act(async () => {
      save?.click();
    });
    expect(onSaveBlock).toHaveBeenCalledTimes(1);
    expect(readDraft(scope)).toBeNull();
  });

  it('clears the stored draft on notice discard and on an explicit composer discard', async () => {
    writeDraft(
      scope,
      JSON.stringify({
        styles: readComposerStylesFromBlock(block),
        block: { ...block, html: 'Old' },
      })
    );
    await mount();

    const notice = document.querySelector<HTMLElement>('[data-testid="draft-recovery-notice"]');
    const discard = Array.from(notice?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Discard'
    );
    await act(async () => {
      discard?.click();
    });
    expect(document.querySelector('[data-testid="draft-recovery-notice"]')).toBeNull();
    expect(readDraft(scope)).toBeNull();
    expect(contentEditor().textContent).toBe('Mission');

    // A dirty draft is written locally, then removed when the operator
    // explicitly chooses Discard in the composer's close guard.
    await typeIntoContent('Dirty draft');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 460));
    });
    expect(readDraft(scope)).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });
    const discardPrompt = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Discard'
    );
    await act(async () => {
      discardPrompt?.click();
    });
    expect(readDraft(scope)).toBeNull();
    expect(contentEditor().textContent).toBe('Mission');
  });
});
