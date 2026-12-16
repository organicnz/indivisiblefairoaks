// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor, type LinkEntryConfirmResult, useLinkEntryDialog } from '@/components/editor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness({
  presentation,
  onConfirm,
  onCancel,
  onRemove,
}: {
  presentation: 'inline' | 'modal' | 'block';
  onConfirm: () => LinkEntryConfirmResult;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const controller = useLinkEntryDialog<Record<string, never>>({ onConfirm, onCancel });
  const blockProps =
    presentation === 'block'
      ? { presentation: 'block' as const, insertLabel: 'Apply', updateLabel: 'Apply', onRemove }
      : { presentation };
  return (
    <>
      <button type="button" onClick={() => controller.open({}, { href: '/guide' })}>
        Open link dialog
      </button>
      {controller.isOpen ? (
        <Editor.LinkDialog
          controller={controller}
          title="Insert link"
          quickRoutes={['/', '/events']}
          {...blockProps}
        />
      ) : null}
    </>
  );
}

describe('LinkEntryDialog', () => {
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
    document.body.innerHTML = '';
  });

  const open = async () => {
    const trigger = container.querySelector<HTMLButtonElement>('button');
    await act(async () => {
      trigger?.click();
    });
  };

  const typeValue = async (input: HTMLInputElement, value: string) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setValue?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('keeps the inline dialog open and reports a refusal without confirming', async () => {
    const onConfirm = vi.fn(() => ({ ok: true }) as const);
    await act(async () => {
      root.render(<Harness presentation="inline" onConfirm={onConfirm} onCancel={() => {}} />);
    });
    await open();

    const form = container.querySelector<HTMLFormElement>('form[role="dialog"]');
    const input = form?.querySelector<HTMLInputElement>('input');
    if (!form || !input) throw new Error('expected the inline link dialog');
    await typeValue(input, 'javascript:alert(1)');
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(form.textContent).toContain('Only http and https links are allowed');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(container.querySelector('form[role="dialog"]')).not.toBeNull();
  });

  it('confirms the trimmed href in the modal, then closes', async () => {
    const onConfirm = vi.fn(() => ({ ok: true }) as const);
    await act(async () => {
      root.render(<Harness presentation="modal" onConfirm={onConfirm} onCancel={() => {}} />);
    });
    await open();

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const url = dialog?.querySelector<HTMLInputElement>('#link-url');
    if (!dialog || !url) throw new Error('expected the modal link URL field');

    // The shared quick-route control writes the same draft the input uses.
    const eventsRoute = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent === '/events'
    );
    await act(async () => {
      eventsRoute?.click();
    });
    expect(url.value).toBe('/events');

    await typeValue(url, '  https://indivisible.org/next  ');
    const confirm = dialog.querySelector<HTMLButtonElement>('button[data-confirm]');
    await act(async () => {
      confirm?.click();
    });

    expect(onConfirm).toHaveBeenCalledWith({ href: 'https://indivisible.org/next' }, {});
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('cancels through the shared controller and calls the surface once', async () => {
    const onCancel = vi.fn();
    await act(async () => {
      root.render(
        <Harness presentation="modal" onConfirm={() => ({ ok: true })} onCancel={onCancel} />
      );
    });
    await open();

    const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Cancel'
    );
    await act(async () => {
      cancel?.click();
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledWith({});
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('dismisses on Escape through the shared cancel path', async () => {
    const onCancel = vi.fn();
    await act(async () => {
      root.render(
        <Harness presentation="modal" onConfirm={() => ({ ok: true })} onCancel={onCancel} />
      );
    });
    await open();

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('focuses and selects the existing href in the block presentation', async () => {
    await act(async () => {
      root.render(
        <Harness presentation="block" onConfirm={() => ({ ok: true })} onCancel={() => {}} />
      );
    });
    await open();

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Link URL"]');
    if (!input) throw new Error('expected the block link URL field');
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('/guide'.length);
  });

  it('validates and submits in the block presentation, and offers Remove link', async () => {
    const onConfirm = vi.fn(() => ({ ok: true }) as const);
    const onRemove = vi.fn();
    await act(async () => {
      root.render(
        <Harness
          presentation="block"
          onConfirm={onConfirm}
          onCancel={() => {}}
          onRemove={onRemove}
        />
      );
    });
    await open();

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Link URL"]');
    if (!input) throw new Error('expected the block link URL field');
    expect(input.value).toBe('/guide');
    expect(container.querySelector('button[aria-label="Remove link"]')).not.toBeNull();

    await typeValue(input, 'javascript:alert(1)');
    const apply = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Apply'
    );
    await act(async () => {
      apply?.click();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Only http and https links are allowed'
    );
    expect(onConfirm).not.toHaveBeenCalled();

    await typeValue(input, '  /events  ');
    await act(async () => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(onConfirm).toHaveBeenCalledWith({ href: '/events' }, {});
    expect(container.querySelector('input[aria-label="Link URL"]')).toBeNull();

    await open();
    const remove = container.querySelector<HTMLButtonElement>('button[aria-label="Remove link"]');
    await act(async () => {
      remove?.click();
    });
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('cancels the block presentation on Escape through the shared controller', async () => {
    const onCancel = vi.fn();
    await act(async () => {
      root.render(
        <Harness presentation="block" onConfirm={() => ({ ok: true })} onCancel={onCancel} />
      );
    });
    await open();

    const input = container.querySelector<HTMLInputElement>('input[aria-label="Link URL"]');
    await act(async () => {
      input?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(container.querySelector('input[aria-label="Link URL"]')).toBeNull();
  });
});
