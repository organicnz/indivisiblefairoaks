import { ArrowUpRight, ShieldQuestion } from 'lucide-react';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import { CopyRegion } from '@/components/cms/CopyRegion';
import { WebReportCard } from '@/components/ice-alerts/web-reports/WebReportCard';
import { visitorReportPlace } from '@/lib/geo/visitor-place';
import { publicSourceReport } from '@/lib/ice-source-report-publication';
import { readWebReports } from '@/lib/ice-source-report-reader';
import { iceSourceReportArchiveHref } from '@/lib/ice-source-report-search';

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
                <WebReportCard key={report.id} report={publicSourceReport(report)} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
