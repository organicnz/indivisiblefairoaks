// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/config/site', () => ({
  SITE_URL: 'https://indivisiblefairoaks.org',
  PRODUCTION_SITE_URL: 'https://indivisiblefairoaks.org',
}));
vi.mock('@/lib/public-env', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co' },
}));

import { checkContentLinksWithClient, type LinkCheckClient } from '@/lib/link-check';
import { createMockAdminClient } from './supabase-mock';

function client(
  content: Record<string, unknown>[],
  redirects: Record<string, unknown>[] = [],
  redirectError: { message: string; code?: string } | null = null
): LinkCheckClient {
  return createMockAdminClient({
    content: { rows: content },
    content_redirects: { rows: redirects, error: redirectError },
  }) as unknown as LinkCheckClient;
}

const published = [{ id: 1, slug: 'new-plan', status: 'publish' }];
const body = '<a href="/old-plan">The old plan</a>';

describe('the server link check and redirects', () => {
  it('accepts an old slug that redirects to a published page', async () => {
    const result = await checkContentLinksWithClient(
      client(published, [{ source_slug: 'old-plan', destination_slug: 'new-plan' }]),
      body
    );

    expect(result).toEqual({ success: true, data: { broken: [], checked: 1 } });
  });

  it('still reports an old slug whose destination is not published', async () => {
    const result = await checkContentLinksWithClient(
      client([], [{ source_slug: 'old-plan', destination_slug: 'new-plan' }]),
      body
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broken.map((link) => link.path)).toEqual(['/old-plan']);
  });

  it('reports a slug with no page and no redirect', async () => {
    const result = await checkContentLinksWithClient(client([]), '<a href="/gone">Gone</a>');

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broken.map((link) => link.path)).toEqual(['/gone']);
  });

  it('fails closed when the redirect mapping cannot be read', async () => {
    const result = await checkContentLinksWithClient(
      client(published, [], { message: 'redirects down' }),
      body
    );

    expect(result).toEqual({ success: false, error: 'Could not check links: redirects down' });
  });

  it('reads a database that predates the table as having no aliases', async () => {
    const result = await checkContentLinksWithClient(
      client(published, [], {
        message: 'relation "public.content_redirects" does not exist',
        code: '42P01',
      }),
      body
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broken.map((link) => link.path)).toEqual(['/old-plan']);
  });
});
