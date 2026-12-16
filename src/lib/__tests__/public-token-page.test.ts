// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rateLimit = vi.hoisted(() => vi.fn());
const clientKey = vi.hoisted(() => vi.fn());

vi.mock('@/lib/rate-limit', () => ({ clientKey, rateLimit }));

import {
  PUBLIC_TOKEN_NO_INDEX_HEADERS,
  publicTokenRequestGate,
  readPublicTokenForm,
  tokenPageResponse,
} from '@/lib/public-token-page';

const TOKEN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const SHELL_PREFIX =
  '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="robots" content="noindex,nofollow" /><title>Indivisible Fair Oaks-Carmichael</title></head><body style="margin:0;background:#0F172A;font-family:system-ui,-apple-system,sans-serif;color:#E2E8F0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;"><div style="max-width:460px;text-align:center;"><div style="font-size:11px;font-weight:800;letter-spacing:0.2em;text-transform:uppercase;color:#60A5FA;margin-bottom:12px;">Indivisible Fair Oaks-Carmichael</div>';

function request(url = 'https://site.test/api/crm/unsubscribe?token=abc', init?: RequestInit) {
  return new Request(url, init);
}

function brokenFormRequest() {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error('stream failed'));
    },
  });
  return new Request('https://site.test/api/crm/unsubscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
    duplex: 'half',
  } as RequestInit & { duplex: 'half' });
}

describe('tokenPageResponse', () => {
  it('renders the shared branded shell with no-index and no-store headers', async () => {
    const res = tokenPageResponse('<h1>Confirm</h1>');
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(body).toBe(`${SHELL_PREFIX}<h1>Confirm</h1></div></body></html>`);
  });

  it('keeps the shared headers when a route renders an error status', async () => {
    const res = tokenPageResponse('<p>Expired</p>', 410);

    expect(res.status).toBe(410);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await res.text()).toBe(`${SHELL_PREFIX}<p>Expired</p></div></body></html>`);
  });

  it('exports the no-index header used by non-page responses', () => {
    expect(PUBLIC_TOKEN_NO_INDEX_HEADERS).toEqual({
      'X-Robots-Tag': 'noindex, nofollow',
    });
  });
});

describe('publicTokenRequestGate', () => {
  beforeEach(() => {
    rateLimit.mockReset();
    clientKey.mockReset();
    clientKey.mockReturnValue('scoped-key');
    rateLimit.mockReturnValue({ ok: true, retryAfterSec: 0 });
  });

  it('scopes the rate-limit key and applies the shared budget', () => {
    const req = request();
    const result = publicTokenRequestGate(req, {
      scope: 'newsletter-confirm',
      token: TOKEN,
      invalidMessage: 'Invalid confirmation link.',
    });

    expect(result).toEqual({ ok: true, token: TOKEN });
    expect(clientKey).toHaveBeenCalledWith(req.headers, 'newsletter-confirm');
    expect(rateLimit).toHaveBeenCalledWith('scoped-key', 20, 600_000);
  });

  it('accepts uppercase UUID letters', () => {
    expect(
      publicTokenRequestGate(request(), {
        scope: 'crm-unsubscribe',
        token: TOKEN.toUpperCase(),
        invalidMessage: 'Invalid unsubscribe link.',
      })
    ).toEqual({ ok: true, token: TOKEN.toUpperCase() });
  });

  it('returns the rate-limit response and retry-after header before checking the token', async () => {
    rateLimit.mockReturnValue({ ok: false, retryAfterSec: 90 });

    const result = publicTokenRequestGate(request(), {
      scope: 'crm-unsubscribe',
      token: 'not-a-uuid',
      invalidMessage: 'Invalid unsubscribe link.',
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected rate-limit refusal');
    expect(result.response.status).toBe(429);
    expect(result.response.headers.get('retry-after')).toBe('90');
    expect(await result.response.text()).toBe('Too many requests. Please retry shortly.');
  });

  it.each([
    ['missing', null],
    ['empty', ''],
    ['malformed', 'not-a-uuid'],
    ['too short', '3f2504e0-4f89-41d3-9a0c-0305e82c330'],
  ])('rejects a %s token with the caller copy', (_label, token) => {
    const result = publicTokenRequestGate(request(), {
      scope: 'newsletter-confirm',
      token,
      invalidMessage: 'Invalid confirmation link.',
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected UUID refusal');
    expect(result.response.status).toBe(400);
    return expect(result.response.text()).resolves.toBe('Invalid confirmation link.');
  });
});

describe('readPublicTokenForm', () => {
  it('ignores token and marker fields in a non-form content type', async () => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/crm/unsubscribe?token=query-token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'body-token', confirm: '1' }),
      }),
      'query-token'
    );

    expect(result).toEqual({ ok: true, token: 'query-token', confirmed: false });
  });

  it('keeps the query token when the URL-encoded body has neither token nor marker', async () => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/crm/unsubscribe?token=query-token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'other=value',
      }),
      'query-token'
    );

    expect(result).toEqual({ ok: true, token: 'query-token', confirmed: false });
  });

  it('accepts the empty RFC 8058 URL-encoded post with the query token', async () => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/crm/unsubscribe?token=query-token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      }),
      'query-token'
    );

    expect(result).toEqual({ ok: true, token: 'query-token', confirmed: false });
  });

  it('reads a body token and the exact confirm=1 marker', async () => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/newsletter/confirm?token=query-token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: 'body-token', confirm: '1' }).toString(),
      }),
      'query-token'
    );

    expect(result).toEqual({ ok: true, token: 'body-token', confirmed: true });
  });

  it('keeps the query token when the body token is blank', async () => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/newsletter/confirm?token=query-token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: '', confirm: '1' }).toString(),
      }),
      'query-token'
    );

    expect(result).toEqual({ ok: true, token: 'query-token', confirmed: true });
  });

  it.each(['0', 'true', 'yes'])('does not treat confirm=%s as the marker', async (value) => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/newsletter/confirm?token=query-token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: 'body-token', confirm: value }).toString(),
      }),
      'query-token'
    );

    expect(result).toEqual({ ok: true, token: 'body-token', confirmed: false });
  });

  it('returns 413 when the URL-encoded body exceeds the shared ceiling', async () => {
    const result = await readPublicTokenForm(
      request('https://site.test/api/crm/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `token=${'x'.repeat(8_200)}`,
      }),
      null
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected oversized form refusal');
    expect(result.response.status).toBe(413);
    await expect(result.response.text()).resolves.toBe('Request body too large.');
  });

  it('returns 400 when the bounded form body cannot be read', async () => {
    const result = await readPublicTokenForm(brokenFormRequest(), null);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected invalid form refusal');
    expect(result.response.status).toBe(400);
    await expect(result.response.text()).resolves.toBe('Invalid form.');
  });
});
