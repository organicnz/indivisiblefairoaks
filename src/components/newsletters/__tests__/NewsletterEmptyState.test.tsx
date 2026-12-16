// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterEmptyState } from '@/components/newsletters/NewsletterEmptyState';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: (_group?: string, initialData: Record<string, string> = {}) => ({
    dataPoints: initialData,
    get: (key: string, fallback = '') => initialData[key] ?? fallback,
    loading: false,
    refresh: vi.fn(),
  }),
}));

const PUBLIC_PANEL_CLASS =
  'civic-panel flex flex-col items-center p-8 text-center text-muted-foreground dark:text-ink-muted-on-dark col-span-full';
const PUBLIC_FILTERED_FALLBACK =
  'No chapter bulletins match your criteria. Try choosing “All Topics” or searching for another civic keyword.';

describe('NewsletterEmptyState', () => {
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

  const render = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  const clearButton = () =>
    [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      /clear/i.test(button.textContent ?? '')
    );

  it('renders the loading state independently of admin density and empty copy', async () => {
    await render(<NewsletterEmptyState variant="loading" className="loading-class" />);

    const status = container.querySelector<HTMLElement>('[role="status"]');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.className).toContain('loading-class');
    expect(status?.textContent).toBe('Loading newsletters...');
    expect(container.querySelector('.civic-panel')).toBeNull();
    expect(container.textContent).not.toContain('No newsletters found');
    expect(container.textContent).not.toContain('No bulletins yet');
  });

  it('keeps the loading state when admin density is set', async () => {
    await render(<NewsletterEmptyState variant="loading" admin />);

    expect(container.querySelector('[role="status"]')?.textContent).toBe('Loading newsletters...');
    expect(container.querySelector('.civic-panel')).toBeNull();
    expect(container.textContent).not.toContain('No newsletters found');
  });

  it('renders the admin archive empty state without a reset action even when one is supplied', async () => {
    const onClearFilters = vi.fn();
    await render(<NewsletterEmptyState variant="archive" admin onClearFilters={onClearFilters} />);

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain(
      'Publish your chapter’s first action bulletin or legislative summary.'
    );
    expect(container.textContent).not.toContain('Try a broader word');
    expect(clearButton()).toBeUndefined();
    expect(container.querySelector('.civic-panel')).toBeNull();
    expect(container.querySelector('svg')?.classList.contains('lucide-newspaper')).toBe(true);
  });

  it('renders the admin filtered empty state with a default reset action when only a handler is supplied', async () => {
    const onClearFilters = vi.fn();
    await render(<NewsletterEmptyState variant="filtered" admin onClearFilters={onClearFilters} />);

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain('Try a broader word');
    expect(container.textContent).not.toContain('Publish your chapter’s first action bulletin');
    expect(container.querySelector('svg')?.classList.contains('lucide-search')).toBe(true);

    const clear = clearButton();
    expect(clear?.textContent?.trim()).toBe('Clear filters');
    await act(async () => {
      clear?.click();
    });
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('uses a custom admin reset label independently of className', async () => {
    const onClearFilters = vi.fn();
    await render(
      <NewsletterEmptyState
        variant="filtered"
        admin
        onClearFilters={onClearFilters}
        clearLabel="Clear search"
      />
    );

    const clear = clearButton();
    expect(clear?.textContent?.trim()).toBe('Clear search');
    await act(async () => {
      clear?.click();
    });
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('forwards className on the admin filtered empty state without a handler', async () => {
    await render(
      <NewsletterEmptyState
        variant="filtered"
        admin
        clearLabel="Unused label"
        className="admin-filtered"
      />
    );

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain('Try a broader word');
    expect(container.firstElementChild?.className).toContain('admin-filtered');
    expect(clearButton()).toBeUndefined();
  });

  it('renders the public archive empty state through the shared panel', async () => {
    const onClearFilters = vi.fn();
    await render(
      <NewsletterEmptyState
        variant="archive"
        dataPoints={{ 'news.empty.desc': 'Seeded zero-result copy' }}
        onClearFilters={onClearFilters}
        clearLabel="Unused label"
      />
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.tagName).toBe('DIV');
    expect(panel.className).toBe(PUBLIC_PANEL_CLASS);

    const plate = panel.firstElementChild as HTMLSpanElement;
    expect(plate.tagName).toBe('SPAN');
    expect(plate.getAttribute('aria-hidden')).toBe('true');
    expect(plate.querySelector('svg')?.classList.contains('lucide-newspaper')).toBe(true);

    expect(panel.querySelector('p')?.textContent).toBe('No bulletins yet');
    expect(panel.textContent).toContain(
      'No chapter bulletins have been published yet. Check back soon for the next archive entry.'
    );
    expect(panel.textContent).not.toContain('Seeded zero-result copy');
    expect(panel.querySelector('[data-data-point]')).toBeNull();
    expect(clearButton()).toBeUndefined();
  });

  it('renders the public filtered empty state with the DataPoint fallback and shared panel shell', async () => {
    await render(<NewsletterEmptyState variant="filtered" />);

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(PUBLIC_PANEL_CLASS);

    const plate = panel.firstElementChild as HTMLSpanElement;
    expect(plate.getAttribute('aria-hidden')).toBe('true');
    expect(plate.querySelector('svg')?.classList.contains('lucide-search')).toBe(true);

    expect(panel.querySelector('p')?.textContent).toBe('No matching bulletins');
    const description = panel.querySelector<HTMLParagraphElement>(
      '[data-data-point="news.empty.desc"]'
    );
    expect(description?.tagName).toBe('P');
    expect(description?.className).toContain('mt-2 max-w-md text-sm leading-relaxed');
    expect(description?.textContent).toBe(PUBLIC_FILTERED_FALLBACK);
    expect(clearButton()).toBeUndefined();
  });

  it('uses custom CMS copy without adding a public reset action', async () => {
    await render(
      <NewsletterEmptyState
        variant="filtered"
        dataPoints={{ 'news.empty.desc': 'Custom bulletin filter guidance.' }}
      />
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(PUBLIC_PANEL_CLASS);
    expect(panel.querySelector('p')?.textContent).toBe('No matching bulletins');

    const description = panel.querySelector<HTMLParagraphElement>(
      '[data-data-point="news.empty.desc"]'
    );
    expect(description?.textContent).toBe('Custom bulletin filter guidance.');
    expect(description?.getAttribute('data-data-point-baseline')).toBe(
      'Custom bulletin filter guidance.'
    );
    expect(clearButton()).toBeUndefined();
  });

  it('renders the public reset action from a handler alone and keeps its fixed label', async () => {
    const onClearFilters = vi.fn();
    await render(<NewsletterEmptyState variant="filtered" onClearFilters={onClearFilters} />);

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(PUBLIC_PANEL_CLASS);
    expect(panel.querySelector('[data-data-point="news.empty.desc"]')?.textContent).toBe(
      PUBLIC_FILTERED_FALLBACK
    );

    const clear = clearButton();
    expect(clear?.textContent?.trim()).toBe('Clear search and topics');
    await act(async () => {
      clear?.click();
    });
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('ignores the admin clearLabel on the public reset action', async () => {
    const onClearFilters = vi.fn();
    await render(
      <NewsletterEmptyState
        variant="filtered"
        onClearFilters={onClearFilters}
        clearLabel="Ignored admin label"
      />
    );

    expect(clearButton()?.textContent?.trim()).toBe('Clear search and topics');
  });

  it('forwards className on the public filtered empty state without a handler', async () => {
    await render(<NewsletterEmptyState variant="filtered" className="public-filtered" />);

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(`${PUBLIC_PANEL_CLASS} public-filtered`);
    expect(panel.querySelector('[data-data-point="news.empty.desc"]')?.textContent).toBe(
      PUBLIC_FILTERED_FALLBACK
    );
    expect(clearButton()).toBeUndefined();
  });

  it('applies every public filtered option together without changing markup or timing', async () => {
    const onClearFilters = vi.fn();
    await render(
      <NewsletterEmptyState
        variant="filtered"
        dataPoints={{ 'news.empty.desc': 'Custom bulletin filter guidance.' }}
        onClearFilters={onClearFilters}
        clearLabel="Ignored admin label"
        className="public-filtered"
      />
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(`${PUBLIC_PANEL_CLASS} public-filtered`);
    expect(panel.querySelector('p')?.textContent).toBe('No matching bulletins');
    expect(panel.querySelector('[data-data-point="news.empty.desc"]')?.textContent).toBe(
      'Custom bulletin filter guidance.'
    );

    const clear = clearButton();
    expect(clear?.textContent?.trim()).toBe('Clear search and topics');
    await act(async () => {
      clear?.click();
    });
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it('falls back to the public filtered copy when the CMS value is whitespace', async () => {
    await render(
      <NewsletterEmptyState variant="filtered" dataPoints={{ 'news.empty.desc': '   ' }} />
    );

    expect(container.querySelector('[data-data-point="news.empty.desc"]')?.textContent).toBe(
      PUBLIC_FILTERED_FALLBACK
    );
  });
});
