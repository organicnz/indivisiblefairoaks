// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentSearchPreview } from '@/components/admin/content/ContentSearchPreview';
import { ContentSeoFields } from '@/components/admin/content/ContentSeoFields';
import { ContentSlugField } from '@/components/admin/content/ContentSlugField';
import { ContentStatusField } from '@/components/admin/content/ContentStatusField';
import { ContentTypeField } from '@/components/admin/content/ContentTypeField';
import { CONTENT_TYPES } from '@/lib/content';
import { CONTENT_TYPE_MODULES } from '@/lib/content-types';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setNativeValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

const chooseOption = (select: HTMLSelectElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('content editor settings fields', () => {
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

  it('renders the publish-state field and sends the chosen state', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<ContentStatusField status="publish" onChange={onChange} />);
    });

    const select = container.querySelector('select');
    if (!select) throw new Error('status select did not render');
    expect(select.value).toBe('publish');
    expect(container.textContent).toContain('Published');
    expect(container.textContent).toContain('Draft');

    await act(async () => chooseOption(select, 'draft'));
    expect(onChange).toHaveBeenCalledWith('draft');
  });

  it('renders every content type from the shared module map', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<ContentTypeField type="post" onChange={onChange} />);
    });

    const select = container.querySelector('select');
    if (!select) throw new Error('type select did not render');
    expect([...select.options].map((option) => option.textContent)).toEqual(
      CONTENT_TYPES.map((value) => CONTENT_TYPE_MODULES[value].adminLabel)
    );

    const next = CONTENT_TYPES[CONTENT_TYPES.length - 1];
    await act(async () => chooseOption(select, next));
    expect(onChange).toHaveBeenCalledWith(next);
  });

  it('owns the leading slash and reports a typed slug', async () => {
    const onChange = vi.fn();
    await act(async () => {
      root.render(<ContentSlugField slug="meeting-notes" onChange={onChange} />);
    });

    expect(container.textContent).toContain('/');
    const input = container.querySelector('input');
    if (!input) throw new Error('slug input did not render');
    expect(input.value).toBe('meeting-notes');

    await act(async () => setNativeValue(input, 'meeting-notes-revised'));
    expect(onChange).toHaveBeenCalledWith('meeting-notes-revised');
  });

  it('renders the SEO fields with their own ids, fallbacks and budgets', async () => {
    const onMetaTitleChange = vi.fn();
    const onMetaDescriptionChange = vi.fn();
    await act(async () => {
      root.render(
        <ContentSeoFields
          title="Meeting notes"
          metaTitle=""
          metaDescription=""
          derivedExcerpt="A short agenda."
          onMetaTitleChange={onMetaTitleChange}
          onMetaDescriptionChange={onMetaDescriptionChange}
          untitledLabel="Untitled post"
        />
      );
    });

    const title = container.querySelector<HTMLInputElement>('#content-meta-title');
    const description = container.querySelector<HTMLElement>('#content-meta-description');
    if (!title || !description) throw new Error('SEO fields did not render');

    expect(title.placeholder).toBe('Meeting notes');
    expect(container.textContent).toContain('0/60');
    expect(container.textContent).toContain('0/155');
    expect(description.textContent).toBe('');

    await act(async () => setNativeValue(title, 'Vote on June 2'));
    expect(onMetaTitleChange).toHaveBeenCalledWith('Vote on June 2');
  });

  it('uses the same meta fallbacks in the search preview', async () => {
    await act(async () => {
      root.render(
        <ContentSearchPreview
          title=""
          slug=""
          siteHost="indivisiblefairoaks.org"
          metaTitle=""
          metaDescription=""
          derivedExcerpt="A short agenda."
          untitledLabel="Untitled post"
        />
      );
    });

    expect(container.textContent).toContain('Untitled post');
    expect(container.textContent).toContain('indivisiblefairoaks.org/…');
    expect(container.textContent).toContain('A short agenda.');
  });
});
