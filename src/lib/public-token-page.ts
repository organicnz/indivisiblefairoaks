import { NextResponse } from 'next/server';
import { clientKey, rateLimit } from '@/lib/rate-limit';
import { readFormDataWithLimit } from '@/lib/request-body';

/**
 * Shared HTTP plumbing for the public email-token landing pages.
 *
 * `/api/newsletter/confirm` and `/api/crm/unsubscribe` render the same branded
 * 460px page and accept the same UUID token through a query string or a
 * bounded URL-encoded form. This module owns that shared transport layer:
 *
 * - the no-index, no-store HTML document shell (`tokenPageResponse`);
 * - the no-index header object for non-HTML responses such as RFC 8058 204s;
 * - the UUID shape check and 20-per-10-minute per-IP rate-limit gate
 *   (`publicTokenRequestGate`), delegating key derivation and bucket storage
 *   to `clientKey` and `rateLimit` in `src/lib/rate-limit.ts`;
 * - bounded form parsing and token/confirmation-marker extraction
 *   (`readPublicTokenForm`), delegating size-limited body reading to
 *   `readFormDataWithLimit` in `src/lib/request-body.ts`.
 *
 * It deliberately does not own either route's contact lookup, token expiry or
 * confirmation state rules, consent writes, activity log rows, authorization
 * (both routes are public), route-specific page copy, route-specific 404/410/
 * 500 handling or the 204 auto-confirm policy. Callers keep those decisions and
 * pass their own scope and copy into the gate/form helpers.
 */

const TOKEN_PAGE_PREFIX =
  '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><meta name="robots" content="noindex,nofollow" /><title>Indivisible Fair Oaks-Carmichael</title></head><body style="margin:0;background:#0F172A;font-family:system-ui,-apple-system,sans-serif;color:#E2E8F0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;"><div style="max-width:460px;text-align:center;"><div style="font-size:11px;font-weight:800;letter-spacing:0.2em;text-transform:uppercase;color:#60A5FA;margin-bottom:12px;">Indivisible Fair Oaks-Carmichael</div>';
const TOKEN_PAGE_SUFFIX = '</div></body></html>';

export const PUBLIC_TOKEN_NO_INDEX_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TOKEN_FORM_BODY_BYTES = 8_192;

/** Build the shared no-index, no-store public token page response. */
export function tokenPageResponse(body: string, status = 200): NextResponse {
  return new NextResponse(`${TOKEN_PAGE_PREFIX}${body}${TOKEN_PAGE_SUFFIX}`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...PUBLIC_TOKEN_NO_INDEX_HEADERS,
    },
  });
}

export type PublicTokenGateResult =
  | { ok: true; token: string }
  | { ok: false; response: NextResponse };

/**
 * Apply the shared per-IP rate limit and UUID token-shape check.
 *
 * The rate limit runs before the token check, matching both routes' original
 * order so a flood of malformed tokens still consumes the same bucket. The
 * caller owns the invalid-link copy and every database decision after this
 * gate.
 */
export function publicTokenRequestGate(
  req: Request,
  {
    scope,
    token,
    invalidMessage,
  }: {
    scope: string;
    token: string | null | undefined;
    invalidMessage: string;
  }
): PublicTokenGateResult {
  const gate = rateLimit(clientKey(req.headers, scope), 20, 600_000);
  if (!gate.ok) {
    return {
      ok: false,
      response: new NextResponse('Too many requests. Please retry shortly.', {
        status: 429,
        headers: { 'Retry-After': String(gate.retryAfterSec) },
      }),
    };
  }
  if (!token || !UUID_RE.test(token)) {
    return {
      ok: false,
      response: new NextResponse(invalidMessage, { status: 400 }),
    };
  }
  return { ok: true, token };
}

export type PublicTokenFormResult =
  | { ok: true; token: string | null; confirmed: boolean }
  | { ok: false; response: NextResponse };

/**
 * Read an optional URL-encoded token form with the shared 8 KiB ceiling.
 *
 * A body token overrides the query token when non-empty, exactly as both
 * routes already accepted it; a missing/invalid form only rejects when the
 * declared content type is URL-encoded. Non-form content types keep the query
 * token and leave `confirmed` false, so callers can decide whether an empty
 * RFC 8058 POST is an auto-confirm (unsubscribe) or an error (confirm).
 */
export async function readPublicTokenForm(
  req: Request,
  initialToken: string | null
): Promise<PublicTokenFormResult> {
  let token = initialToken;
  let confirmed = false;
  const contentType = req.headers.get('content-type') || '';

  if (contentType.includes('application/x-www-form-urlencoded')) {
    const body = await readFormDataWithLimit(req, MAX_TOKEN_FORM_BODY_BYTES);
    if (!body.ok) {
      return {
        ok: false,
        response: new NextResponse(
          body.code === 'too-large' ? 'Request body too large.' : 'Invalid form.',
          { status: body.code === 'too-large' ? 413 : 400 }
        ),
      };
    }
    const form = body.value;
    const fromBody = form.get('token');
    if (typeof fromBody === 'string' && fromBody) token = fromBody;
    confirmed = form.get('confirm') === '1';
  }

  return { ok: true, token, confirmed };
}
