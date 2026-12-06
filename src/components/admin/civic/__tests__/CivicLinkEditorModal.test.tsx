// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicLinkEditorModal } from '@/components/admin/civic/CivicLinkEditorModal';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/lib/actions/civic', () => ({
  saveCoalitionLink: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe('CivicLinkEditorModal', () => {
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
    vi.restoreAllMocks();
  });

  it('portals the description picker outside the scrolling dialog and inserts an emoji', async () => {
    const onClose = vi.fn();
    await act(async () => {
      root.render(
        <CivicLinkEditorModal isOpen={true} onClose={onClose} link={null} onSaved={vi.fn()} />
      );
    });

    const trigger = document.body.querySelector<HTMLButtonElement>('[aria-label="Insert emoji"]');
    if (!trigger) throw new Error('emoji trigger did not render');
    const clippingScroll = trigger.closest('.overflow-y-auto');
    expect(clippingScroll).not.toBeNull();

    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      left: 400,
      right: 520,
      top: 700,
      bottom: 728,
      width: 120,
      height: 28,
      x: 400,
      y: 700,
      toJSON: () => ({}),
    } as DOMRect);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(800);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);

    await act(async () => {
      trigger.click();
    });

    const panel = document.body.querySelector<HTMLElement>('[aria-label="Emoji picker"]');
    if (!panel) throw new Error('emoji picker did not render');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(clippingScroll?.contains(panel)).toBe(false);
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.position).toBe('fixed');
    expect(panel.style.left).toBe('232px');
    expect(panel.style.bottom).toBe('104px');
    expect(document.body.style.pointerEvents).toBe('none');
    expect(getComputedStyle(panel).pointerEvents).toBe('auto');
    expect(document.activeElement).toBe(panel.querySelector('[aria-label="Search emoji"]'));

    const option = panel.querySelector<HTMLButtonElement>('[data-emoji-option]');
    if (!option) throw new Error('emoji option did not render');
    const chosen = option.textContent ?? '';
    await act(async () => {
      option.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
      option.click();
    });

    const description = document.body.querySelector<HTMLTextAreaElement>('#link-description');
    expect(description?.value).toContain(chosen);
    expect(document.activeElement).toBe(description);
    expect(onClose).not.toHaveBeenCalled();
  });
});
