// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type AutoSlug, useAutoSlug } from '@/components/admin/editorial/useAutoSlug';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slugify = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

describe('useAutoSlug', () => {
  let container: HTMLDivElement;
  let root: Root;
  let api: AutoSlug;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ initialTouched }: { initialTouched: boolean }) {
    api = useAutoSlug({ initialTouched, slugify });
    return null;
  }

  const render = (initialTouched: boolean) =>
    act(() => {
      root.render(<Probe initialTouched={initialTouched} />);
    });

  it('derives the slug from the title while the author has not touched it', () => {
    render(false);
    expect(api.deriveSlug('Housing For All', '')).toBe('housing-for-all');
  });

  it('keeps the author-owned slug after the field is edited once', () => {
    render(false);
    act(() => api.markTouched());
    expect(api.deriveSlug('Housing For All', 'my-url')).toBe('my-url');
  });

  it('starts a stored document touched, so a title edit never renames a live URL', () => {
    render(true);
    expect(api.deriveSlug('A New Title', 'the-live-url')).toBe('the-live-url');
  });

  it('moves back to auto-derivation when a new document opens', () => {
    render(true);
    act(() => api.resetTouched(false));
    expect(api.deriveSlug('A New Title', 'the-live-url')).toBe('a-new-title');
  });
});
