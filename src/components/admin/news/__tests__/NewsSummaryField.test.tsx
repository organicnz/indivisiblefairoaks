// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsSummaryField } from '@/components/admin/news/NewsSummaryField';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FAMILY = '👨‍👩‍👧‍👦';

type TextareaProps = {
  onChange?: (event: { target: { value: string } }) => void;
};

function reactProps(element: HTMLElement): TextareaProps {
  const propsKey = Object.keys(element).find((key) => key.startsWith('__reactProps$'));
  if (!propsKey) throw new Error('React props were not attached to the textarea');
  return (element as unknown as Record<string, TextareaProps>)[propsKey];
}

describe('NewsSummaryField', () => {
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

  it('counts reader-visible characters and rejects an over-limit edit without deleting existing text', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value={FAMILY}
          onChange={onChange}
          maxGraphemes={1}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#summary');
    if (!textarea) throw new Error('summary textarea did not render');

    expect(container.textContent).toContain('1/1 characters');
    // The browser's maxLength counts UTF-16 units and would split the family.
    expect(textarea.hasAttribute('maxlength')).toBe(false);

    const change = reactProps(textarea).onChange;
    if (!change) throw new Error('textarea has no onChange handler');

    await act(async () => {
      change({ target: { value: `${FAMILY}${FAMILY}` } });
    });

    // Rejecting is what prevents a middle insertion at the limit from
    // preserving the new character and silently dropping the last old one.
    expect(onChange).not.toHaveBeenCalled();

    await act(async () => {
      change({ target: { value: 'x' } });
    });

    expect(onChange).toHaveBeenCalledWith('x');
  });

  it('announces a refused edit instead of silently ignoring it', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value={FAMILY}
          onChange={onChange}
          maxGraphemes={1}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#summary');
    if (!textarea) throw new Error('summary textarea did not render');

    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    if (!valueSetter) throw new Error('textarea value setter is unavailable');

    await act(async () => {
      valueSetter.call(textarea, `${FAMILY}${FAMILY}`);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // A controlled textarea must snap back to the rendered value, and the
    // refusal has to be visible to a sighted and a screen-reader user alike.
    expect(onChange).not.toHaveBeenCalled();
    expect(textarea.value).toBe(FAMILY);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('The limit is 1.');
  });

  it('clears a refusal once the parent replaces the value', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value={FAMILY}
          onChange={onChange}
          maxGraphemes={1}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#summary');
    if (!textarea) throw new Error('summary textarea did not render');
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    if (!valueSetter) throw new Error('textarea value setter is unavailable');

    await act(async () => {
      valueSetter.call(textarea, `${FAMILY}${FAMILY}`);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.querySelector('[role="status"]')).not.toBeNull();

    // A generated summary or a reloaded row can replace the value while the
    // old refusal is still rendered. It no longer describes what is on screen.
    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value="x"
          onChange={onChange}
          maxGraphemes={1}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    expect(container.querySelector('[role="status"]')).toBeNull();

    // Restoring the old value must not restore the refusal that belonged to it.
    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value={FAMILY}
          onChange={onChange}
          maxGraphemes={1}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it('restores the caret after a rejected edit', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value="abc"
          onChange={onChange}
          maxGraphemes={3}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#summary');
    if (!textarea) throw new Error('summary textarea did not render');
    const valueSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    if (!valueSetter) throw new Error('textarea value setter is unavailable');

    textarea.setSelectionRange(2, 2);
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'x' }));
      valueSetter.call(textarea, 'abxc');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(textarea.value).toBe('abc');
    // React restores the value after `onChange`; the caret has to come back
    // too, or the next keystroke lands at the end instead of the edit point.
    expect(textarea.selectionStart).toBe(2);
  });

  it('does not spend the budget on whitespace the server trims', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value="abc"
          onChange={onChange}
          maxGraphemes={3}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#summary');
    if (!textarea) throw new Error('summary textarea did not render');
    expect(container.textContent).toContain('3/3 characters');

    const change = reactProps(textarea).onChange;
    if (!change) throw new Error('textarea has no onChange handler');

    await act(async () => {
      change({ target: { value: 'xyz   ' } });
    });

    // The stored value is `xyz`: three graphemes. Counting the three trailing
    // spaces would reject an edit the server accepts.
    expect(onChange).toHaveBeenCalledWith('xyz   ');
  });

  it('allows a reduction from an already over-limit legacy value', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root.render(
        <NewsSummaryField
          id="summary"
          label="Summary"
          value="abc"
          onChange={onChange}
          maxGraphemes={1}
          cardLength={180}
          help="Shown on the card."
        />
      );
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('#summary');
    if (!textarea) throw new Error('summary textarea did not render');
    const change = reactProps(textarea).onChange;
    if (!change) throw new Error('textarea has no onChange handler');

    await act(async () => {
      change({ target: { value: 'ab' } });
    });

    expect(onChange).toHaveBeenCalledWith('ab');
  });
});
