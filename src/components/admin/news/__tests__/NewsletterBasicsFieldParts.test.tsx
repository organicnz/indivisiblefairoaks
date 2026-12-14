// @vitest-environment jsdom-same-realm
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterDateLabelField } from '@/components/admin/news/NewsletterDateLabelField';
import { NewsletterSlugField } from '@/components/admin/news/NewsletterSlugField';
import { NewsletterTitleField } from '@/components/admin/news/NewsletterTitleField';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type InputProps = {
  onChange?: (event: { target: { value: string } }) => void;
  onBlur?: () => void;
};

function reactProps(element: HTMLElement): InputProps {
  const propsKey = Object.keys(element).find((key) => key.startsWith('__reactProps$'));
  if (!propsKey) throw new Error('React props were not attached to the field');
  return (element as unknown as Record<string, InputProps>)[propsKey];
}

function setInputValue(input: HTMLInputElement, value: string) {
  const onChange = reactProps(input).onChange;
  if (!onChange) throw new Error('field has no onChange handler');
  onChange({ target: { value } });
}

function blurInput(input: HTMLInputElement) {
  const onBlur = reactProps(input).onBlur;
  if (!onBlur) throw new Error('field has no onBlur handler');
  onBlur();
}

describe('newsletter basics field parts', () => {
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

  it('renders the title field alone, with its ref, limit and count', async () => {
    const onChange = vi.fn();
    const ref = createRef<HTMLInputElement>();
    await act(async () => {
      root.render(
        <NewsletterTitleField title="Summer Bulletin" inputRef={ref} onChange={onChange} />
      );
    });

    const input = container.querySelector<HTMLInputElement>('#civic-news-title');
    if (!input) throw new Error('title field did not render');
    expect(ref.current).toBe(input);
    expect(input.value).toBe('Summer Bulletin');
    expect(input.maxLength).toBe(NEWSLETTER_LIMITS.title);
    expect(container.textContent).toContain(`15/${NEWSLETTER_LIMITS.title}`);

    await act(async () => setInputValue(input, 'Summer Bulletin revised'));
    expect(onChange).toHaveBeenCalledWith('Summer Bulletin revised');
  });

  it('generates and normalizes the public identifier on its own', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<NewsletterSlugField title="Café & Conversation" slug="" onChange={onChange} />);
    });

    const generate = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Generate the public identifier from the title"]'
    );
    if (!generate) throw new Error('slug generation button did not render');
    await act(async () => generate.click());
    expect(onChange).toHaveBeenCalledWith('cafe-conversation');

    const input = container.querySelector<HTMLInputElement>('#civic-news-slug');
    if (!input) throw new Error('slug field did not render');
    expect(input.maxLength).toBe(NEWSLETTER_LIMITS.slug);

    // Normalisation runs against the controlled value, so give the field a
    // typed slug before blurring it.
    await act(async () => {
      root.render(
        <NewsletterSlugField
          title="Café & Conversation"
          slug="  Café  Night  "
          onChange={onChange}
        />
      );
    });
    const typed = container.querySelector<HTMLInputElement>('#civic-news-slug');
    if (!typed) throw new Error('slug field did not rerender');
    await act(async () => blurInput(typed));
    expect(onChange).toHaveBeenLastCalledWith('cafe-night');
  });

  it('renders the issue label field alone with its limit and helper', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<NewsletterDateLabelField dateLabel="July 2026" onChange={onChange} />);
    });

    const input = container.querySelector<HTMLInputElement>('#civic-news-date-label');
    if (!input) throw new Error('date label field did not render');
    expect(input.value).toBe('July 2026');
    expect(input.maxLength).toBe(NEWSLETTER_LIMITS.dateLabel);
    expect(container.textContent).toContain('Printed above the title');

    await act(async () => setInputValue(input, 'August 2026'));
    expect(onChange).toHaveBeenCalledWith('August 2026');
  });
});
