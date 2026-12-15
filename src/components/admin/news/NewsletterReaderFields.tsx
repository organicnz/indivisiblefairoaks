import { FileText } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import type { EditorDocumentFieldProps } from '@/components/admin/editorial/EditorDocumentField';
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
  /** The shared document field, mounted by `EditorComposition`. */
  documentField: ReactNode;
  pdfUrl: string;
  archiveUrl: string;
  onPdfUrlChange: (value: string) => void;
  onArchiveUrlChange: (value: string) => void;
};

/**
 * The config for the bulletin's shared block-document field.
 *
 * The issue body is the same block document as a page or news post.
 * `EditorComposition` mounts this config through `EditorDocumentField`, so the
 * bulletin and content editor share the same label, stats, guidance and
 * warning composition while keeping the field's copy and limits here.
 */
export function newsletterDocumentFieldProps({
  body,
  documentRef,
  onBodyChange,
}: {
  body: string;
  documentRef?: Ref<EditorDocumentHandle>;
  onBodyChange: (value: string, intent?: string | null) => void;
}): EditorDocumentFieldProps {
  const bodyCount = countPersistedGraphemes(body);
  const bodyOverLimit = bodyCount > NEWSLETTER_LIMITS.body;
  // Legacy issues are plain text; stripping angle brackets as markup would
  // drop an address such as <a@example.org> from the count.
  const bodyStats = isBlockHtml(body)
    ? editorialReadingStatsFromHtml(body)
    : editorialReadingStatsFromText(body);

  return {
    editorId: 'civic-news-body',
    label: 'Full issue',
    aside: `${bodyCount}/${NEWSLETTER_LIMITS.body} chars`,
    ariaLabel: 'Full issue content blocks',
    ariaDescribedBy: 'civic-news-body-help',
    helpId: 'civic-news-body-help',
    documentRef,
    initialHtml: editorialBodyToEditorHtml(body),
    onChange: ({ html, intent }) => onBodyChange(html, intent),
    surface: 'newsletter',
    help: (
      <>
        {bodyStats.words > 0 ? (
          <span className="font-semibold text-foreground">
            {bodyStats.words} {bodyStats.words === 1 ? 'word' : 'words'} · {bodyStats.minutes} min
            read.{' '}
          </span>
        ) : null}
        Same block editor as pages and news posts: headings, paragraphs, lists, quotes, images,
        buttons and dividers. Legacy plain-text issues open as paragraphs, and the email copy is
        reduced to plain text automatically.
      </>
    ),
    warning: bodyOverLimit ? (
      <p role="alert" className="mt-1 text-[10px] font-medium text-destructive">
        This issue is {bodyCount} characters. The limit is {NEWSLETTER_LIMITS.body}; shorten it
        before saving.
      </p>
    ) : null,
  };
}

/**
 * The public reader destination for a bulletin.
 *
 * A bulletin used to stop at its archive summary and a request-by-email link.
 * These fields let an editor publish the full issue on its own page, or point
 * at a durable PDF / archive copy when one already exists. All three are
 * optional so older summary-only bulletins remain editable.
 */
export function NewsletterReaderFields({
  documentField,
  pdfUrl,
  archiveUrl,
  onPdfUrlChange,
  onArchiveUrlChange,
}: NewsletterReaderFieldsProps) {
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

      <div className="mt-4">{documentField}</div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <NewsletterLinkField field="pdf" value={pdfUrl} onChange={onPdfUrlChange} />
        <NewsletterLinkField field="archive" value={archiveUrl} onChange={onArchiveUrlChange} />
      </div>
    </div>
  );
}
