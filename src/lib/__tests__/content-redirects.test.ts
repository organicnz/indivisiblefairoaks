// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  contentRedirectSlug,
  fetchContentRedirect,
  isContentRedirectSource,
  redirectDestinationFor,
} from '@/lib/content-redirects';

describe('redirectDestinationFor', () => {
  it('accepts a normal published destination', () => {
    expect(redirectDestinationFor('old-plan', 'new-plan')).toBe('new-plan');
  });

  it('refuses a self-redirect and an empty answer', () => {
    expect(redirectDestinationFor('plan', 'plan')).toBeNull();
    expect(redirectDestinationFor('plan', '  ')).toBeNull();
    expect(redirectDestinationFor('plan', null)).toBeNull();
  });

  it('refuses a destination the public route cannot render', () => {
    // A coded route, a legacy path and a copy-region slice are all real
    // strings in `content.slug` that are not public pages of their own.
    expect(redirectDestinationFor('old-plan', 'about')).toBeNull();
    expect(redirectDestinationFor('old-plan', 'coalition-links')).toBeNull();
    expect(redirectDestinationFor('old-plan', 'copy-home-hero')).toBeNull();
  });

  it('refuses anything that is not one same-site path segment', () => {
    // `new URL('/' + destination, origin)` would resolve every one of these
    // somewhere else. The check is about the URL the caller builds, not just
    // the slug the database happens to hold.
    for (const dangerous of [
      '//evil.example',
      'https://evil.example',
      'evil.example',
      '../admin',
      'old?next=//evil.example',
      'old#fragment',
      'old%2fadmin',
    ]) {
      expect(redirectDestinationFor('old', dangerous), dangerous).toBeNull();
    }
  });
});

describe('contentRedirectSlug', () => {
  it('asks about a one-segment CMS path, including an older mixed-case slug', () => {
    expect(contentRedirectSlug('/old-plan')).toBe('old-plan');
    expect(contentRedirectSlug('/Old_Page')).toBe('Old_Page');
  });

  it('does not ask about a route, legacy path, copy region or asset', () => {
    expect(contentRedirectSlug('/about')).toBeNull();
    expect(contentRedirectSlug('/faqs')).toBeNull();
    expect(contentRedirectSlug('/coalition-links')).toBeNull();
    expect(contentRedirectSlug('/copy-home-hero')).toBeNull();
    expect(contentRedirectSlug('/sitemap.xml')).toBeNull();
    expect(contentRedirectSlug('/About')).toBe('About');
  });

  it('does not ask about a deeper path or the homepage', () => {
    expect(contentRedirectSlug('/news/some-post')).toBeNull();
    expect(contentRedirectSlug('/')).toBeNull();
    expect(contentRedirectSlug('old-plan')).toBeNull();
  });

  it('uses the same source rule the link check applies', () => {
    expect(isContentRedirectSource('old-plan')).toBe(true);
    expect(isContentRedirectSource('Old_Page')).toBe(true);
    expect(isContentRedirectSource('about')).toBe(false);
    expect(isContentRedirectSource('../admin')).toBe(false);
  });
});

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('fetchContentRedirect', () => {
  it('returns the validated destination from the one public RPC', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respond('new-plan'));

    await expect(
      fetchContentRedirect('old-plan', {
        url: 'https://project.supabase.co',
        key: 'publishable',
        fetchImpl,
      })
    ).resolves.toEqual({ ok: true, destination: 'new-plan' });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://project.supabase.co/rest/v1/rpc/resolve_content_redirect',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ p_slug: 'old-plan' }),
        cache: 'no-store',
      })
    );
  });

  it('reports a successful no-answer separately from a failed read', async () => {
    await expect(
      fetchContentRedirect('current-page', {
        url: 'https://project.supabase.co/',
        key: 'publishable',
        fetchImpl: vi.fn().mockResolvedValue(respond(null)),
      })
    ).resolves.toEqual({ ok: true, destination: null });
  });

  it('does not follow a destination the page route cannot render', async () => {
    await expect(
      fetchContentRedirect('old-plan', {
        url: 'https://project.supabase.co',
        key: 'publishable',
        fetchImpl: vi.fn().mockResolvedValue(respond('about')),
      })
    ).resolves.toEqual({ ok: true, destination: null });
  });

  it('does not treat an HTTP or network failure as a cached answer', async () => {
    await expect(
      fetchContentRedirect('old-plan', {
        url: 'https://project.supabase.co',
        key: 'publishable',
        fetchImpl: vi.fn().mockResolvedValue(respond({ message: 'down' }, 503)),
      })
    ).resolves.toEqual({ ok: false });

    await expect(
      fetchContentRedirect('old-plan', {
        url: 'https://project.supabase.co',
        key: 'publishable',
        fetchImpl: vi.fn().mockRejectedValue(new Error('offline')),
      })
    ).resolves.toEqual({ ok: false });
  });

  it('does not call a host without both public values', async () => {
    const fetchImpl = vi.fn();

    await expect(
      fetchContentRedirect('old-plan', { url: '', key: 'publishable', fetchImpl })
    ).resolves.toEqual({ ok: false });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
