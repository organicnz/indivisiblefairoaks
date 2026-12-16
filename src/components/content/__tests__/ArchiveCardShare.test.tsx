// @vitest-environment jsdom-same-realm
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeadStory } from '@/components/news/LeadStory';
import { PostCard } from '@/components/news/PostCard';
import { NewsletterCard } from '@/components/newsletters/NewsletterCard';
import { siteUrl } from '@/config/site';
import {
  CARD_BULLETIN as BULLETIN,
  CARD_POST as POST,
} from '@/lib/__tests__/fixtures/card-fixtures';
import { restoreNavigatorStub, stubNavigator } from '@/lib/__tests__/fixtures/navigator-stub';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('archive card share actions', () => {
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

  const renderCard = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  const stubClipboard = () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share: undefined, clipboard: { writeText } });
    return writeText;
  };

  const clickShare = async () => {
    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    if (!share) throw new Error('Card share action did not render');
    await act(async () => {
      share.click();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it('shares the canonical URL from a PostCard', async () => {
    const writeText = stubClipboard();
    await renderCard(<PostCard post={POST} isAdmin={false} />);

    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    expect(share?.getAttribute('aria-label')).toBe(`Share ${POST.title}`);
    expect(share?.closest('[data-testid="story-card-footer"]')).not.toBeNull();

    await clickShare();

    expect(writeText).toHaveBeenCalledWith(siteUrl(`/${POST.slug}`));
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      'Link copied to clipboard'
    );
  });

  it('shares the canonical URL from a LeadStory', async () => {
    const writeText = stubClipboard();
    await renderCard(<LeadStory post={POST} isAdmin={false} />);

    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    expect(share?.getAttribute('aria-label')).toBe(`Share ${POST.title}`);
    expect(share?.closest('[data-testid="story-card-footer"]')).not.toBeNull();

    await clickShare();

    expect(writeText).toHaveBeenCalledWith(siteUrl(`/${POST.slug}`));
  });

  it('shares the canonical URL from a NewsletterCard', async () => {
    const writeText = stubClipboard();
    await renderCard(
      <NewsletterCard
        newsletter={BULLETIN}
        dataPoints={{}}
        isAdmin={false}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const share = container.querySelector<HTMLButtonElement>('[data-testid="share-link-button"]');
    expect(share?.getAttribute('aria-label')).toBe(`Share ${BULLETIN.title}`);

    await clickShare();

    expect(writeText).toHaveBeenCalledWith(siteUrl(`/newsletters/${BULLETIN.slug}`));
  });
});
