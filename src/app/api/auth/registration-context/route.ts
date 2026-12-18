import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isE2EMode } from '@/lib/e2e-mode';
import { rateLimit } from '@/lib/rate-limit';
import {
  buildRegistrationContextRow,
  isRegistrationEmail,
  normalizeRegistrationEmail,
  registrationClientHintsFromHeaders,
  registrationClientIp,
} from '@/lib/registration-context';
import { readJsonBodyWithLimit } from '@/lib/request-body';
import { createAdminClient } from '@/lib/supabase-server';

const MAX_BODY_BYTES = 8_000;

const clientSchema = z
  .object({
    timezone: z.string().max(80).optional(),
    language: z.string().max(40).optional(),
    languages: z.array(z.string().max(40)).max(8).optional(),
    platform: z.string().max(80).optional(),
    screen: z.string().max(40).optional(),
    viewport: z.string().max(40).optional(),
    devicePixelRatio: z.number().min(0).max(10).optional(),
    touchPoints: z.number().int().min(0).max(100).optional(),
    hardwareConcurrency: z.number().int().min(0).max(256).optional(),
    deviceMemory: z.number().min(0).max(1024).optional(),
    colorScheme: z.enum(['light', 'dark']).optional(),
    uaBrands: z.array(z.string().max(80)).max(12).optional(),
    uaMobile: z.boolean().optional(),
    uaPlatform: z.string().max(80).optional(),
    uaModel: z.string().max(80).optional(),
  })
  .default({});

const locationSchema = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(200_000),
  })
  .nullish();

const bodySchema = z.object({
  email: z.string().trim().email().max(320),
  client: clientSchema,
  location: locationSchema,
});

const NO_STORE = { 'Cache-Control': 'no-store' };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/**
 * Capture the device and location context for a sign-up attempt.
 *
 * Public and best-effort: the browser calls this right before `signUp` /
 * `signInWithOtp`, and the database trigger on `auth.users` reads the row by
 * email when the account is created. The route adds Cloudflare's IP geography
 * and the request's client hints, which the browser cannot see. It never
 * creates an account and never stores a password. The insert is
 * `ON CONFLICT DO NOTHING`, so a repeat call for the same address cannot
 * overwrite the first captured context.
 *
 * `createAdminClient()` is used here because `registration_contexts` has RLS
 * enabled with no anon/authenticated policies: the only writer is this route,
 * and it inserts the bounded, validated row from the schema above.
 */
export async function POST(req: Request) {
  const ip = registrationClientIp(req.headers) ?? 'unknown';
  const limit = rateLimit(`registration-context:${ip}`, 20, 10 * 60 * 1000);
  if (!limit.ok) {
    const response = json({ ok: false, code: 'rate-limited' }, 429);
    response.headers.set('Retry-After', String(limit.retryAfterSec));
    return response;
  }

  const body = await readJsonBodyWithLimit(req, MAX_BODY_BYTES);
  if (!body.ok) {
    return body.code === 'too-large'
      ? json({ ok: false, code: 'too-large' }, 413)
      : json({ ok: false, code: 'invalid-json' }, 400);
  }

  const parsed = bodySchema.safeParse(body.value);
  if (!parsed.success) return json({ ok: false, code: 'invalid' }, 400);

  const email = normalizeRegistrationEmail(parsed.data.email);
  if (!isRegistrationEmail(email)) return json({ ok: false, code: 'invalid' }, 400);

  // Test builds never write registration context rows to a shared database.
  if (isE2EMode()) return new NextResponse(null, { status: 204, headers: NO_STORE });

  const hints = registrationClientHintsFromHeaders(req.headers);
  const client = { ...parsed.data.client, ...hints };
  const row = buildRegistrationContextRow({
    email,
    headers: req.headers,
    client,
    location: parsed.data.location ?? null,
  });

  try {
    const admin = await createAdminClient();
    const { error } = await admin
      .from('registration_contexts')
      .upsert(row, { onConflict: 'email', ignoreDuplicates: true });
    if (error) {
      console.error('[registration-context] insert failed:', error.message);
      return json({ ok: false, code: 'unavailable' }, 503);
    }
  } catch (error) {
    console.error(
      '[registration-context] insert threw:',
      error instanceof Error ? error.message : 'unknown error'
    );
    return json({ ok: false, code: 'unavailable' }, 503);
  }

  return new NextResponse(null, { status: 204, headers: NO_STORE });
}

export async function GET() {
  return json({ ok: false, code: 'method-not-allowed' }, 405);
}
