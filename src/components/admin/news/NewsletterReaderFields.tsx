import { Archive, FileText } from 'lucide-react';
import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor';
import { NewsFieldHeader } from '@/components/admin/news/NewsFieldHeader';
import { countPersistedGraphemes } from '@/lib/editor/graphemes';
import { editorialBodyToEditorHtml, isBlockHtml } from '@/lib/editorial-body';
import {
  editorialReadingStatsFromHtml,
  editorialReadingStatsFromText,
} from '@/lib/editorial-metrics';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

type NewsletterReaderFieldsProps = {
  body: string;
  pdfUrl: string;
  archiveUrl: string;
  onBodyChange: (value: string) => void;
  onPdfUrlChange: (value: string) => void;
  onArchiveUrlChange: (value: string) => void;
};

/**
 * The public reader destination for a bulletin.
 *
 * A bulletin used to stop at its archive summary and a request-by-email link.
 * These fields let an editor publish the full issue on its own page, or point
 * at a durable PDF / archive copy when one already exists. All three are
 * optional so older summary-only bulletins remain editable.
 *
 * The issue body is the same block document as a page or news post. The
 * newsletter modal used to be the last plain-text editor, so a bulletin could
 * not carry the headings, links, lists, images or calls to action the rest of
 * the site could. `BlockDocumentEditor` is the shared surface now.
 */
export function NewsletterReaderFields({
  body,
  pdfUrl,
  archiveUrl,
  onBodyChange,
  onPdfUrlChange,
  onArchiveUrlChange,
}: NewsletterReaderFieldsProps) {
  const bodyCount = countPersistedGraphemes(body);
  const bodyOverLimit = bodyCount > NEWSLETTER_LIMITS.body;
  // Legacy issues are plain text; stripping angle brackets as markup would
  // drop an address such as <a@example.org> from the count.
  const bodyStats = isBlockHtml(body)
    ? editorialReadingStatsFromHtml(body)
    : editorialReadingStatsFromText(body);

  return (
    <div className="border-t border-border pt-5">
      <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
        <FileText size={14} aria-hidden="true" />
        Reader destination
      </div>
      <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">
        Readers open <span className="font-mono text-[10px]">/newsletters/[slug]</span> from the
        archive card. Add the full issue here, or link a durable PDF or archive copy.
      </p>

      <div className="mt-4">
        <NewsFieldHeader
          as="span"
          label="Full issue"
          count={`${bodyCount}/${NEWSLETTER_LIMITS.body} chars`}
        />
        <div id="civic-news-body" className="mt-2">
          <BlockDocumentEditor
            ariaLabel="Full issue content blocks"
            ariaDescribedBy="civic-news-body-help"
            initialHtml={editorialBodyToEditorHtml(body)}
            onChange={({ html }) => onBodyChange(html)}
            composeHref={null}
          />
        </div>
        <p
          id="civic-news-body-help"
          className="mt-1 text-[10px] leading-relaxed text-muted-foreground"
        >
          {bodyStats.words > 0 ? (
            <span className="font-semibold text-foreground">
              {bodyStats.words} {bodyStats.words === 1 ? 'word' : 'words'} · {bodyStats.minutes} min
              read.{' '}
            </span>
          ) : null}
          Same block editor as pages and news posts: headings, paragraphs, lists, quotes, images,
          buttons and dividers. Legacy plain-text issues open as paragraphs, and the email copy is
          reduced to plain text automatically.
        </p>
        {bodyOverLimit ? (
          <p role="alert" className="mt-1 text-[10px] font-medium text-destructive">
            This issue is {bodyCount} characters. The limit is {NEWSLETTER_LIMITS.body}; shorten it
            before saving.
          </p>
        ) : null}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <NewsFieldHeader label="PDF link" htmlFor="civic-news-pdf-url" />
          <div className="relative">
            <FileText
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              id="civic-news-pdf-url"
              type="url"
              inputMode="url"
              value={pdfUrl}
              onChange={(event) => onPdfUrlChange(event.target.value)}
              maxLength={NEWSLETTER_LIMITS.url}
              placeholder="https://…/bulletin.pdf"
              aria-describedby="civic-news-pdf-url-help"
              className="min-h-10 w-full rounded-sm border border-border bg-background py-2 pl-9 pr-3 text-xs font-medium transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <p
            id="civic-news-pdf-url-help"
            className="mt-1 text-[10px] leading-relaxed text-muted-foreground"
          >
            Optional. A direct, durable PDF address.
          </p>
        </div>

        <div>
          <NewsFieldHeader label="Archive link" htmlFor="civic-news-archive-url" />
          <div className="relative">
            <Archive
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              id="civic-news-archive-url"
              type="url"
              inputMode="url"
              value={archiveUrl}
              onChange={(event) => onArchiveUrlChange(event.target.value)}
              maxLength={NEWSLETTER_LIMITS.url}
              placeholder="https://…/archive/issue"
              aria-describedby="civic-news-archive-url-help"
              className="min-h-10 w-full rounded-sm border border-border bg-background py-2 pl-9 pr-3 text-xs font-medium transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <p
            id="civic-news-archive-url-help"
            className="mt-1 text-[10px] leading-relaxed text-muted-foreground"
          >
            Optional. An existing campaign or email archive page.
          </p>
        </div>
      </div>
    </div>
  );
}
