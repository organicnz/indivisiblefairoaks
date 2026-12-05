// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { IceSourceReport } from '@/lib/ice-crawl-types';
import { contactSafeSourceReport, contactSafeSourceUrl } from '@/lib/ice-source-report-publication';

const REPORT: IceSourceReport = {
  id: 'publication-row',
  source_name: 'News desk 916–555–1212 tipline@example.org',
  source_url: 'https://example.org/story?id=42&email=tipline@example.org',
  source_title: 'Report 916‑555‑1212',
  source_published_at: null,
  source_retrieved_at: '2020-01-01T00:00:00.000Z',
  title: 'Call 916—555—1212',
  text_content: 'Call 916-555-1212 or email tipline@example.org.',
  city: 'Vista 916-555-1212',
  state_code: 'CA',
  kind: 'enforcement',
  extraction_method: 'feed',
  published_at: '2020-01-01T00:00:00.000Z',
  publication_status: 'published',
  provenance: 'crawl',
  rights_status: 'confirmed',
  refined_text: 'Digest 916-555-1212',
  refined_at: null,
  summary: null,
  discovery_id: null,
};

describe('source report publication boundary', () => {
  it('drops a contact-bearing query parameter without breaking the source link', () => {
    expect(contactSafeSourceUrl('https://example.org/story?id=42&email=tipline@example.org')).toBe(
      'https://example.org/story?id=42'
    );
    expect(contactSafeSourceUrl('https://example.org/?alert=1796275818018')).toBe(
      'https://example.org/?alert=1796275818018'
    );
  });

  it('drops a repeated query key when any value carries a contact', () => {
    expect(
      contactSafeSourceUrl('https://example.org/x?note=clean&note=tipline@example.org&id=7')
    ).toBe('https://example.org/x?id=7');
  });

  it('refuses a contact-bearing path or a non-http source URL', () => {
    expect(contactSafeSourceUrl('https://example.org/916-555-1212')).toBe('https://example.org');
    expect(contactSafeSourceUrl('javascript:alert(1)')).toBe('');
    expect(contactSafeSourceUrl('not a URL')).toBe('');
    expect(contactSafeSourceUrl('https://tipline@example.org@evil.example/x')).toBe('');
    expect(contactSafeSourceUrl('https://example.org/tipline%40example.org')).toBe(
      'https://example.org'
    );
  });

  it('sanitizes every text field, including source attribution and URL', () => {
    const safe = contactSafeSourceReport(REPORT);
    const serialized = JSON.stringify(safe);

    expect(safe.id).toBe(REPORT.id);
    expect(safe.source_url).toBe('https://example.org/story?id=42');
    expect(serialized).not.toContain('916–555–1212');
    expect(serialized).not.toContain('916‑555‑1212');
    expect(serialized).not.toContain('916—555—1212');
    expect(serialized).not.toContain('916-555-1212');
    expect(serialized).not.toContain('tipline@example.org');
    expect(serialized).toContain('[phone number withheld]');
    expect(serialized).toContain('[email withheld]');
  });
});
