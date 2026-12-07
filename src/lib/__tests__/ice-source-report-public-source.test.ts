// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { IceSourceReport } from '@/lib/ice-crawl-types';
import { publicSourceReport } from '@/lib/ice-source-report-publication';

const SOURCE =
  'ICE Los Angeles arrested 12 people during an operation on Tuesday after a months-long investigation, the agency said.';
const DIGEST = [
  'Federal immigration agents detained 12 people in Los Angeles on Tuesday during an operation, officials said.',
  'Investigators described the operation as the result of a six-month inquiry. No one was injured in the arrests, the agency said.',
  'The source did not identify the people taken into custody or describe the charges they may face.',
].join('\n\n');

function row(overrides: Partial<IceSourceReport> = {}): IceSourceReport {
  return {
    id: 'source-report-1',
    source_name: 'Stop ICE Alerts Network',
    source_url: 'https://www.stopice.net/?alert=1796275818018',
    source_title: null,
    source_published_at: null,
    source_retrieved_at: '2026-12-01T00:00:00.000Z',
    title: 'Source report',
    text_content: SOURCE,
    refined_text: null,
    refined_at: null,
    city: 'Los Angeles',
    state_code: 'CA',
    kind: 'enforcement',
    extraction_method: 'feed',
    published_at: '2026-12-01T00:00:00.000Z',
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    summary: null,
    discovery_id: null,
    ...overrides,
  };
}

describe('public source report description', () => {
  it('projects a stored digest as the reading description', () => {
    const report = publicSourceReport(row({ refined_text: DIGEST }));

    expect(report.description).toMatchObject({
      kind: 'digest',
      label: 'AI digest',
      text: DIGEST,
    });
    expect(report.description?.note).toContain('AI-generated digest');
  });

  it('falls back to the labeled publisher summary when the digest is not grounded', () => {
    const report = publicSourceReport(row({ refined_text: SOURCE }));

    expect(report.description).toMatchObject({
      kind: 'source',
      label: 'Source summary',
      text: SOURCE,
    });
    expect(report.description?.note).toContain(
      'Source summary published by Stop ICE Alerts Network'
    );
  });

  it('keeps a discovery summary available as the description', () => {
    const report = publicSourceReport(
      row({
        provenance: 'discovery',
        extraction_method: 'ai',
        summary: DIGEST,
        text_content: `${DIGEST}\n\nAttributed summary from Example News.`,
        source_url: 'https://example.com/story',
        source_name: 'Example News',
      })
    );

    expect(report.description).toMatchObject({ kind: 'digest', text: DIGEST });
    expect(report.description?.note).toContain('discovery pipeline');
  });

  it('withholds contacts in the description while keeping the published address', () => {
    const report = publicSourceReport(
      row({
        text_content:
          'ICE agents were seen at 123 Main St, Vista, CA 92083. Call 916-555-1212 or email tipline@example.org.',
      })
    );

    expect(report.description?.text).toContain('123 Main St');
    expect(report.description?.text).toContain('[phone number withheld]');
    expect(report.description?.text).toContain('[email withheld]');
    expect(JSON.stringify(report.description)).not.toContain('916-555-1212');
    expect(JSON.stringify(report.description)).not.toContain('tipline@example.org');
  });

  it('keeps a stored digest valid after contact redaction', () => {
    const source = `${SOURCE} Residents can call 916-555-1212 with information.`;
    const digest = `${DIGEST}\n\nResidents can call 916-555-1212 with information.`;

    const report = publicSourceReport(row({ text_content: source, refined_text: digest }));

    expect(report.description?.kind).toBe('digest');
    expect(report.description?.text).toContain('[phone number withheld]');
    expect(report.description?.text).not.toContain('916-555-1212');
  });

  it('returns a null description when no safe body can be published', () => {
    expect(
      publicSourceReport(
        row({ extraction_method: 'html', source_url: 'https://example.com/story' })
      ).description
    ).toBeNull();
  });
});
