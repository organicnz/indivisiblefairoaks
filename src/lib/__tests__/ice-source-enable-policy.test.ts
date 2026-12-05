// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';
import { updateIceCrawlSource } from '@/lib/ice-crawl-store';
import { FEDERAL_SOURCE_BLOCK_MESSAGE } from '../../../supabase/functions/_shared/ice-source-policy';

function storeWithSource(source: { id: string; url: string; enabled: boolean } | null) {
  const update = vi.fn(() => ({
    eq: () => ({
      select: () => ({
        single: async () => ({ data: source, error: null }),
      }),
    }),
  }));
  const store = {
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: source, error: null }),
        }),
      }),
      update,
    })),
  } as unknown as IceCrawlStore;
  return { store, update };
}

describe('ICE source enable policy', () => {
  it('blocks enabling a nested federal source before the database update', async () => {
    const { store, update } = storeWithSource({
      id: 'source-1',
      url: 'https://a.b.ice.gov/news',
      enabled: false,
    });

    await expect(updateIceCrawlSource(store, 'source-1', { enabled: true })).rejects.toThrow(
      FEDERAL_SOURCE_BLOCK_MESSAGE
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('still allows disabling an already-disabled federal placeholder', async () => {
    const { store, update } = storeWithSource({
      id: 'source-1',
      url: 'https://www.ice.gov/',
      enabled: false,
    });

    await updateIceCrawlSource(store, 'source-1', { enabled: false });
    expect(update).toHaveBeenCalledWith({ enabled: false });
  });

  it('still allows enabling an independent source', async () => {
    const { store, update } = storeWithSource({
      id: 'source-2',
      url: 'https://stopice.net/?data=1',
      enabled: false,
    });

    await updateIceCrawlSource(store, 'source-2', { enabled: true });
    expect(update).toHaveBeenCalledWith({ enabled: true });
  });
});
