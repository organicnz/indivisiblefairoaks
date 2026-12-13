// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/config/site', () => ({
  SITE_URL: 'https://indivisiblefairoaks.org',
  PRODUCTION_SITE_URL: 'https://indivisiblefairoaks.org',
}));
vi.mock('@/lib/public-env', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co' },
}));

import {
  checkContentLinksWithClient,
  enforceContentLinks,
  type LinkCheckClient,
} from '@/lib/link-check';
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

/**
 * The one gate every publish path calls.
 *
 * These pin the four decisions the helper owns, so a caller cannot keep three
 * of them and forget the fourth: a draft is never checked, a live body is, a
 * read failure refuses the write, and only a literal `true` overrides a named
 * broken destination.
 */
describe('enforceContentLinks', () => {
  const dead = '<p>Read <a href="/gone">the plan</a>.</p>';
  const refusal =
    'Not saved: one link points at a page or upload that is not on the site — /gone (the plan). ' +
    'Fix the link, or go ahead anyway.';

  it('leaves a draft unchecked', async () => {
    const result = await enforceContentLinks(client([]), { body: dead, status: 'draft' });

    expect(result).toEqual({ ok: true });
  });

  it('refuses a live body and names the destination', async () => {
    const result = await enforceContentLinks(client([]), { body: dead, status: 'publish' });

    expect(result).toEqual({ ok: false, kind: 'refused', error: refusal });
  });

  it('accepts the same body with the literal override', async () => {
    const result = await enforceContentLinks(client([]), {
      body: dead,
      status: 'publish',
      allowBrokenLinks: true,
    });

    expect(result).toEqual({ ok: true });
  });

  it('does not treat a non-literal value as an override', async () => {
    // The type says boolean; a caller arriving from JSON does not. Only `true`
    // is the documented escape hatch.
    const result = await enforceContentLinks(client([]), {
      body: dead,
      status: 'publish',
      allowBrokenLinks: 'true' as unknown as boolean,
    });

    expect(result.ok).toBe(false);
  });

  it('refuses an unreadable check even when the author overrides', async () => {
    const result = await enforceContentLinks(client(published, [], { message: 'redirects down' }), {
      body: dead,
      status: 'publish',
      allowBrokenLinks: true,
    });

    expect(result).toEqual({
      ok: false,
      kind: 'unreadable',
      error: 'Could not check links: redirects down',
    });
  });

  it('names a send in the refusal and checks the attachments', async () => {
    const result = await enforceContentLinks(client([]), {
      body: '',
      status: 'publish',
      write: 'send',
      attachments: [{ url: '/missing-issue.pdf', label: 'PDF' }],
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe('refused');
    expect(result.error).toContain('Not sent');
    expect(result.error).toContain('/missing-issue.pdf');
  });

  it('treats the document its own slug as a known destination', async () => {
    const result = await enforceContentLinks(client([]), {
      body: '<a href="/new-plan">This page</a>',
      status: 'publish',
      ownSlug: 'new-plan',
    });

    expect(result).toEqual({ ok: true });
  });
});
