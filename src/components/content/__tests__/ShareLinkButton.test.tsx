// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareLinkButton } from '@/components/content/ShareLinkButton';
import { restoreNavigatorStub, stubNavigator } from '@/lib/__tests__/fixtures/navigator-stub';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const URL = 'https://indivisiblefairoaks.org/newsletters/summer-action-bulletin-2026';
const TITLE = 'Summer Action Bulletin';

describe('ShareLinkButton', () => {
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
    restoreNavigatorStub();
    vi.useRealTimers();
  });

  const render = () => {
    act(() => {
      root.render(<ShareLinkButton url={URL} title={TITLE} />);
    });
  };

  const button = () =>
    container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
  const status = () => container.querySelector<HTMLElement>('[data-testid="share-link-status"]');

  const clickShare = async () => {
    await act(async () => {
      button()?.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it('uses the device share sheet when the browser provides one', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share, clipboard: undefined });
    render();

    const shareButton = button();
    expect(shareButton?.getAttribute('aria-label')).toBe(`Share ${TITLE}`);
    shareButton?.focus();
    await clickShare();

    expect(share).toHaveBeenCalledWith({ title: TITLE, url: URL });
    expect(button()?.textContent).toContain('Shared');
    expect(button()?.getAttribute('aria-label')).toBe(`Shared ${TITLE}`);
    expect(status()?.textContent).toBe('Shared');
    expect(document.activeElement).toBe(shareButton);
  });

  it('keeps focus and the button clickable while the share request is pending', async () => {
    let resolveShare: (() => void) | undefined;
    const share = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveShare = resolve;
        })
    );
    stubNavigator({ share, clipboard: undefined });
    render();

    const shareButton = button();
    shareButton?.focus();
    await act(async () => {
      shareButton?.click();
      await Promise.resolve();
    });

    expect(shareButton?.disabled).toBe(false);
    expect(shareButton?.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(shareButton);

    await act(async () => {
      resolveShare?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(shareButton?.getAttribute('aria-disabled')).toBeNull();
    expect(document.activeElement).toBe(shareButton);
    expect(button()?.textContent).toContain('Shared');
  });

  it('falls back to the clipboard when the share sheet is unavailable', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });
    render();

    await clickShare();

    expect(writeText).toHaveBeenCalledWith(URL);
    expect(button()?.textContent).toContain('Link copied');
    expect(button()?.getAttribute('aria-label')).toBe(`Link copied ${TITLE}`);
    expect(status()?.textContent).toBe('Link copied to clipboard');
  });

  it('falls back to the clipboard when the share sheet rejects outside a user cancellation', async () => {
    const share = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share, clipboard: { writeText } });
    render();

    await clickShare();

    expect(share).toHaveBeenCalledWith({ title: TITLE, url: URL });
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(button()?.textContent).toContain('Link copied');
    expect(status()?.textContent).toBe('Link copied to clipboard');
  });

  it('stays quiet when the reader cancels the share sheet', async () => {
    const cancelled = Object.assign(new Error('Share cancelled'), { name: 'AbortError' });
    const share = vi.fn().mockRejectedValue(cancelled);
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share, clipboard: { writeText } });
    render();

    await clickShare();

    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(button()?.textContent).toContain('Share');
    expect(button()?.textContent).not.toContain('Link copied');
    expect(status()?.textContent).toBe('');
  });

  it('shows a visible error when neither sharing nor copying is available', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('Clipboard denied'));
    stubNavigator({ share: undefined, clipboard: { writeText } });
    render();

    await clickShare();

    expect(button()?.textContent).toContain('Share');
    expect(status()?.textContent).toContain('Could not share or copy the link');
    expect(status()?.className).not.toContain('sr-only');
  });

  it('returns to the idle label after the feedback window', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });
    render();

    await clickShare();
    expect(button()?.textContent).toContain('Link copied');

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(button()?.textContent).toContain('Share');
    expect(button()?.textContent).not.toContain('Link copied');
    expect(status()?.textContent).toBe('');
  });
});
