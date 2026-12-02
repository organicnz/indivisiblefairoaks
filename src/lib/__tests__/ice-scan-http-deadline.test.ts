// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fetchCrawlDocument,
  fetchRawPage,
} from '../../../supabase/functions/_shared/ice-scan-http';

function deferredResponse(delayMs: number, init: ResponseInit, body: string | null = null) {
  return async (_input: string | URL | Request, requestInit?: RequestInit) => {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      const signal = requestInit?.signal;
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
    return new Response(body, init);
  };
}

describe('ice scan fetch deadline', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stops a redirect chain at the absolute deadline rather than one budget per hop', async () => {
    const calls: string[] = [];
    const redirect = deferredResponse(100, {
      status: 302,
      headers: { location: 'https://93.184.216.34/start' },
    });
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(String(input));
      return redirect(input, init);
    });

    const started = Date.now();
    await expect(
      fetchRawPage('https://93.184.216.34/start', {
        deadline: started + 250,
        timeoutMs: 12_000,
      })
    ).rejects.toThrow();

    // Four 100 ms hops would be the old per-hop behavior; two or three calls
    // prove the third or fourth hop was refused by the shared deadline.
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls.length).toBeLessThan(4);
    expect(Date.now() - started).toBeLessThan(700);
  });

  it('passes the deadline through the robots lookup and page fetch', async () => {
    const calls: string[] = [];
    const fetchStub = deferredResponse(110, { status: 200 }, '<html></html>');
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(String(input));
      return fetchStub(input, init);
    });

    const started = Date.now();
    await expect(
      fetchCrawlDocument('https://93.184.216.36/start', {
        deadline: started + 150,
        timeoutMs: 8_000,
      })
    ).rejects.toThrow(/fetch deadline/i);

    // The robots fetch consumed most of the budget; the page fetch must not
    // start with less than the transport floor left. Without the deadline the
    // wrapper would make both calls and succeed.
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/robots.txt');
  });
});
