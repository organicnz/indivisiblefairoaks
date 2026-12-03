// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import fc from 'fast-check';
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
    expect(body?.note).toContain('incident location is shown');
    expect(body?.note).toContain('phone numbers and email addresses are withheld');
    expect(body?.note).not.toContain('Street addresses');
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

  it('keeps the published address and redacts only phone numbers and emails', () => {
    const body = sourceReportBody(
      report({
        text_content:
          'ICE agents were seen at 123 Main St, Vista, CA 92083. Call 916-555-1212 or email tipline@example.org.',
      })
    );

    expect(body?.text).toBe(
      'ICE agents were seen at 123 Main St, Vista, CA 92083. Call [phone number withheld] or email [email withheld].'
    );
    expect(body?.text).not.toContain('[street address withheld]');
    expect(body?.text).not.toContain('[ZIP code withheld]');
  });

  it('keeps an address in a stored digest and still withholds contact details', () => {
    const source = `${SOURCE} The operation happened at 123 Main St. Residents can call 916-555-1212.`;
    const digest = `${DIGEST}\n\nThe incident took place at 123 Main St, officials said. Residents can call 916-555-1212 with information.`;

    const body = sourceReportBody(report({ text_content: source, refined_text: digest }));
    expect(body?.kind).toBe('digest');
    expect(body?.text).toContain('123 Main St');
    expect(body?.text).toContain('[phone number withheld]');
    expect(body?.text).not.toContain('916-555-1212');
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

  it('redacts contacts from the source-name attribution note', () => {
    const body = sourceReportBody(
      report({
        text_content: 'ICE agents were seen at 123 Main St, Vista, CA.',
        source_name: 'News desk 916–555–1212 tipline@example.org',
      })
    );

    expect(body?.note).toContain('[phone number withheld]');
    expect(body?.note).toContain('[email withheld]');
    expect(body?.note).not.toContain('916–555–1212');
    expect(body?.note).not.toContain('tipline@example.org');
  });

  it('returns no body for an empty record', () => {
    expect(sourceReportBody(report({ text_content: '   ' }))).toBeNull();
  });
});

describe('source report body privacy invariants', () => {
  it('never emits a phone or email in a rendered body', () => {
    const contact = fc.oneof(
      fc.emailAddress(),
      fc.stringMatching(/^[2-9]\d{2}[-. ]?[2-9]\d{2}[-. ]\d{4}$/),
      fc.stringMatching(/^\+1 \(\d{3}\) \d{3}-\d{4}$/),
      fc.constantFrom('916–555–1212', '916—555—1212', '916‑555‑1212')
    );

    fc.assert(
      fc.property(contact, fc.string({ maxLength: 30 }), (details, prose) => {
        const body = sourceReportBody(
          report({
            text_content: `${prose} ${details} ICE agents were seen at 123 Main St.`,
            source_name: `News desk ${details}`,
          })
        );
        const shown = body?.text ?? '';

        expect(shown).not.toContain(details);
        expect(body?.note ?? '').not.toContain(details);
        expect(shown).not.toMatch(/[^\s@]+@[^\s@]+\.[a-z]{2,}/i);
        expect(shown).not.toMatch(/\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/);
      }),
      { numRuns: 100, seed: 20261203 }
    );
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

  it('renders the shared body projection and the exact-or-approximate location', () => {
    expect(card).toContain('sourceReportBody');
    expect(card).toContain('sourceReportIncidentLocation');
    expect(card).toContain('Exact location');
    expect(card).toContain('Approximate location');
    expect(card).toContain('data-incident-location');
    expect(card).not.toContain('street address withheld');
  });

  it('renders no refine control', () => {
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
