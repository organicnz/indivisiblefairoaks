// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/config/site', () => ({
  SITE_URL: 'https://test.indivisiblefairoaks.org',
  PRODUCTION_SITE_URL: 'https://indivisiblefairoaks.org',
}));
vi.mock('@/lib/public-env', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://test.indivisiblefairoaks.org/api/supabase' },
}));

import { checkContentLinksWithClient, type LinkCheckClient } from '@/lib/link-check';

function client(listResult: {
  data: { name: string }[] | null;
  error: { message: string } | null;
}) {
  const list = vi.fn(async () => listResult);
  const from = vi.fn((table: string) => {
    if (table === 'content') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({ range: vi.fn(async () => ({ data: [], error: null })) })),
          })),
        })),
      };
    }
    if (table === 'content_redirects') {
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => ({ range: vi.fn(async () => ({ data: [], error: null })) })),
        })),
      };
    }
    throw new Error(`unexpected table ${table}`);
  });
  return {
    from,
    storage: { from: () => ({ list }) },
    list,
  };
}

const SIGNED_URL =
  'https://test.indivisiblefairoaks.org/api/supabase/storage/v1/object/public/media/crm/deleted-issue.pdf';

describe('media links on a Supabase URL with a base path', () => {
  it('checks the media bucket instead of the public file tree', async () => {
    const mock = client({ data: [], error: null });
    const result = await checkContentLinksWithClient(mock as unknown as LinkCheckClient, '', '', [
      { url: SIGNED_URL, label: 'PDF' },
    ]);

    expect(mock.list).toHaveBeenCalledWith('crm', { limit: 1, search: 'deleted-issue.pdf' });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broken.map((link) => link.path)).toEqual([
      '/api/supabase/storage/v1/object/public/media/crm/deleted-issue.pdf',
    ]);
  });

  it('accepts the file when the media bucket lists it', async () => {
    const mock = client({ data: [{ name: 'deleted-issue.pdf' }], error: null });
    const result = await checkContentLinksWithClient(mock as unknown as LinkCheckClient, '', '', [
      { url: SIGNED_URL, label: 'PDF' },
    ]);

    expect(result).toEqual({ success: true, data: { broken: [], checked: 1 } });
  });

  it('fails closed when the media bucket cannot be read', async () => {
    const mock = client({ data: null, error: { message: 'storage down' } });
    const result = await checkContentLinksWithClient(mock as unknown as LinkCheckClient, '', '', [
      { url: SIGNED_URL, label: 'PDF' },
    ]);

    expect(result).toEqual({ success: false, error: 'Could not check links: storage down' });
  });
});
