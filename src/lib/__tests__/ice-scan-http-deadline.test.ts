// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchRawPage } from '../../../supabase/functions/_shared/ice-scan-http';

const PUBLIC_IP_URL = 'https://93.184.216.34/start';

describe('ice scan fetch deadline', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('bounds a redirect chain with one absolute deadline rather than one per hop', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(String(input));
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 20);
        const signal = init?.signal;
        if (!signal) return;
        const abort = () => {
          clearTimeout(timer);
          reject(new Error('aborted'));
        };
        if (signal.aborted) {
          abort();
          return;
        }
        signal.addEventListener('abort', abort, { once: true });
      });
      return new Response(null, {
        status: 302,
        headers: { location: PUBLIC_IP_URL },
      });
    });

    const started = Date.now();
    await expect(
      fetchRawPage(PUBLIC_IP_URL, { deadline: started + 50, timeoutMs: 12_000 })
    ).rejects.toThrow(/fetch deadline/i);

    expect(Date.now() - started).toBeLessThan(500);
    expect(calls.length).toBeLessThan(4);
  });
});
