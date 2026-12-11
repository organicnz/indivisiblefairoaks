// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { type IceCrawlStore, upsertIceCrawlPage } from '@/lib/ice-crawl-store';

type ExistingPage = {
  id: string;
  final_url: string | null;
  http_status: number | null;
  content_type: string | null;
  content_hash: string | null;
  title: string | null;
  error: string | null;
  extraction_method: 'feed' | 'fallback' | 'ai' | null;
  report_count: number;
};

const EXISTING: ExistingPage = {
  id: 'page-1',
  final_url: 'https://example.com/ice/story',
  http_status: 200,
  content_type: 'text/html',
  content_hash: 'hash-1',
  title: 'ICE enforcement report',
  error: null,
  extraction_method: 'fallback',
  report_count: 1,
};

const PAGE = {
  url: 'https://example.com/ice/story',
  final_url: 'https://example.com/ice/story',
  http_status: 200,
  content_type: 'text/html',
  content_hash: 'hash-1',
  title: 'ICE enforcement report',
  text_content: 'A long article body that must not be rewritten.',
  extraction_method: 'fallback' as const,
  report_count: 1,
  fetched_at: '2026-12-11T12:00:00.000Z',
};

function fakePageStore(
  existing: ExistingPage | null,
  updatedRows: Array<{ id: string }> = existing ? [{ id: existing.id }] : []
) {
  const upsert = vi.fn(() => ({
    select: vi.fn(() => ({
      single: vi.fn(async () => ({ data: { id: 'new-page' }, error: null })),
    })),
  }));
  const update = vi.fn(() => ({
    eq: vi.fn(() => ({
      select: vi.fn(async () => ({ data: updatedRows, error: null })),
    })),
  }));
  const maybeSingle = vi.fn(async () => ({ data: existing, error: null }));
  const select = vi.fn(() => ({
    eq: vi.fn(() => ({
      eq: vi.fn(() => ({ maybeSingle })),
    })),
  }));
  const store = {
    from: vi.fn(() => ({ select, update, upsert })),
  } as unknown as IceCrawlStore;
  return { store, upsert, update };
}

describe('ICE crawl page writes', () => {
  it('does not rewrite a page whose content and metadata are unchanged', async () => {
    const { store, upsert, update } = fakePageStore(EXISTING);

    await expect(upsertIceCrawlPage(store, 'source-1', PAGE)).resolves.toEqual({
      id: 'page-1',
    });
    expect(upsert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('updates only the report count when the body is unchanged', async () => {
    const { store, upsert, update } = fakePageStore(EXISTING);

    await expect(
      upsertIceCrawlPage(store, 'source-1', { ...PAGE, report_count: 2 })
    ).resolves.toEqual({ id: 'page-1' });
    expect(upsert).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ report_count: 2 });
  });

  it('updates only metadata that changed when the content hash still matches', async () => {
    const { store, upsert, update } = fakePageStore(EXISTING);

    await expect(
      upsertIceCrawlPage(store, 'source-1', { ...PAGE, title: 'Updated title' })
    ).resolves.toEqual({ id: 'page-1' });
    expect(upsert).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ title: 'Updated title' });
  });

  it('does not rewrite an unchanged feed page with no body', async () => {
    const { store, upsert, update } = fakePageStore({
      ...EXISTING,
      content_hash: null,
      extraction_method: 'feed',
    });

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        ...PAGE,
        content_hash: null,
        text_content: null,
        extraction_method: 'feed',
      })
    ).resolves.toEqual({ id: 'page-1' });
    expect(upsert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('clears a stored HTML body once when the URL becomes a feed', async () => {
    const { store, upsert } = fakePageStore(EXISTING);

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        ...PAGE,
        content_hash: null,
        text_content: null,
        extraction_method: 'feed',
      })
    ).resolves.toEqual({ id: 'new-page' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('does a full upsert when a null hash accompanies new body text', async () => {
    const { store, upsert } = fakePageStore(EXISTING);

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        ...PAGE,
        content_hash: null,
        text_content: 'New body text.',
      })
    ).resolves.toEqual({ id: 'new-page' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('falls back to a full upsert when the page vanishes before the update', async () => {
    const { store, upsert, update } = fakePageStore(EXISTING, []);

    await expect(
      upsertIceCrawlPage(store, 'source-1', { ...PAGE, title: 'Updated title' })
    ).resolves.toEqual({ id: 'new-page' });
    expect(update).toHaveBeenCalledWith({ title: 'Updated title' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('does a full upsert when the content hash changes', async () => {
    const { store, upsert, update } = fakePageStore(EXISTING);

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        ...PAGE,
        content_hash: 'hash-2',
        text_content: 'A changed article body.',
      })
    ).resolves.toEqual({ id: 'new-page' });
    expect(update).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        source_id: 'source-1',
        content_hash: 'hash-2',
        text_content: 'A changed article body.',
      }),
      { onConflict: 'source_id,url' }
    );
  });

  it('does not repeat an unchanged fetch error', async () => {
    const { store, upsert, update } = fakePageStore({
      ...EXISTING,
      content_hash: null,
      error: 'Blocked by robots.txt.',
    });

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        url: PAGE.url,
        error: 'Blocked by robots.txt.',
      })
    ).resolves.toEqual({ id: 'page-1' });
    expect(upsert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('updates a changed fetch error without touching the stored body', async () => {
    const { store, upsert, update } = fakePageStore({
      ...EXISTING,
      content_hash: null,
      error: 'Blocked by robots.txt.',
    });

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        url: PAGE.url,
        error: 'Fetch failed.',
      })
    ).resolves.toEqual({ id: 'page-1' });
    expect(upsert).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ error: 'Fetch failed.' });
  });

  it('does a full upsert for a body without a hash, because it cannot prove it unchanged', async () => {
    const { store, upsert, update } = fakePageStore(EXISTING);

    await expect(
      upsertIceCrawlPage(store, 'source-1', {
        url: PAGE.url,
        text_content: 'A summary from discovery intake.',
      })
    ).resolves.toEqual({ id: 'new-page' });
    expect(update).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('inserts a page that has not been seen before', async () => {
    const { store, upsert } = fakePageStore(null);

    await expect(upsertIceCrawlPage(store, 'source-1', PAGE)).resolves.toEqual({
      id: 'new-page',
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ source_id: 'source-1', url: PAGE.url }),
      { onConflict: 'source_id,url' }
    );
  });
});
