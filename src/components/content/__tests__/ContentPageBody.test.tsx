// @vitest-environment jsdom-same-realm
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentPageBody } from '@/components/content/ContentPageBody';
import { siteUrl } from '@/config/site';
import { restoreNavigatorStub, stubNavigator } from '@/lib/__tests__/fixtures/navigator-stub';

const getPublishedContent = vi.hoisted(() => vi.fn());
const getDataPoints = vi.hoisted(() => vi.fn());

vi.mock('@/lib/queries/content', () => ({ getPublishedContent }));
vi.mock('@/lib/queries/civic', () => ({ getDataPoints }));
vi.mock('next/image', () => ({ default: () => null }));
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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = {
  title: 'March chapter meeting',
  body: '',
  type: 'post',
  featured_image: null,
  metadata: {},
  created_at: '2026-03-02T12:00:00.000Z',
  updated_at: '2026-03-03T12:00:00.000Z',
};

describe('ContentPageBody share wiring', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    getPublishedContent.mockResolvedValue(row);
    getDataPoints.mockResolvedValue({ 'content.published_prefix': 'Published' });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    restoreNavigatorStub();
    getPublishedContent.mockReset();
    getDataPoints.mockReset();
  });

  const renderPage = async () => {
    const page = await ContentPageBody({
      params: Promise.resolve({ slug: 'march-chapter-meeting' }),
    });
    await act(async () => {
      root.render(page);
    });
  };

  it('passes the canonical public URL to the article share action', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });

    await renderPage();

    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    expect(share?.getAttribute('aria-label')).toBe('Share March chapter meeting');

    await act(async () => {
      share?.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(siteUrl('/march-chapter-meeting'));
  });

  it('does not offer sharing on a standard public page', async () => {
    getPublishedContent.mockResolvedValue({ ...row, type: 'page' });

    await renderPage();

    expect(container.querySelector('[data-testid="share-link-button"]')).toBeNull();
  });
});
