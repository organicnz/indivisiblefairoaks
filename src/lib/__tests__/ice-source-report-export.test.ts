// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { IceSourceReport } from '@/lib/ice-crawl-types';
import {
  escapeIceSourceReportXml,
  serializeIceSourceReportsXml,
} from '@/lib/ice-source-report-export';
import { publicSourceReport } from '@/lib/ice-source-report-publication';

const REPORT: IceSourceReport = {
  id: 'report-1',
  source_name: 'Example Source',
  source_url: 'https://example.org/report?x=1&y=2',
  source_title: 'Source title',
  source_published_at: '2026-11-15T20:55:09.000Z',
  source_retrieved_at: '2026-11-16T19:00:00.000Z',
  title: 'Report <headline>',
  text_content: 'Line one & line two\nLine three "quoted".',
  refined_text: null,
  refined_at: null,
  city: 'Sacramento',
  state_code: 'CA',
  kind: 'enforcement',
  extraction_method: 'feed',
  published_at: '2026-11-16T19:00:01.000Z',
  publication_status: 'published',
  provenance: 'crawl',
  rights_status: 'confirmed',
  summary: null,
  discovery_id: null,
};

const PUBLIC_REPORT = publicSourceReport(REPORT);

describe('source report XML export', () => {
  it('escapes XML metacharacters', () => {
    expect(escapeIceSourceReportXml(`<&>"'`)).toBe('&lt;&amp;&gt;&quot;&apos;');
  });

  it('includes attribution fields and readable source text', () => {
    const xml = serializeIceSourceReportsXml([PUBLIC_REPORT], {
      generatedAt: '2026-11-16T20:00:00.000Z',
      filters: {
        query: 'sacramento',
        kind: 'enforcement',
        stateCode: 'CA',
        city: 'Sacramento',
      },
    });

    expect(xml).toContain('<source_name>Example Source</source_name>');
    expect(xml).toContain('<source_url>https://example.org/report?x=1&amp;y=2</source_url>');
    expect(xml).toContain('<source_published_at>2026-11-15T20:55:09.000Z</source_published_at>');
    expect(xml).toContain('<text_content>Line one &amp; line two');
    expect(xml).toContain('Line three &quot;quoted&quot;.');
    expect(xml).toContain('<filter name="query">sacramento</filter>');
    expect(xml).toContain('<filter name="state">CA</filter>');
    expect(xml).toContain('<filter name="city">Sacramento</filter>');
  });

  it('withholds contacts from every exported free-text field', () => {
    const xml = serializeIceSourceReportsXml(
      [
        publicSourceReport({
          ...REPORT,
          source_name: 'News desk 916–555–1212 tipline@example.org',
          source_url: 'https://example.org/story?note=clean&note=tipline@example.org',
          source_title: 'Report 916‑555‑1212',
          title: 'Call 916—555—1212',
          text_content: 'Call 916-555-1212 or email tipline@example.org.',
          refined_text: 'Digest 916-555-1212',
          city: 'Vista 916-555-1212',
          summary: 'Summary tipline@example.org',
        }),
      ],
      {
        generatedAt: '2026-11-16T20:00:00.000Z',
        filters: { query: '', kind: 'all', stateCode: '', city: '' },
      }
    );

    expect(xml).toContain('[phone number withheld]');
    expect(xml).toContain('[email withheld]');
    expect(xml).not.toContain('916–555–1212');
    expect(xml).not.toContain('916‑555‑1212');
    expect(xml).not.toContain('916—555—1212');
    expect(xml).not.toContain('tipline@example.org');
    expect(xml).toContain('https://example.org/story');
  });

  it('carries the backend description for the reading panel', () => {
    const xml = serializeIceSourceReportsXml(
      [
        publicSourceReport({
          ...REPORT,
          source_url: 'https://www.stopice.net/?alert=1',
          text_content: 'ICE agents were seen near the courthouse.',
        }),
      ],
      {
        generatedAt: '2026-11-16T20:00:00.000Z',
        filters: { query: '', kind: 'all', stateCode: '', city: '' },
      }
    );

    expect(xml).toContain('<description>');
    expect(xml).toContain('<label>Source summary</label>');
    expect(xml).toContain('<text>ICE agents were seen near the courthouse.</text>');
  });

  it('emits an empty description when no safe body can be published', () => {
    const xml = serializeIceSourceReportsXml([PUBLIC_REPORT], {
      generatedAt: '2026-11-16T20:00:00.000Z',
      filters: { query: '', kind: 'all', stateCode: '', city: '' },
    });

    expect(xml).toContain('<description />');
  });

  it('emits empty optional elements instead of dropping fields', () => {
    const xml = serializeIceSourceReportsXml(
      [publicSourceReport({ ...REPORT, source_title: null, city: null })],
      {
        generatedAt: '2026-11-16T20:00:00.000Z',
        filters: { query: '', kind: 'all', stateCode: '', city: '' },
      }
    );

    expect(xml).toContain('<source_title />');
    expect(xml).toContain('<city />');
  });
});
