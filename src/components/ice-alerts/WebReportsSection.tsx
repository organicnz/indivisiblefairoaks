import { ArrowUpRight, FileText, MapPin, ShieldQuestion, Sparkles } from 'lucide-react';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import { CopyRegion } from '@/components/cms/CopyRegion';
import { visitorReportPlace } from '@/lib/geo/visitor-place';
import { type IceSourceReport, iceSourceKindLabel } from '@/lib/ice-crawl-types';
import { redactSourceReportContacts } from '@/lib/ice-source-report-contact';
import { sourceReportBody } from '@/lib/ice-source-report-display';
import { sourceReportIncidentLocation } from '@/lib/ice-source-report-location-display';
import { sourceReportPlaceLabel } from '@/lib/ice-source-report-place';
import { contactSafeSourceUrl } from '@/lib/ice-source-report-publication';
import { readWebReports } from '@/lib/ice-source-report-reader';
import {
  iceSourceReportArchiveHref,
  iceSourceReportDisplayTitle,
} from '@/lib/ice-source-report-search';

function sourceDate(value: string | null) {
  if (!value) return 'date not stated';
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}

export async function WebReportsSection() {
  await connection();
  const place = visitorReportPlace(await headers());
  const { reports, total, unavailable, localCount } = await readWebReports(place);

  return (
    <section
      id="web-reports"
      aria-labelledby="ice-web-reports-title"
      className="site-shell scroll-mt-28 pb-14 lg:pb-20"
    >
      <div className="border-t border-foreground/20 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <CopyRegion id="ice-rapid-web-reports-intro">
              <div>
                <p className="civic-section-index">Source-attributed web reports</p>
                <h2
                  id="ice-web-reports-title"
                  className="mt-2 max-w-2xl font-display text-4xl font-semibold leading-[0.95] tracking-[-0.045em] sm:text-5xl"
                >
                  Source-attributed reports. Summaries and excerpts, not republished articles.
                </h2>
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  These are reports published by approved public sources. Each card shows the
                  location the source published: the exact street address or intersection when
                  available, otherwise the street name or city and state. Short alerts show the
                  source&apos;s own summary, or a clearly labeled excerpt when the alert is long;
                  longer reports are condensed into an AI-refined digest when this site ingests
                  them, so there is no extra step to read one. Every entry keeps its original URL,
                  source label, publication time, and retrieval time. Phone numbers and email
                  addresses are withheld. Business names may remain as published. Summaries are not
                  independently verified by this chapter, and the source&apos;s own terms may apply.
                  Open the original source for exact wording.
                </p>
              </div>
            </CopyRegion>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 border border-border bg-surface-card px-2.5 py-1.5 font-mono text-[8px] font-bold uppercase tracking-[0.09em] text-muted-foreground">
              <ShieldQuestion className="size-3" aria-hidden="true" />
              Not independently verified
            </span>
            {place && localCount > 0 && (
              <a
                href={iceSourceReportArchiveHref({ ...place, city: '' })}
                className="inline-flex min-h-9 items-center gap-1.5 border border-border bg-surface-card px-3 py-2 text-sm font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-primary"
              >
                Browse {place.stateCode} reports
              </a>
            )}
            {total > 0 && (
              <a
                href="/ice-alerts/web-reports"
                className="inline-flex min-h-9 items-center gap-1.5 border border-border bg-surface-card px-3 py-2 font-mono text-[9px] font-bold uppercase tracking-[0.09em] text-foreground transition-colors hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Browse all {total.toLocaleString('en-US')} source-attributed reports
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        {unavailable ? (
          <p
            role="status"
            className="mt-6 border border-accent/40 bg-accent/10 p-5 text-sm leading-relaxed text-foreground"
          >
            The public source archive is temporarily unavailable. No substitute reports are being
            shown; the live feed, reviewed reports, and historical FOIA map remain separate.
          </p>
        ) : reports.length === 0 ? (
          <p className="mt-6 border border-border bg-surface-card p-5 text-sm leading-relaxed text-muted-foreground">
            {total > 0
              ? `No source reports are on this page, but the archive contains ${total.toLocaleString(
                  'en-US'
                )}. Open the full archive to browse them.`
              : 'No web-source reports have been published yet. An admin can add an approved public source and run the crawler from the admin panel.'}
          </p>
        ) : (
          <>
            {place && (
              <p className="mt-5 text-sm text-muted-foreground">
                {localCount > 0
                  ? `Showing ${place.stateCode} reports first based on your approximate location.`
                  : `No published reports for ${place.stateCode} yet. Showing nationwide reports.`}
              </p>
            )}
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {reports.map((report) => (
                <WebReportCard key={report.id} report={report} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function WebReportCard({ report }: { report: IceSourceReport }) {
  const place = sourceReportPlaceLabel(report.city, report.state_code);
  const displayTitle = iceSourceReportDisplayTitle(report);
  const rawSourceTitle = report.source_title?.normalize('NFKC').replace(/\s+/g, ' ').trim() ?? '';
  const safeSourceTitle = rawSourceTitle
    ? iceSourceReportDisplayTitle({ ...report, title: rawSourceTitle })
    : '';
  const showSourceTitle = Boolean(safeSourceTitle) && safeSourceTitle !== displayTitle;
  const location = sourceReportIncidentLocation(report);
  const body = sourceReportBody(report);
  const sourceUrl = contactSafeSourceUrl(report.source_url);

  return (
    <article data-place={place} className="border border-border bg-surface-card p-5">
      <div className="flex flex-wrap items-center gap-1.5">
        {body ? (
          <span
            className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] ${
              body.kind === 'digest'
                ? 'border-accent/35 bg-accent/5 text-accent'
                : 'border-border bg-background text-muted-foreground'
            }`}
          >
            {body.kind === 'digest' ? (
              <Sparkles className="size-2.5" aria-hidden="true" />
            ) : (
              <FileText className="size-2.5" aria-hidden="true" />
            )}
            {body.label}
          </span>
        ) : null}
        <span className="border border-border bg-background px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          {iceSourceKindLabel(report.kind)}
        </span>
        <span className="font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          {place}
        </span>
      </div>

      <h3 className="mt-3 font-display text-2xl font-semibold leading-tight tracking-[-0.03em]">
        {displayTitle}
      </h3>
      {showSourceTitle ? (
        <p className="mt-1 break-words font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          Source page: {safeSourceTitle}
        </p>
      ) : null}
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        <a
          href={sourceUrl || undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {redactSourceReportContacts(report.source_name)}
        </a>
        <span aria-hidden="true">/</span>
        <span>Published {sourceDate(report.source_published_at)}</span>
        <span aria-hidden="true">/</span>
        <span>Retrieved {sourceDate(report.source_retrieved_at)}</span>
      </p>

      <div
        className="mt-3 flex items-start gap-2 border-l-2 border-accent/50 pl-3"
        data-incident-location={location.precision}
      >
        <MapPin className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
        <div>
          <p className="font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {location.precision === 'exact'
              ? 'Exact location'
              : location.precision === 'street'
                ? 'Street location'
                : location.approximate
                  ? 'Approximate location'
                  : 'Incident location'}
          </p>
          <p className="mt-0.5 text-sm font-semibold leading-snug text-foreground">
            {location.exact ?? location.approximate ?? 'Location not stated'}
          </p>
          {location.exact && location.approximate && location.approximate !== location.exact ? (
            <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
              Area: {location.approximate}
            </p>
          ) : null}
        </div>
      </div>

      {body ? (
        <div className="mt-3 border-l-2 border-border pl-3">
          <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">{body.text}</p>
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">{body.note}</p>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <a
          href={sourceUrl || undefined}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.09em] text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Open original source
          <ArrowUpRight className="size-3" aria-hidden="true" />
        </a>
        <span className="font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
          Source record / {report.extraction_method}
        </span>
      </div>
    </article>
  );
}
