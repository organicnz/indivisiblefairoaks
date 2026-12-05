// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { iceScreenFailureAction } from '../../../supabase/functions/_shared/ice-screen-policy';

describe('AI screen failure policy', () => {
  it('treats an HTTP 400 as the screen deciding about this page', () => {
    expect(iceScreenFailureAction(400)).toBe('reject-page');
  });

  it('does not charge a provider-wide outage to the candidate', () => {
    // The 2026-12 outage: both providers returned 429. Every one of these is a
    // fault on our side of the boundary, so the candidate must be rotated, not
    // charged — otherwise a standing outage exhausts the whole queue.
    for (const status of [401, 403, 408, 429, 500, 502, 503, 504]) {
      expect(iceScreenFailureAction(status)).toBe('rotate');
    }
  });

  it('rotates when there was no response at all', () => {
    // Timeout, DNS failure, connection reset, unreadable body.
    expect(iceScreenFailureAction(null)).toBe('rotate');
  });
});
