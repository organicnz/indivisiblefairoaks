'use client';

// @vitest-environment jsdom-same-realm
import { act, type FormEvent, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from '@/components/editor';
import { EMOJI_RECENTS_KEY } from '@/lib/editor/emoji';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FAMILY = '👨‍👩‍👧‍👦';

function nativeValue(element: HTMLTextAreaElement | HTMLInputElement, value: string): void {
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (!setter) throw new Error('value setter is unavailable');
  setter.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

function TestRoot({
  initial,
  maxGraphemes,
  onChange,
}: {
  initial: string;
  maxGraphemes?: number;
  onChange: (next: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Editor.Root
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      maxGraphemes={maxGraphemes}
    >
      <Editor.Toolbar features={['emoji', 'count']} />
      <Editor.Content aria-label="Message" />
    </Editor.Root>
  );
}

function TestExternalReplacement({ bumpNoticeKey = true }: { bumpNoticeKey?: boolean }) {
  const [value, setValue] = useState('abcdef');
  const [noticeKey, setNoticeKey] = useState(0);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setValue('generated text');
          setNoticeKey((key) => key + 1);
        }}
      >
        replace
      </button>
      <Editor.Root value={value} onChange={setValue} noticeKey={bumpNoticeKey ? noticeKey : 0}>
        <Editor.Toolbar features={['emoji']} />
        <Editor.Content aria-label="Message" />
      </Editor.Root>
    </>
  );
}

const stripTags = (value: string) =>
  value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function TestMeasuredRoot() {
  const [value, setValue] = useState('<b>abc</b>');
  return (
    <Editor.Root value={value} onChange={setValue} maxGraphemes={3} measure={stripTags}>
      <Editor.Toolbar features={['emoji', 'count']} />
      <Editor.Content aria-label="Measured" />
    </Editor.Root>
  );
}

function TestField({
  initial,
  maxGraphemes,
  onChange,
}: {
  initial: string;
  maxGraphemes?: number;
  onChange: (next: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Editor.Field
      label="Subject"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      maxGraphemes={maxGraphemes}
    />
  );
}

describe('Editor family', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('inserts emoji at the preserved selection and returns focus to the textarea', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<TestRoot initial="abc" onChange={onChange} />);
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) throw new Error('textarea did not render');
    textarea.focus();
    textarea.setSelectionRange(1, 1);
    await act(async () => {
      // Click is the browser event that captures the caret in the real
      // surface; a synthetic `select` is not dispatched by jsdom's textarea.
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });

    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');
    await act(async () => {
      option.click();
    });

    expect(onChange).toHaveBeenCalledWith('a😀bc');
    expect(textarea.value).toBe('a😀bc');
    expect(document.activeElement).toBe(textarea);
    expect(textarea.selectionStart).toBe(1 + '😀'.length);
    expect(localStorage.getItem(EMOJI_RECENTS_KEY)).toContain('😀');
  });

  it('appends when the picker is used before the field has ever been focused', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<TestRoot initial="abc" onChange={onChange} />);
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');
    await act(async () => {
      option.click();
    });

    // The textarea's unfocused selectionStart is 0. Toolbar-first insertion
    // must append, not silently prepend to a prefilled bulletin.
    expect(onChange).toHaveBeenCalledWith('abc😀');
  });

  it('refuses an over-limit edit, announces it, and restores the caret', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<TestRoot initial="abc" maxGraphemes={3} onChange={onChange} />);
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) throw new Error('textarea did not render');
    expect(textarea.hasAttribute('maxlength')).toBe(false);
    expect(container.textContent).toContain('3/3');

    textarea.focus();
    textarea.setSelectionRange(2, 2);
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'x' }));
      nativeValue(textarea, 'abxc');
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(textarea.value).toBe('abc');
    expect(textarea.selectionStart).toBe(2);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('limit is 3');
  });

  it('searches, closes with Escape, and returns focus to the trigger', async () => {
    await act(async () => {
      root.render(<TestRoot initial="abc" onChange={vi.fn()} />);
    });

    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]');
    if (!trigger) throw new Error('emoji trigger did not render');
    trigger.focus();
    await act(async () => {
      trigger.click();
    });

    const panel = document.querySelector<HTMLElement>('[aria-label="Emoji picker"]');
    if (!panel) throw new Error('emoji picker panel did not render');
    // Body-portalled: it must paint above the overlay sidebar (9998), row
    // studio (10021) and composer top bar (10030).
    expect(Number(panel.style.zIndex)).toBeGreaterThan(10030);

    const search = document.querySelector<HTMLInputElement>('[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji search did not render');
    await act(async () => {
      search.focus();
      nativeValue(search, 'taco');
    });

    expect(document.querySelectorAll('[data-emoji-option]')).toHaveLength(1);

    await act(async () => {
      search.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
    });

    expect(document.querySelector('[aria-label="Emoji picker"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('drops a captured caret when an external replacement changes the value', async () => {
    await act(async () => {
      root.render(<TestExternalReplacement />);
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) throw new Error('textarea did not render');
    textarea.focus();
    textarea.setSelectionRange(2, 2);
    await act(async () => {
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button')?.click();
    });
    expect(textarea.value).toBe('generated text');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');
    await act(async () => {
      option.click();
    });

    // The stale caret at 2 would have inserted into the middle of the new
    // generated value; a replacement invalidates it and appends instead.
    expect(textarea.value).toBe('generated text😀');
  });

  it('resets the caret after an external replacement without a notice key', async () => {
    await act(async () => {
      root.render(<TestExternalReplacement bumpNoticeKey={false} />);
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) throw new Error('textarea did not render');
    textarea.focus();
    textarea.setSelectionRange(2, 2);
    await act(async () => {
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button')?.click();
    });
    expect(textarea.value).toBe('generated text');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');
    await act(async () => {
      option.click();
    });

    expect(textarea.value).toBe('generated text😀');
  });

  it('measures the transformed value for markup-stripped fields', async () => {
    await act(async () => {
      root.render(<TestMeasuredRoot />);
    });

    // Three visible characters inside markup, not 12 raw UTF-16 units.
    expect(container.textContent).toContain('3/3');
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) throw new Error('textarea did not render');
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');
    await act(async () => {
      option.click();
    });

    expect(textarea.value).toBe('<b>abc</b>');
    expect(container.querySelector('[role="status"]')?.textContent).toContain('limit is 3');
  });

  it('does not close the picker silently when the editor refuses an emoji', async () => {
    await act(async () => {
      root.render(<TestRoot initial="abc" maxGraphemes={3} onChange={vi.fn()} />);
    });

    const textarea = container.querySelector<HTMLTextAreaElement>('textarea');
    if (!textarea) throw new Error('textarea did not render');
    textarea.focus();
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');

    await act(async () => {
      option.click();
    });

    expect(textarea.value).toBe('abc');
    expect(document.activeElement).toBe(textarea);
    expect(document.querySelector('[aria-label="Emoji picker"]')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain('limit is 3');
    expect(localStorage.getItem(EMOJI_RECENTS_KEY)).toBeNull();
  });

  it('does not submit a surrounding form when Enter is pressed in emoji search', async () => {
    const onSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    await act(async () => {
      root.render(
        <form onSubmit={onSubmit}>
          <TestRoot initial="abc" onChange={vi.fn()} />
        </form>
      );
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const search = document.querySelector<HTMLInputElement>('[aria-label="Search emoji"]');
    if (!search) throw new Error('emoji search did not render');

    const notCanceled = search.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' })
    );
    expect(notCanceled).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('traps Tab in the open picker and closes on an outside pointer', async () => {
    await act(async () => {
      root.render(<TestRoot initial="abc" onChange={vi.fn()} />);
    });

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const options = document.querySelectorAll<HTMLButtonElement>('[data-emoji-option]');
    const lastOption = options[options.length - 1];
    if (!lastOption) throw new Error('emoji options did not render');

    lastOption.focus();
    await act(async () => {
      lastOption.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
    });
    expect(document.activeElement).toBe(document.querySelector('[aria-label="Search emoji"]'));

    await act(async () => {
      document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(document.querySelector('[aria-label="Emoji picker"]')).toBeNull();
  });

  it('gives a single-line field the same picker and grapheme ceiling', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<TestField initial="Hi" maxGraphemes={4} onChange={onChange} />);
    });

    const subject = container.querySelector<HTMLInputElement>('input[type="text"]');
    if (!subject) throw new Error('subject input did not render');
    expect(subject.hasAttribute('maxlength')).toBe(false);
    expect(container.textContent).toContain('2/4');

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]')?.click();
    });
    const option = document.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji picker did not render options');
    await act(async () => {
      option.click();
    });
    expect(onChange).toHaveBeenCalledWith('Hi😀');
    expect(document.activeElement).toBe(subject);

    await act(async () => {
      nativeValue(subject, FAMILY.repeat(4));
    });

    // Four family emoji are four reader-visible graphemes, not 44 UTF-16 units.
    expect(onChange).toHaveBeenLastCalledWith(FAMILY.repeat(4));
    expect(container.textContent).toContain('4/4');

    await act(async () => {
      nativeValue(subject, `${FAMILY.repeat(4)}x`);
    });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="status"]')?.textContent).toContain('limit is 4');
  });
});
