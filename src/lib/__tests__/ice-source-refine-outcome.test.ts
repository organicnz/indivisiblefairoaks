// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refineSourceTextWithAiOutcome } from '@/lib/ice-source-refine';

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SECRET_KEY: 'service-key',
  },
}));

const TEXT =
  'Federal ICE agents arrested twelve people during an enforcement operation in Fair Oaks on Tuesday. '.repeat(
    2
  );

function respondWith(response: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('refine client outcome', () => {
  it('reports a provider fault as no answer, with the status that caused it', async () => {
    respondWith(
      new Response('{"error":"provider-429"}', {
        status: 429,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(refineSourceTextWithAiOutcome({ text: TEXT })).resolves.toEqual({
      kind: 'no-answer',
      status: 429,
    });
  });

  it('reports an unreachable endpoint as no answer with no status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('connection reset')));

    await expect(refineSourceTextWithAiOutcome({ text: TEXT })).resolves.toEqual({
      kind: 'no-answer',
      status: null,
    });
  });

  it('reports a page verdict from a 2xx as an answer', async () => {
    respondWith(
      new Response(JSON.stringify({ isReport: false, text: '' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(refineSourceTextWithAiOutcome({ text: TEXT })).resolves.toEqual({
      kind: 'answered',
      isReport: false,
      text: '',
    });
  });

  it('distinguishes an unusable 2xx body from an outage', async () => {
    // The provider answered, so this is about the page and is chargeable; it is
    // not evidence that the service is down.
    respondWith(
      new Response(JSON.stringify({ unexpected: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(refineSourceTextWithAiOutcome({ text: TEXT })).resolves.toEqual({
      kind: 'unusable-answer',
    });
  });
});
