// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterCardFooter } from '@/components/newsletters/NewsletterCardFooter';

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PUBLIC_HREF = '/newsletters/test-bulletin';

/**
 * The footer is the one place that decides "Read Full Issue" or "Read Summary".
 * These cases run the real component in both states and in both surfaces. The
 * full-issue case deliberately has no PDF or archive URL: a readable body alone
 * must open the full-issue branch, and the footer must say "On-site issue".
 */
const CASES = [
  { state: 'summary', body: '<p></p>', label: 'Read Summary' },
  { state: 'full issue', body: '<p>The complete bulletin.</p>', label: 'Read Full Issue' },
] as const;

describe('NewsletterCardFooter', () => {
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

  const renderFooter = async (body: string, href?: string) => {
    await act(async () => {
      root.render(<NewsletterCardFooter body={body} href={href} />);
    });
  };

  const cta = () => {
    const element = container.firstElementChild?.firstElementChild;
    if (!(element instanceof HTMLElement)) throw new Error('Footer CTA did not render');
    return element;
  };

  for (const { state, body, label } of CASES) {
    it(`renders the public ${state} label as a link to the issue`, async () => {
      await renderFooter(body, PUBLIC_HREF);

      expect(cta().tagName).toBe('A');
      expect(cta().getAttribute('href')).toBe(PUBLIC_HREF);
      expect(cta().textContent).toBe(label);
      expect(container.textContent).toBe(`${label}On-site issue`);
      expect(container.querySelector('a[target="_blank"]')).toBeNull();

      const point = cta().querySelector('[data-data-point="news.read_bulletin"]');
      if (state === 'full issue') {
        expect(point?.textContent).toBe(label);
      } else {
        expect(point).toBeNull();
      }
    });

    it(`renders the preview ${state} label without a destination`, async () => {
      await renderFooter(body);

      expect(cta().tagName).toBe('SPAN');
      expect(cta().getAttribute('href')).toBeNull();
      expect(cta().textContent).toBe(label);
      expect(container.textContent).toBe(`${label}On-site issue`);
      expect(container.querySelector('a')).toBeNull();
    });
  }
});
