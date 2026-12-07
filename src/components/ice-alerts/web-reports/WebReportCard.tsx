import { ArrowUpRight, FileText, MapPin, Sparkles } from 'lucide-react';
import { iceSourceKindLabel } from '@/lib/ice-crawl-types';
import { redactSourceReportContacts } from '@/lib/ice-source-report-contact';
import { sourceReportIncidentLocation } from '@/lib/ice-source-report-location-display';
import { sourceReportPlaceLabel } from '@/lib/ice-source-report-place';
import { contactSafeSourceUrl, type PublicSourceReport } from '@/lib/ice-source-report-publication';
import { iceSourceReportDisplayTitle } from '@/lib/ice-source-report-search';

function sourceDate(value: string | null) {
  if (!value) return 'date not stated';
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}

export function WebReportCard({ report }: { report: PublicSourceReport }) {
  const place = sourceReportPlaceLabel(report.city, report.state_code);
  const displayTitle = iceSourceReportDisplayTitle(report);
  const rawSourceTitle = report.source_title?.normalize('NFKC').replace(/\s+/g, ' ').trim() ?? '';
  const safeSourceTitle = rawSourceTitle
    ? iceSourceReportDisplayTitle({ ...report, title: rawSourceTitle })
    : '';
  const showSourceTitle = Boolean(safeSourceTitle) && safeSourceTitle !== displayTitle;
  const location = sourceReportIncidentLocation(report);
  const body = report.description;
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
