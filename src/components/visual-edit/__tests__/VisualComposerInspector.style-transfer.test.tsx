// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VisualComposerInspector } from '@/components/visual-edit/VisualComposerInspector';
import { applyBlockShell, type Block } from '@/lib/blocks';
import type { VisualComposerStyles } from '@/types/unified';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({
  toast: { success: toastSuccess, error: toastError },
}));

function findButton(container: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
    (candidate) => candidate.textContent?.trim() === text
  );
  if (!button) throw new Error(`Missing button "${text}"`);
  return button;
}

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function setClipboard(value: { writeText: (text: string) => Promise<void> } | undefined): void {
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value,
  });
}

describe('VisualComposerInspector style transfer and JSON exchange', () => {
  let container: HTMLDivElement;
  let root: Root;
  let originalClipboard: PropertyDescriptor | undefined;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    toastSuccess.mockReset();
    toastError.mockReset();
    originalClipboard = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard');
    setClipboard(undefined);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    if (originalClipboard) {
      Object.defineProperty(window.navigator, 'clipboard', originalClipboard);
    } else {
      Reflect.deleteProperty(window.navigator, 'clipboard');
    }
    vi.restoreAllMocks();
  });

  async function render(node: ReactNode): Promise<void> {
    await act(async () => {
      root.render(node);
    });
  }

  function block(overrides: Record<string, unknown> = {}): Block {
    return applyBlockShell(
      {
        id: 'transfer-block',
        type: 'paragraph',
        html: '<p>Transfer</p>',
        ...overrides,
      },
      {}
    );
  }

  it('copies, resets, and pastes block styles through the header and footer actions', async () => {
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={block()}
        blockIndex={0}
        onSaveBlock={vi.fn()}
      />
    );

    await act(async () => findButton(container, 'Code').click());
    const anchorInput = container.querySelector<HTMLInputElement>('#block-anchor-id-input');
    const classesInput = container.querySelector<HTMLInputElement>('#block-custom-classes-input');
    const styleInput = container.querySelector<HTMLInputElement>('#block-custom-style-input');
    if (!anchorInput || !classesInput || !styleInput) throw new Error('Missing Code inputs');

    await act(async () => {
      setInputValue(anchorInput, 'keep-anchor');
      setInputValue(classesInput, 'copied-class');
      setInputValue(styleInput, 'color: red;');
    });

    await act(async () => findButton(container, 'Copy').click());
    expect(toastSuccess).toHaveBeenLastCalledWith('Block styles copied to clipboard');
    expect(toastError).not.toHaveBeenCalled();
    const pasteAfterCopy = findButton(container, 'Paste');
    expect(pasteAfterCopy.disabled).toBe(false);
    expect(pasteAfterCopy.title).toBe('Paste copied styles');

    toastSuccess.mockClear();
    await act(async () => findButton(container, 'Reset').click());
    expect(toastSuccess).toHaveBeenLastCalledWith('Design reset — anchor id kept');
    expect(anchorInput.value).toBe('keep-anchor');
    expect(classesInput.value).toBe('');
    expect(styleInput.value).toBe('');

    toastSuccess.mockClear();
    await act(async () => findButton(container, 'Paste').click());
    expect(toastSuccess).toHaveBeenLastCalledWith('Styles pasted to active block');
    expect(anchorInput.value).toBe('keep-anchor');
    expect(classesInput.value).toBe('copied-class');
    expect(styleInput.value).toBe('color: red;');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('exports, imports, and re-exports design JSON through the Code tab', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    setClipboard({ writeText });
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={block({ id: 'json-block' })}
        blockIndex={0}
        onSaveBlock={vi.fn()}
      />
    );

    await act(async () => findButton(container, 'Code').click());
    const textarea = container.querySelector<HTMLTextAreaElement>('#design-json-config-input');
    if (!textarea) throw new Error('Missing JSON textarea');

    await act(async () => {
      findButton(container, 'Export JSON').click();
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(textarea.value);
    expect(toastSuccess).toHaveBeenLastCalledWith(
      'Design configuration copied to clipboard as JSON'
    );
    const exported = JSON.parse(textarea.value) as VisualComposerStyles;
    expect(exported.typography.fontSize).toBe('text-base');
    expect(exported.section.containerWidth).toBe('max-w-4xl mx-auto px-4');

    const imported = JSON.stringify({
      anchorId: 'imported-anchor',
      margin: { top: 'my-12' },
      section: { background: 'bg-navy-950 text-white' },
      typography: { fontSize: 'text-5xl' },
      transform: { rotate: 'rotate-6' },
    });
    await act(async () => setInputValue(textarea, imported));
    toastSuccess.mockClear();
    await act(async () => findButton(container, 'Import JSON').click());
    expect(toastSuccess).toHaveBeenLastCalledWith('Design configuration imported successfully');
    expect(toastError).not.toHaveBeenCalled();

    await act(async () => findButton(container, 'Export JSON').click());
    const reExported = JSON.parse(textarea.value) as VisualComposerStyles;
    expect(reExported.anchorId).toBe('imported-anchor');
    expect(reExported.margin).toEqual({ top: 'my-12' });
    expect(reExported.section.background).toBe('bg-navy-950 text-white');
    expect(reExported.section.containerWidth).toBe('max-w-4xl mx-auto px-4');
    expect(reExported.typography.fontSize).toBe('text-5xl');
    expect(reExported.typography.fontWeight).toBe('font-normal');
    expect(reExported.transform?.rotate).toBe('rotate-6');
    expect(reExported.transform?.scale).toBe('');
    expect(reExported.border).toEqual({
      side: 'all',
      width: 'border-0',
      style: 'none',
      color: 'border-border',
      radius: 'rounded-xl',
      radiusLinked: true,
      radiusTopLeft: '',
      radiusTopRight: '',
      radiusBottomRight: '',
      radiusBottomLeft: '',
    });
    expect(writeText).toHaveBeenCalledTimes(2);
  });
});
