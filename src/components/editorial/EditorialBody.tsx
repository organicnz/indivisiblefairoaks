import { ContentSurface } from '@/components/content/ContentSurface';
import { renderBlockDocument } from '@/lib/blocks/renderer';
import { isBlockHtml } from '@/lib/editorial-body';

/**
 * One reader for every authored body.
 *
 * The public page, the newsletter issue page and the draft preview all use this
 * component. A block body goes through `ContentSurface`, the same sanitizer and
 * `site-copy` reader surface as `/slug`; a legacy plain-text newsletter body keeps its
 * paragraph rendering. Adding a content type must not add a fourth renderer.
 */
export function EditorialBody({
  body,
  className = '',
  visualEditRoot = false,
}: {
  body: string;
  className?: string;
  /** The public CMS page is an edit target; the newsletter and preview are not. */
  visualEditRoot?: boolean;
}) {
  const trimmed = body.trim();
  if (!trimmed) return null;

  if (isBlockHtml(trimmed)) {
    // Canonical block HTML is rendered from the shared block model; migrated
    // legacy markup keeps its stored form inside the renderer's fallback.
    const rendered = renderBlockDocument(trimmed, 'web');
    return (
      <ContentSurface html={rendered.html} className={className} visualEditRoot={visualEditRoot} />
    );
  }

  const paragraphs = trimmed
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <div className={`mt-5 space-y-5 text-base leading-8 text-foreground/90 ${className}`.trim()}>
      {paragraphs.map((paragraph, index) => (
        <p key={`${paragraph.slice(0, 24)}-${index}`} className="whitespace-pre-line break-words">
          {paragraph}
        </p>
      ))}
    </div>
  );
}
