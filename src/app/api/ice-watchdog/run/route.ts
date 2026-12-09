import { NextResponse } from 'next/server';
import { isE2EMode } from '@/lib/e2e-mode';
import { env } from '@/lib/env';
import { runIceWatchdog } from '@/lib/ice-watchdog-run';

export const maxDuration = 30;

const NO_STORE = { 'Cache-Control': 'no-store' };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function authorized(req: Request) {
  const secret = env.CRON_SECRET;
  if (!secret) return null;
  return req.headers.get('authorization') === `Bearer ${secret}`;
}

/**
 * Application-side watchdog tick.
 *
 * pg_cron calls this every twenty minutes beside the crawl and scan schedules.
 * It requeues overdue exhausted candidates, refreshes the durable crawl
 * alerts, and advances `ice_watchdog_state` so `/api/health` can distinguish a
 * silent verifier from a silent pipeline. GitHub's scheduled workflow remains
 * the independent auditor: it checks the same views, wakes the scanner, and
 * owns the provider-quota channel.
 *
 * POST only, with the same bearer `CRON_SECRET` as the other scheduled routes.
 */
export async function POST(req: Request) {
  const allowed = authorized(req);
  if (allowed === null) return json({ ok: false, code: 'cron-not-configured' }, 503);
  if (!allowed) return json({ ok: false, code: 'unauthorized' }, 401);

  if (isE2EMode()) return json({ ok: true, skipped: 'test-build' });

  const serviceKey = env.SUPABASE_SECRET_KEY;
  if (!serviceKey) return json({ ok: false, code: 'watchdog-not-configured' }, 503);

  try {
    const result = await runIceWatchdog({
      supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
      serviceKey,
    });
    return json(result, result.ok ? 200 : 500);
  } catch (error) {
    return json(
      {
        ok: false,
        code: 'watchdog-failed',
        error: error instanceof Error ? error.message : 'Watchdog failed.',
      },
      500
    );
  }
}
