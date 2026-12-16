// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NewsEmptyStatePanel } from '@/components/ui/NewsEmptyStatePanel';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('NewsEmptyStatePanel', () => {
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

  it('renders the shared shell, decorative icon plate, title and supplied content', async () => {
    await render(
      <NewsEmptyStatePanel icon={<svg data-testid="panel-icon" />} title="No stories yet">
        <p>Surface-owned description</p>
        <button type="button">Surface action</button>
      </NewsEmptyStatePanel>
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(
      'civic-panel flex flex-col items-center p-8 text-center text-muted-foreground dark:text-ink-muted-on-dark'
    );
    expect(panel.id).toBe('');

    const plate = panel.firstElementChild as HTMLSpanElement;
    expect(plate.tagName).toBe('SPAN');
    expect(plate.getAttribute('aria-hidden')).toBe('true');
    expect(plate.className).toBe(
      'flex size-12 items-center justify-center border border-border bg-surface-muted text-muted-foreground'
    );
    expect(plate.querySelector('[data-testid="panel-icon"]')).not.toBeNull();

    const title = panel.querySelector('p');
    expect(title?.textContent).toBe('No stories yet');
    expect(title?.className).toBe(
      'mt-4 font-display text-xl font-semibold tracking-[-0.02em] text-foreground'
    );

    expect(panel.textContent).toContain('Surface-owned description');
    expect(panel.querySelector('button')?.textContent).toBe('Surface action');
  });

  it('forwards an optional id alone', async () => {
    await render(
      <NewsEmptyStatePanel
        id="news-results"
        icon={<span data-testid="panel-icon" />}
        title="No stories yet"
      />
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.id).toBe('news-results');
    expect(panel.className).toBe(
      'civic-panel flex flex-col items-center p-8 text-center text-muted-foreground dark:text-ink-muted-on-dark'
    );
    expect(panel.children).toHaveLength(2);
    expect(panel.querySelector('button')).toBeNull();
  });

  it('forwards an optional className alone', async () => {
    await render(
      <NewsEmptyStatePanel
        className="col-span-full custom-panel"
        icon={<span data-testid="panel-icon" />}
        title="No stories yet"
      />
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.id).toBe('');
    expect(panel.className).toBe(
      'civic-panel flex flex-col items-center p-8 text-center text-muted-foreground dark:text-ink-muted-on-dark col-span-full custom-panel'
    );
    expect(panel.children).toHaveLength(2);
  });

  it('renders a ReactNode title without requiring children', async () => {
    await render(
      <NewsEmptyStatePanel
        icon={<span data-testid="panel-icon" />}
        title={<span data-testid="panel-title">No bulletins yet</span>}
      />
    );

    const panel = container.firstElementChild as HTMLDivElement;
    expect(panel.className).toBe(
      'civic-panel flex flex-col items-center p-8 text-center text-muted-foreground dark:text-ink-muted-on-dark'
    );
    expect(panel.querySelector('[data-testid="panel-icon"]')).not.toBeNull();
    expect(panel.querySelector('p [data-testid="panel-title"]')?.textContent).toBe(
      'No bulletins yet'
    );
    expect(panel.children).toHaveLength(2);
    expect(panel.querySelector('button')).toBeNull();
  });
});
