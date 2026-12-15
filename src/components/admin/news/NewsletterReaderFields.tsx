import { FileText } from 'lucide-react';
import type { Ref } from 'react';
import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor';
import { NewsFieldHeader } from '@/components/admin/news/NewsFieldHeader';
import { NewsletterLinkField } from '@/components/admin/news/NewsletterLinkField';
import type { EditorDocumentHandle } from '@/components/editor';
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
  documentRef?: Ref<EditorDocumentHandle>;
  onBodyChange: (value: string, intent?: string | null) => void;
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
  documentRef,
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
            documentRef={documentRef}
            ariaLabel="Full issue content blocks"
            ariaDescribedBy="civic-news-body-help"
            initialHtml={editorialBodyToEditorHtml(body)}
            onChange={({ html, intent }) => onBodyChange(html, intent)}
            surface="newsletter"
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
        <NewsletterLinkField field="pdf" value={pdfUrl} onChange={onPdfUrlChange} />
        <NewsletterLinkField field="archive" value={archiveUrl} onChange={onArchiveUrlChange} />
      </div>
    </div>
  );
}
