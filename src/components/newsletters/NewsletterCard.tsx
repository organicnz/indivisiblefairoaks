'use client';

import { PenLine, Trash2 } from 'lucide-react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { NewsletterCardBody } from '@/components/newsletters/NewsletterCardBody';
import { NewsletterCardFooter } from '@/components/newsletters/NewsletterCardFooter';
import { DataPoint } from '@/components/ui/DataPoint';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';
import type { NewsletterRow } from '@/lib/queries/civic';

type NewsletterCardProps = {
  newsletter: NewsletterRow;
  dataPoints: Record<string, string>;
  isAdmin: boolean;
  onEdit: (newsletter: NewsletterRow) => void;
  onDelete: (slug: string, title: string) => void;
  searchQuery?: string;
};

export function NewsletterCard({
  newsletter,
  dataPoints,
  isAdmin,
  onEdit,
  onDelete,
  searchQuery,
}: NewsletterCardProps) {
  const issue = newsletterIssuePresentation({
    body: newsletter.body,
    pdfUrl: newsletter.pdf_url,
    archiveUrl: newsletter.archive_url,
  });

  const adminActions = isAdmin ? (
    <div className="ml-1 inline-flex items-center gap-2 border border-border bg-surface-muted px-2 py-0.5">
      <button
        type="button"
        onClick={() => onEdit(newsletter)}
        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-accent-gold transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-gold"
        title="Edit this bulletin"
      >
        <PenLine size={11} aria-hidden="true" />
        <DataPoint name="news.admin.btn_edit" as="span" initialData={dataPoints}>
          Edit
        </DataPoint>
      </button>
      <span className="text-white/20" aria-hidden="true">
        |
      </span>
      <ConfirmAction
        label={`Delete bulletin ${newsletter.title}`}
        message={`Delete bulletin "${newsletter.title}" from archives?`}
        danger
        onConfirm={() => onDelete(newsletter.slug, newsletter.title)}
        idleClassName="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
      >
        <Trash2 size={11} aria-hidden="true" />
        <DataPoint name="news.admin.btn_delete" as="span" initialData={dataPoints}>
          Delete
        </DataPoint>
      </ConfirmAction>
    </div>
  ) : null;

  return (
    <article className="civic-panel civic-card-lift flex flex-col justify-between p-5 hover:border-primary/40">
      <NewsletterCardBody
        dateLabel={newsletter.date_label}
        title={newsletter.title}
        description={newsletter.description}
        topics={newsletter.topics}
        href={`/newsletters/${newsletter.slug}`}
        query={searchQuery}
        dataPoints={dataPoints}
        actions={adminActions}
      />

      <NewsletterCardFooter
        issue={issue}
        pdfUrl={newsletter.pdf_url}
        archiveUrl={newsletter.archive_url}
        href={`/newsletters/${newsletter.slug}`}
        title={newsletter.title}
        dataPoints={dataPoints}
      />
    </article>
  );
}
