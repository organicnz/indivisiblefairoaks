// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { buildCrmContactSavePayload } from '@/components/visual-edit/crm-contact-save-payload';
import type { CRMContact, CRMContactStatus } from '@/types/unified';

function contact(overrides: Partial<CRMContact> = {}): CRMContact {
  return {
    id: 'c1',
    email: 'test@test.org',
    first_name: 'Test',
    last_name: 'Person',
    phone: '555-0100',
    address: '1 Main St',
    city: 'Sacramento',
    zip_code: '95814',
    district: 'CA-06',
    notes: 'Existing note',
    tags: ['old'],
    status: 'supporter',
    do_not_email: false,
    total_donated_cents: 0,
    source: 'manual',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  } as unknown as CRMContact;
}

describe('buildCrmContactSavePayload', () => {
  it('builds the full contact payload with the supplied status and tags', () => {
    expect(
      buildCrmContactSavePayload(contact(), {
        status: 'active_volunteer' as CRMContactStatus,
        tags: ['old', 'newtag'],
      })
    ).toEqual({
      id: 'c1',
      email: 'test@test.org',
      first_name: 'Test',
      last_name: 'Person',
      phone: '555-0100',
      address: '1 Main St',
      city: 'Sacramento',
      zip_code: '95814',
      district: 'CA-06',
      notes: 'Existing note',
      tags: ['old', 'newtag'],
      status: 'active_volunteer',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });

  it('maps a null district to undefined and preserves the untouched fields', () => {
    const payload = buildCrmContactSavePayload(
      contact({
        district: null,
        phone: null,
        address: null,
        city: null,
        zip_code: null,
        notes: null,
        tags: [],
      }),
      { status: 'donor' as CRMContactStatus, tags: [] }
    );

    expect(payload.district).toBeUndefined();
    expect(payload.phone).toBeNull();
    expect(payload.address).toBeNull();
    expect(payload.city).toBeNull();
    expect(payload.zip_code).toBeNull();
    expect(payload.notes).toBeNull();
    expect(payload.tags).toEqual([]);
    expect(payload.status).toBe('donor');
    expect(payload.updated_at).toBe('2026-01-01T00:00:00Z');
  });
});
