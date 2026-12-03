// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sourceReportBody } from '@/lib/ice-source-report-display';
import {
  canRenderSourceSummary,
  MAX_INLINE_SOURCE_SUMMARY_CHARS,
  needsSourceReportDigest,
} from '@/lib/ice-source-report-policy';

const ROOT = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');

const SOURCE =
  'ICE Los Angeles arrested 12 people during an operation on Tuesday after a months-long investigation, the agency said.';
const DIGEST = [
  'Federal immigration agents detained 12 people in Los Angeles on Tuesday during an operation, officials said.',
  'Investigators described the operation as the result of a six-month inquiry. No one was injured in the arrests, the agency said.',
  'The source did not identify the people taken into custody or describe the charges they may face.',
].join('\n\n');

function report(overrides: Record<string, unknown> = {}) {
  return {
    text_content: SOURCE,
    refined_text: null,
    extraction_method: 'feed' as const,
    source_url: 'https://www.stopice.net/?alert=1796275818018',
    source_name: 'Stop ICE Alerts Network',
    provenance: 'crawl' as const,
    summary: null,
    ...overrides,
  } as Parameters<typeof sourceReportBody>[0];
}

describe('source report body projection', () => {
  it('shows a stored, validated digest instead of the source text', () => {
    const body = sourceReportBody(report({ refined_text: DIGEST }));

    expect(body).toMatchObject({ kind: 'digest', label: 'AI digest', text: DIGEST });
    expect(body?.note).toContain('AI-generated digest');
    expect(body?.note).toContain('Street addresses, ZIP codes, and contact details are withheld');
  });

  it('rejects a copied digest and falls back to the source summary', () => {
    const body = sourceReportBody(report({ refined_text: SOURCE }));

    expect(body).toMatchObject({ kind: 'source', label: 'Source summary', text: SOURCE });
    expect(body?.note).toContain('Source summary published by Stop ICE Alerts Network');
  });

  it('renders a clearly labeled excerpt for a long approved alert', () => {
    const long = 'ICE agents were observed near the courthouse and nearby streets. '.repeat(20);
    expect(long.length).toBeGreaterThan(MAX_INLINE_SOURCE_SUMMARY_CHARS);

    const body = sourceReportBody(report({ text_content: long }));

    expect(body).toMatchObject({ kind: 'source', label: 'Source excerpt' });
    expect(body?.text.endsWith('…')).toBe(true);
    expect(body?.text.length).toBeLessThanOrEqual(MAX_INLINE_SOURCE_SUMMARY_CHARS + 1);
    expect(body?.note).toContain('Excerpt from the source summary');
  });

  it('never renders a feed record from an unreviewed publisher', () => {
    expect(sourceReportBody(report({ source_url: 'https://example.com/alert/1' }))).toBeNull();
  });

  it('keeps full-page extracts off the panel without a digest', () => {
    expect(sourceReportBody(report({ extraction_method: 'html' }))).toBeNull();
    expect(sourceReportBody(report({ extraction_method: 'fallback' }))).toBeNull();
    expect(sourceReportBody(report({ extraction_method: 'ai' }))).toBeNull();
  });

  it('normalizes source summaries and removes raw links', () => {
    const body = sourceReportBody(
      report({
        text_content: '  ICE   agents seen at https://example.com/alert  in Vista.  ',
      })
    );

    expect(body).toMatchObject({
      kind: 'source',
      label: 'Source summary',
      text: 'ICE agents seen at in Vista.',
    });
  });

  it('withholds street addresses, phone numbers, and emails from source summaries', () => {
    const body = sourceReportBody(
      report({
        text_content:
          'ICE agents were seen on 420 15th street. Call 916-555-1212 or email tipline@example.org.',
      })
    );

    expect(body).toMatchObject({
      kind: 'source',
      text: 'ICE agents were seen on [street address withheld]. Call [phone number withheld] or email [email withheld].',
    });
  });

  it('withholds a street name and a ZIP code without mistaking the time for a house number', () => {
    const time = sourceReportBody(
      report({ text_content: 'ICE agents were seen at 11 am on Main Street in Vista.' })
    );
    expect(time?.text).toBe('ICE agents were seen at 11 am on [street address withheld] in Vista.');

    const zip = sourceReportBody(
      report({ text_content: 'ICE agents were seen in Vista, CA 92083.' })
    );
    expect(zip?.text).toBe('ICE agents were seen in Vista, CA [ZIP code withheld].');
  });

  it('withholds bare ZIPs and the suffix that used to be missed', () => {
    const bareZip = sourceReportBody(
      report({ text_content: 'ICE agents were seen in Vista 92083.' })
    );
    expect(bareZip?.text).toBe('ICE agents were seen in Vista [ZIP code withheld].');

    const way = sourceReportBody(report({ text_content: 'ICE agents were seen near Main Way.' }));
    expect(way?.text).toBe('ICE agents were seen near [street address withheld].');

    const place = sourceReportBody(report({ text_content: 'ICE agents were seen at Elm Place.' }));
    expect(place?.text).toBe('ICE agents were seen at [street address withheld].');

    const terrace = sourceReportBody(
      report({ text_content: 'ICE agents were seen at 123 Oak Terrace.' })
    );
    expect(terrace?.text).toBe('ICE agents were seen at [street address withheld].');
  });

  it('withholds a suffix-less house number after a location preposition', () => {
    const body = sourceReportBody(report({ text_content: 'ICE agents were seen at 123 Main.' }));

    expect(body?.text).toBe('ICE agents were seen at [street address withheld].');
  });

  it('does not turn ordinary prose into an address', () => {
    const way = sourceReportBody(
      report({ text_content: 'ICE agents were seen on my way to the store.' })
    );
    expect(way?.text).toBe('ICE agents were seen on my way to the store.');

    const noon = sourceReportBody(report({ text_content: 'ICE agents were seen at 12 noon.' }));
    expect(noon?.text).toBe('ICE agents were seen at 12 noon.');
  });

  it('withholds a cross street and the ZIP code in a live-style alert', () => {
    const body = sourceReportBody(
      report({
        text_content:
          'ICE agents were seen near Orange Ave and Main St, Huntington Beach, CA 92648.',
      })
    );

    expect(body?.text).toBe(
      'ICE agents were seen near [street address withheld], Huntington Beach, CA [ZIP code withheld].'
    );
  });

  it('withholds a long street address but keeps the city', () => {
    const body = sourceReportBody(
      report({
        text_content:
          'ICE agents were seen at 1234 West Martin Luther King Junior Boulevard, Oakland.',
      })
    );

    expect(body?.text).toBe('ICE agents were seen at [street address withheld], Oakland.');
  });

  it('returns no body when redaction leaves only a placeholder', () => {
    expect(sourceReportBody(report({ text_content: '1234 Main Street' }))).toBeNull();
  });

  it('shows a discovery summary without rejecting it as copied from its attributed wrapper', () => {
    const body = sourceReportBody(
      report({
        provenance: 'discovery',
        extraction_method: 'ai',
        summary: DIGEST,
        text_content: `${DIGEST}\n\nAttributed summary from Example News. Read the full report at https://example.com/story`,
        source_url: 'https://example.com/story',
        source_name: 'Example News',
      })
    );

    expect(body).toMatchObject({ kind: 'digest', label: 'AI digest', text: DIGEST });
    expect(body?.note).toContain('discovery pipeline');
  });

  it('withholds suffix-less named cross streets and a comma-separated house number', () => {
    const mainOak = sourceReportBody(
      report({ text_content: 'ICE agents were seen near Main and Oak.' })
    );
    expect(mainOak?.text).toBe('ICE agents were seen near [street address withheld].');

    const ampersand = sourceReportBody(
      report({ text_content: 'ICE agents were seen at Main & Oak.' })
    );
    expect(ampersand?.text).toBe('ICE agents were seen at [street address withheld].');

    const mainFifth = sourceReportBody(
      report({ text_content: 'ICE agents were seen at Main and 5th.' })
    );
    expect(mainFifth?.text).toBe('ICE agents were seen at [street address withheld].');

    const city = sourceReportBody(report({ text_content: '123 Main, Vista' }));
    // Nothing but the address remains, so the card has no body rather than a
    // placeholder-only one.
    expect(city).toBeNull();

    const preposition = sourceReportBody(
      report({ text_content: 'ICE agents were seen at 123 Main, Vista' })
    );
    expect(preposition?.text).toBe('ICE agents were seen at [street address withheld], Vista');
  });

  it('withholds standalone street and intersection forms without a preposition', () => {
    const house = sourceReportBody(report({ text_content: 'ICE closed 123 Main' }));
    expect(house?.text).toBe('ICE closed [street address withheld]');

    const pair = sourceReportBody(
      report({ text_content: 'Main and Oak closed during the operation' })
    );
    expect(pair?.text).toBe('[street address withheld] closed during the operation');

    const street = sourceReportBody(report({ text_content: 'Main Street' }));
    expect(street).toBeNull();
  });

  it('keeps an agency pair and a weekday pair readable', () => {
    const agency = sourceReportBody(
      report({ text_content: 'ICE and CBP announced a joint operation on Tuesday.' })
    );
    expect(agency?.text).toBe('ICE and CBP announced a joint operation on Tuesday.');

    const days = sourceReportBody(
      report({ text_content: 'Monday and Tuesday are the scheduled hearing days.' })
    );
    expect(days?.text).toBe('Monday and Tuesday are the scheduled hearing days.');
  });

  it('rejects a discovery summary that carries a link or markup', () => {
    const linked = sourceReportBody(
      report({
        provenance: 'discovery',
        extraction_method: 'ai',
        summary: `${DIGEST} Read more at https://example.com/story`,
        text_content: DIGEST,
      })
    );
    expect(linked).toBeNull();

    const marked = sourceReportBody(
      report({
        provenance: 'discovery',
        extraction_method: 'ai',
        summary: `${DIGEST} <b>Read more</b>`,
        text_content: DIGEST,
      })
    );
    expect(marked).toBeNull();
  });

  it('withholds a cross street even when the alert omits a location preposition', () => {
    const body = sourceReportBody(
      report({
        text_content: 'ICE agents closed Orange Ave and Main St, Huntington Beach, CA 92648.',
      })
    );

    expect(body?.text).toBe(
      'ICE agents closed [street address withheld], Huntington Beach, CA [ZIP code withheld].'
    );
  });

  it('withholds a lowercase cross street after a time without swallowing the report', () => {
    const body = sourceReportBody(
      report({
        text_content: '1 person kidnapped by ice 10:30am n barranca ave and e san bernardino rd',
      })
    );

    expect(body?.text).toBe('1 person kidnapped by ice 10:30am [street address withheld]');
  });

  it('keeps a very short alert after redacting its street', () => {
    const body = sourceReportBody(report({ text_content: 'ice is rapid on shore dr' }));

    expect(body).toMatchObject({
      kind: 'source',
      label: 'Source summary',
      text: 'ice is rapid on [street address withheld]',
    });
  });

  it('withholds cross streets introduced by by or corner of', () => {
    const by = sourceReportBody(
      report({
        text_content:
          'border patrol was reported in front of st clements church by andrews ave and oakland park blvd 11:40am',
      })
    );
    expect(by?.text).toBe(
      'border patrol was reported in front of st clements church by [street address withheld] 11:40am'
    );

    const corner = sourceReportBody(
      report({
        text_content:
          'ice abducted a community member corner of townsite dr and rhea place vista, ca 92083',
      })
    );
    expect(corner?.text).toBe(
      'ice abducted a community member corner of [street address withheld] vista, ca [ZIP code withheld]'
    );
  });

  it('keeps a report readable when a leading count is not a house number', () => {
    const agents = sourceReportBody(
      report({ text_content: '3 ICE agents were seen near Main Street' })
    );
    expect(agents?.text).toBe('3 ICE agents were seen near [street address withheld]');

    const people = sourceReportBody(
      report({ text_content: '3 people were seen near Main Street' })
    );
    expect(people?.text).toBe('3 people were seen near [street address withheld]');

    const protest = sourceReportBody(
      report({ text_content: '12 people arrested at a protest on Main Street' })
    );
    expect(protest?.text).toBe('12 people arrested at a protest on [street address withheld]');
  });

  it('does not withhold a generic "the street"', () => {
    const body = sourceReportBody(
      report({ text_content: 'ICE agents were seen at 11 am on the street' })
    );

    expect(body?.text).toBe('ICE agents were seen at 11 am on the street');
  });

  it('withholds suffix-less ordinal cross streets', () => {
    const near = sourceReportBody(
      report({ text_content: 'ICE agents were seen near 5th and Main' })
    );
    expect(near?.text).toBe('ICE agents were seen near [street address withheld]');

    const corner = sourceReportBody(
      report({
        text_content: 'ICE agents were seen at the corner of 5th and Main Street',
      })
    );
    expect(corner?.text).toBe('ICE agents were seen at the corner of [street address withheld]');
  });

  it('withholds private details from a stored digest too', () => {
    const source = `${SOURCE} Residents can call 916-555-1212 with information.`;
    const digest = `${DIGEST}\n\nResidents can call 916-555-1212 with information, the agency said.`;

    const body = sourceReportBody(report({ text_content: source, refined_text: digest }));
    expect(body?.kind).toBe('digest');
    expect(body?.text).toContain('[phone number withheld]');
    expect(body?.text).not.toContain('916-555-1212');
  });

  it('returns no body for an empty record', () => {
    expect(sourceReportBody(report({ text_content: '   ' }))).toBeNull();
  });
});

describe('source report digest policy', () => {
  it('skips the model for an approved short-alert feed', () => {
    expect(canRenderSourceSummary('https://stopice.net/alert/1')).toBe(true);
    expect(canRenderSourceSummary('https://www.stopice.net/?alert=1')).toBe(true);
    expect(needsSourceReportDigest('feed', 'https://www.stopice.net/?alert=1')).toBe(false);
  });

  it('requires a digest for an unreviewed feed and every full-page report', () => {
    expect(canRenderSourceSummary('https://example.com/alert/1')).toBe(false);
    expect(needsSourceReportDigest('feed', 'https://example.com/alert/1')).toBe(true);
    expect(needsSourceReportDigest('html', 'https://www.stopice.net/?alert=1')).toBe(true);
    expect(needsSourceReportDigest('fallback', 'https://example.com/alert/1')).toBe(true);
  });
});

describe('source report reading-panel wiring', () => {
  const card = read('src/components/ice-alerts/WebReportsSection.tsx');

  it('renders the shared body projection without a refine control', () => {
    expect(card).toContain('sourceReportBody');
    expect(card).toContain('body.label');
    expect(card).toContain('body.note');
    expect(card).not.toContain('WebReportRefinedSummary');
    expect(card).not.toContain('Read AI-refined summary');
    expect(card).not.toContain('/api/ice-source-reports/refine');
    expect(card).not.toContain('isSafeSourceDigest');
  });

  it('has no public on-demand refinement route or component', () => {
    expect(existsSync(new URL('src/app/api/ice-source-reports/refine', ROOT))).toBe(false);
    expect(
      existsSync(new URL('src/components/ice-alerts/web-reports/WebReportRefinedSummary.tsx', ROOT))
    ).toBe(false);
  });

  it('stores digests during ingestion instead of at read time', () => {
    const crawl = read('src/lib/ice-crawl.ts');
    const intake = read('src/lib/ice-crawl-intake.ts');

    expect(crawl).toContain('needsSourceReportDigest');
    expect(crawl).toContain('refined_text: digest');
    expect(crawl).toContain('refined_at: digest ? retrievedAt : null');
    expect(intake).toContain("provenance: 'discovery'");
    expect(intake).toContain('summary,');
    expect(intake).not.toContain('refined_text: summary');
    expect(intake).not.toContain('refined_at: now');
  });
});
