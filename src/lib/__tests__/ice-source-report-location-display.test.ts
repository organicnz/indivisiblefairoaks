// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CONTACT_PHONES,
  contactArb,
  containsRawContact,
} from '@/lib/__tests__/fixtures/ice-source-report-contact';
import { redactSourceReportContacts } from '@/lib/ice-source-report-contact';
import { sourceReportIncidentLocation } from '@/lib/ice-source-report-location-display';

const VISTA = { city: 'Vista', state_code: 'CA' };

describe('source report incident location', () => {
  it('uses an exact house address when the source publishes one', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'ICE agents were seen at 123 Main St, Vista, CA 92083.',
      })
    ).toEqual({
      precision: 'exact',
      exact: '123 Main St',
      approximate: 'Vista, CA',
    });
  });

  it('uses a source title address before the body', () => {
    expect(
      sourceReportIncidentLocation({
        city: 'Fort Myers',
        state_code: 'FL',
        source_title: 'Source report: 4087 Palm Beach Blvd Fort Myers FL 33916',
        text_content: 'ICE activity was reported this morning.',
      })
    ).toMatchObject({ precision: 'exact', exact: '4087 Palm Beach Blvd' });
  });

  it('keeps an intersection with both street suffixes', () => {
    expect(
      sourceReportIncidentLocation({
        city: 'Huntington Beach',
        state_code: 'CA',
        text_content: 'ICE agents were seen near Orange Ave and Main St.',
      })
    ).toMatchObject({ precision: 'exact', exact: 'Orange Ave and Main St' });
  });

  it('keeps a lowercase address when it has a street suffix', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'ice agents were seen at 123 main st, vista ca yesterday',
      })
    ).toMatchObject({ precision: 'exact', exact: '123 main st' });
  });

  it('keeps lowercase unsuffixed addresses when the format is explicit', () => {
    expect(sourceReportIncidentLocation({ ...VISTA, text_content: 'at 123 main' })).toMatchObject({
      precision: 'exact',
      exact: '123 main',
    });

    expect(
      sourceReportIncidentLocation({ ...VISTA, text_content: '123 main, vista' })
    ).toMatchObject({ precision: 'exact', exact: '123 main' });
  });

  it('never lets contact details become the location', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'tipline@example.org Main Street',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'Call 916-555-1212 Main Street',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });
  });

  it('does not turn injury prose or typographic phone separators into a location', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: '3 injured near Main Street',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'Call 916–555–1212 Main Street',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });
  });

  it('redacts contacts supplied through the city fallback', () => {
    const result = sourceReportIncidentLocation({
      city: 'Call 916–555–1212 or tipline@example.org',
      state_code: 'CA',
      text_content: 'ICE agents were seen nearby.',
    });

    expect(result.approximate).toContain('[phone number withheld]');
    expect(result.approximate).toContain('[email withheld]');
    expect(result.approximate).not.toContain('916–555–1212');
    expect(result.approximate).not.toContain('tipline@example.org');
  });

  it('skips a suffix window with a zip-like prefix and recovers the street', () => {
    expect(
      sourceReportIncidentLocation({
        city: null,
        state_code: null,
        text_content: '123456 Main Street',
      })
    ).toEqual({ precision: 'street', exact: 'Main Street', approximate: null });
  });

  it('does not take an exact address from the AI digest alone', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'ICE agents were seen in Vista on Tuesday.',
        refined_text: 'ICE agents were seen at 123 Main St in Vista, CA.',
      })
    ).toMatchObject({ precision: 'approximate', exact: null });
  });

  it('does not turn a pair of public figures into an intersection', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'Trump and Biden',
      })
    ).toMatchObject({ precision: 'approximate', exact: null });
  });

  it('keeps a named intersection without suffixes', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'ICE agents were seen near Main and Oak.',
      })
    ).toMatchObject({ precision: 'exact', exact: 'Main and Oak' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        title: 'Main and 5th closed during the operation',
      })
    ).toMatchObject({ precision: 'exact', exact: 'Main and 5th' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        title: 'Main and Oak closed during the operation',
      })
    ).toMatchObject({ precision: 'exact', exact: 'Main and Oak' });
  });

  it('keeps a lowercase house address found through the suffix scan', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'parked near 62 civic center pl',
      })
    ).toMatchObject({ precision: 'exact', exact: '62 civic center pl' });
  });

  it('labels a street with no house number as a street approximation', () => {
    expect(sourceReportIncidentLocation({ ...VISTA, text_content: 'Main Street' })).toMatchObject({
      precision: 'street',
      exact: 'Main Street',
    });

    expect(
      sourceReportIncidentLocation({ ...VISTA, text_content: 'ICE closed 123 Main' })
    ).toMatchObject({ precision: 'exact', exact: '123 Main' });

    expect(
      sourceReportIncidentLocation({ ...VISTA, text_content: '123 Main, Vista' })
    ).toMatchObject({ precision: 'exact', exact: '123 Main' });
  });

  it('does not swallow activity prose into a house address', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: '2026 community event on Main Street',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: '5 community members at Main Street',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });
  });

  it('keeps an exact address when the source has no city or state', () => {
    expect(sourceReportIncidentLocation({ text_content: '123 Main St' })).toEqual({
      precision: 'exact',
      exact: '123 Main St',
      approximate: null,
    });

    expect(
      sourceReportIncidentLocation({ city: 'Vista', text_content: '123 Main St' })
    ).toMatchObject({ precision: 'exact', exact: '123 Main St', approximate: 'Vista' });
  });

  it('strips a duplicated city and state from the exact line', () => {
    expect(
      sourceReportIncidentLocation({
        city: 'Bridgeport',
        state_code: 'CT',
        source_title: '232 Golden Hill St Bridgeport CT',
      })
    ).toMatchObject({
      precision: 'exact',
      exact: '232 Golden Hill St',
      approximate: 'Bridgeport, CT',
    });
  });

  it('keeps a house address that is not the start of the sentence', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: '3 ICE agents were seen near Main Street and 123 Main St.',
      })
    ).toMatchObject({ precision: 'exact', exact: '123 Main St' });
  });

  it('falls back to the city and state when there is no street detail', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'ICE and CBP announced a joint operation on Tuesday.',
      })
    ).toEqual({ precision: 'approximate', exact: null, approximate: 'Vista, CA' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'ICE agents were seen at 12 noon on the street.',
      })
    ).toMatchObject({ precision: 'approximate', exact: null });
  });

  it('does not turn a count or a weekday pair into an address', () => {
    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: '3 people were seen near Main Street.',
      })
    ).toMatchObject({ precision: 'street', exact: 'Main Street' });

    expect(
      sourceReportIncidentLocation({
        ...VISTA,
        text_content: 'Monday and Tuesday are the scheduled hearing days.',
      })
    ).toMatchObject({ precision: 'approximate', exact: null });
  });

  it('is explicitly unstated when the source gives no usable place', () => {
    expect(sourceReportIncidentLocation({ text_content: 'ICE agents were seen nearby.' })).toEqual({
      precision: 'unstated',
      exact: null,
      approximate: null,
    });
  });
});

describe('source report location invariants', () => {
  it('never emits an email or phone number as a location', () => {
    fc.assert(
      fc.property(contactArb(), fc.string({ maxLength: 30 }), (contact, prose) => {
        const result = sourceReportIncidentLocation({
          ...VISTA,
          text_content: `${prose} ${contact} Main Street`,
        });
        const shown = [result.exact, result.approximate].filter(Boolean).join(' ');

        expect(shown).not.toContain(contact);
        expect(containsRawContact(shown)).toBe(false);
      }),
      { numRuns: 100, seed: 20261203 }
    );
  });

  it('never treats a six-digit case number as a house number', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100000, max: 999999 }),
        fc.string({ maxLength: 30 }),
        (caseNumber, prose) => {
          const result = sourceReportIncidentLocation({
            ...VISTA,
            text_content: `${prose} ${caseNumber} W Cedar St`,
          });

          expect(result.exact ?? '').not.toMatch(new RegExp(`^${caseNumber}\\b`));
        }
      ),
      { numRuns: 50, seed: 20261203 }
    );
  });
});

describe('source report contact redaction', () => {
  it('keeps the address and ZIP while removing phone numbers and emails', () => {
    const text =
      'ICE agents were seen at 123 Main St, Vista, CA 92083. Call 916-555-1212 or email tipline@example.org.';

    expect(redactSourceReportContacts(text)).toBe(
      'ICE agents were seen at 123 Main St, Vista, CA 92083. Call [phone number withheld] or email [email withheld].'
    );
  });

  it('redacts an email before a phone-shaped local part can split it', () => {
    expect(redactSourceReportContacts('916-555-1212@example.org')).toBe('[email withheld]');
  });

  it('redacts typographic dashes and non-breaking separators', () => {
    for (const phone of CONTACT_PHONES) {
      const redacted = redactSourceReportContacts(`Call ${phone} for information`);
      expect(redacted).toBe('Call [phone number withheld] for information');
    }
  });
});
