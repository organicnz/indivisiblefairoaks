// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  env: {
    CRON_SECRET: 'cron-secret',
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
    SUPABASE_SECRET_KEY: 'service-key',
  } as Record<string, string | undefined>,
  runIceWatchdog: vi.fn(),
  isE2EMode: vi.fn(() => false),
}));

vi.mock('@/lib/env', () => ({ env: mocks.env }));
vi.mock('@/lib/e2e-mode', () => ({ isE2EMode: mocks.isE2EMode }));
vi.mock('@/lib/ice-watchdog-run', () => ({ runIceWatchdog: mocks.runIceWatchdog }));

const { POST } = await import('@/app/api/ice-watchdog/run/route');

function request(authorized = true) {
  return new Request('https://site.test/api/ice-watchdog/run', {
    method: 'POST',
    headers: authorized ? { authorization: 'Bearer cron-secret' } : {},
  });
}

function healthyResult() {
  return {
    ok: true,
    failures: [],
    warnings: [],
    ownerActions: [],
    heartbeat: '2026-12-09T12:00:00.000Z',
    heartbeatWritten: true,
    crawlStatus: 'ok',
    requeue: { requeued: 2, skipped: 0 },
    overdueExhausted: 0,
    alerts: { raised: [], resolved: ['ice-discoveries-exhausted'] },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.env.CRON_SECRET = 'cron-secret';
  mocks.isE2EMode.mockReturnValue(false);
  mocks.runIceWatchdog.mockResolvedValue(healthyResult());
});

describe('POST /api/ice-watchdog/run', () => {
  it('rejects a caller without the cron secret', async () => {
    const response = await POST(request(false));

    expect(response.status).toBe(401);
    expect(mocks.runIceWatchdog).not.toHaveBeenCalled();
  });

  it('runs the pass with the configured credentials and returns its result', async () => {
    const response = await POST(request());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(mocks.runIceWatchdog).toHaveBeenCalledWith({
      supabaseUrl: 'https://test.supabase.co',
      serviceKey: 'service-key',
    });
    expect(body).toMatchObject({ ok: true, heartbeatWritten: true, crawlStatus: 'ok' });
    expect(body.requeue).toEqual({ requeued: 2, skipped: 0 });
  });

  it('answers 500 when the pass reports a failure', async () => {
    mocks.runIceWatchdog.mockResolvedValue({
      ...healthyResult(),
      ok: false,
      failures: ['discovery requeue failed: HTTP 404'],
    });

    const response = await POST(request());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body.ok).toBe(false);
  });

  it('is a 503 when the service key is missing', async () => {
    const previous = mocks.env.SUPABASE_SECRET_KEY;
    mocks.env.SUPABASE_SECRET_KEY = '';
    try {
      const response = await POST(request());
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ code: 'watchdog-not-configured' });
      expect(mocks.runIceWatchdog).not.toHaveBeenCalled();
    } finally {
      mocks.env.SUPABASE_SECRET_KEY = previous;
    }
  });

  it('is a 503, not a 401, when no cron secret is configured', async () => {
    mocks.env.CRON_SECRET = '';
    try {
      const response = await POST(request());
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ code: 'cron-not-configured' });
      expect(mocks.runIceWatchdog).not.toHaveBeenCalled();
    } finally {
      mocks.env.CRON_SECRET = 'cron-secret';
    }
  });

  it('skips the pass entirely in an e2e build', async () => {
    mocks.isE2EMode.mockReturnValue(true);

    const response = await POST(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ ok: true, skipped: 'test-build' });
    expect(mocks.runIceWatchdog).not.toHaveBeenCalled();
  });
});
