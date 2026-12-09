// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EditorialBody } from '@/components/editorial/EditorialBody';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('EditorialBody', () => {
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

  it('renders block HTML through the shared sanitized surface', async () => {
    await act(async () => {
      root.render(
        <EditorialBody
          body={
            '<h2>This month</h2><p>Join <a href="/events">an event</a>.</p><script>alert(1)</script>'
          }
          visualEditRoot
        />
      );
    });

    const surface = container.querySelector('[data-visual-edit-root]');
    expect(surface).not.toBeNull();
    expect(surface?.querySelector('h2')?.textContent).toBe('This month');
    expect(surface?.querySelector('a')?.getAttribute('href')).toBe('/events');
    expect(container.querySelector('script')).toBeNull();
  });

  it('keeps a legacy plain-text issue as paragraphs', async () => {
    await act(async () => {
      root.render(<EditorialBody body={'First paragraph.\n\nSecond paragraph.'} />);
    });

    expect(container.querySelectorAll('p')).toHaveLength(2);
    expect(container.textContent).toContain('First paragraph.');
    expect(container.querySelector('[data-visual-edit-root]')).toBeNull();
  });

  it('renders nothing for an empty body', async () => {
    await act(async () => {
      root.render(<EditorialBody body="   " />);
    });

    expect(container.childElementCount).toBe(0);
  });
});
