// @vitest-environment jsdom-same-realm
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentReader } from '@/components/content/ContentReader';
import { restoreNavigatorStub, stubNavigator } from '@/lib/__tests__/fixtures/navigator-stub';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const DATA_POINTS = {
  'content.published_prefix': 'Published',
  'content.back_home': 'Back to Home',
};
const SHARE_URL = 'https://indivisiblefairoaks.org/good-trouble';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ContentReader share action', () => {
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
  });

  const renderReader = (props: {
    isArticle: boolean;
    shareUrl?: string;
    createdAt?: string | null;
  }) => {
    const createdAt = props.createdAt === undefined ? '2026-12-01T00:00:00.000Z' : props.createdAt;
    act(() => {
      root.render(
        <ContentReader
          title="Good Trouble"
          createdAt={createdAt}
          dataPoints={DATA_POINTS}
          body=""
          isArticle={props.isArticle}
          shareUrl={props.shareUrl}
        />
      );
    });
  };

  it('offers the canonical article URL when a public article supplies one', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });
    renderReader({ isArticle: true, shareUrl: SHARE_URL });

    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    expect(share?.getAttribute('aria-label')).toBe('Share Good Trouble');
    expect(container.querySelector('time')?.getAttribute('datetime')).toBe(
      '2026-12-01T00:00:00.000Z'
    );

    await act(async () => {
      share?.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      'Link copied to clipboard'
    );
  });

  it('keeps the share action when an article has no published date', () => {
    renderReader({ isArticle: true, shareUrl: SHARE_URL, createdAt: null });

    expect(container.querySelector('[data-testid="share-link-button"]')).not.toBeNull();
    expect(container.querySelector('time')).toBeNull();
  });

  it('does not show sharing on draft previews without a canonical URL', () => {
    renderReader({ isArticle: true });

    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();
    expect(container.querySelector('time')).not.toBeNull();
  });

  it('does not show sharing on standard pages even when a URL is supplied', () => {
    renderReader({ isArticle: false, shareUrl: SHARE_URL });

    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();
  });
});
