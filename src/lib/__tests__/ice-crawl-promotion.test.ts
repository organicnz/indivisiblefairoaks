// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { type IceCrawlStore, promoteDiscoveryReport } from '@/lib/ice-crawl-store';

const DIGEST = [
  'Federal immigration agents detained five people in Vista, California, during an operation, officials said.',
  'The agency said the action followed a months-long inquiry. No one was injured, and the source did not identify those detained.',
].join('\n\n');

function fakeStore(result: {
  data: Array<{ id: string }> | null;
  error: { message: string } | null;
}) {
  const update = vi.fn();
  const builder = {
    update: vi.fn((payload: unknown) => {
      update(payload);
      return builder;
    }),
    eq: vi.fn(() => builder),
    not: vi.fn(() => builder),
    select: vi.fn(async () => result),
  };
  const store = { from: vi.fn(() => builder) } as unknown as IceCrawlStore;
  return { store, update };
}

describe('discovery report promotion', () => {
  it('carries the validated discovery digest into the promoted row', async () => {
    const { store, update } = fakeStore({ data: [{ id: 'report-1' }], error: null });

    const promoted = await promoteDiscoveryReport(
      store,
      'report-1',
      'Full source text on the page. '.repeat(20),
      DIGEST
    );

    expect(promoted).toBe(true);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        refined_text: DIGEST,
        refined_at: expect.any(String),
        summary: null,
        provenance: 'crawl',
        rights_status: 'confirmed',
        extraction_method: 'html',
      })
    );
  });

  it('does not invent a digest when the discovery row has none', async () => {
    const { store, update } = fakeStore({ data: [{ id: 'report-1' }], error: null });

    await promoteDiscoveryReport(store, 'report-1', 'Full source text. '.repeat(20), null);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ refined_text: null, refined_at: null })
    );
  });
});
