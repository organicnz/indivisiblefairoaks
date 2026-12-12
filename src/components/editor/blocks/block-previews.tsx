'use client';

import { Image as ImageIcon } from 'lucide-react';
import Image, { type ImageLoaderProps } from 'next/image';
import { createElement, Fragment, type ReactNode } from 'react';
import type { ContentBlock } from '@/lib/blocks';
import { inlineHtmlFromStored, isInlineTag } from '@/lib/blocks/inline-html';

/**
 * `next/image` with the URL unchanged. The mini preview is a fixed miniature of
 * an author-supplied asset, so there is nothing to resize and no host allowlist
 * to join; a module-level loader keeps the image element's props stable across
 * renders.
 */
const PASSTHROUGH_IMAGE_LOADER = ({ src }: ImageLoaderProps) => src;

/** Common entities, so `&amp;` does not appear as itself in the preview. */
const PREVIEW_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
};

/**
 * The words inside stored inline HTML, without tags.
 *
 * The rich-text previews render marks through `InlineText`; this function is
 * the emptiness check and the fallback copy for a block with no visible words.
 * The raw-HTML preview stays text-only, because an unsupported block can hold
 * structures the inline renderer does not model.
 */
export function previewText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|td|th)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
      if (code.startsWith('#')) {
        const point = code.startsWith('#x')
          ? Number.parseInt(code.slice(2), 16)
          : Number.parseInt(code.slice(1), 10);
        // `fromCodePoint` throws outside Unicode, and an entity in a stored
        // paragraph is not a reason to take the composer down.
        return Number.isInteger(point) && point >= 0 && point <= 0x10ffff
          ? String.fromCodePoint(point)
          : match;
      }
      return PREVIEW_ENTITIES[code.toLowerCase()] ?? match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Content-addressed keys for a preview list.
 *
 * The same string can legitimately appear twice in a list or a table column,
 * so the key also counts occurrences. Deriving it from the content rather than
 * the position means an edit does not remount every row after it.
 */
function keyed<T>(values: readonly T[]): { key: string; value: T }[] {
  const seen = new Map<string, number>();
  return values.map((value) => {
    const label = String(value);
    const count = (seen.get(label) ?? 0) + 1;
    seen.set(label, count);
    return { key: `${label}#${count}`, value };
  });
}

export const HEADING_PREVIEW_SIZE = {
  1: 'text-xl',
  2: 'text-lg',
  3: 'text-base',
  4: 'text-sm',
  5: 'text-xs',
  6: 'text-[11px]',
} as const;

export type BlockPreviewProps = { block: ContentBlock };

/**
 * What the block actually is, at miniature size.
 *
 * A preview that says "paragraph" for some content and "button element" for
 * others is a label, not a preview. Each renderer draws the shape a reader will
 * see — a quote rule, a button chip, list markers, a table head — so the design
 * controls are being judged against something recognisable.
 *
 * These renderers are selected by `BLOCK_MODULES`, the same registry that owns
 * the inline editor and visual inspector. A new block type must provide a
 * preview or the registry does not compile.
 */
export function ParagraphPreview({ block }: BlockPreviewProps) {
  if (block.type !== 'paragraph') return null;
  return (
    <p
      data-testid="composer-preview-body"
      className="line-clamp-3 text-xs leading-relaxed opacity-90"
    >
      {previewText(block.html) ? <InlineText html={block.html} /> : 'Paragraph preview'}
    </p>
  );
}

export function HeadingPreview({ block }: BlockPreviewProps) {
  if (block.type !== 'heading') return null;
  return (
    // Typography belongs to the preview container: it inherits the composer's
    // font size and weight when those are set, and the container supplies the
    // level-based fallback when they are not.
    <p data-testid="composer-preview-body" className="line-clamp-3 leading-tight">
      {previewText(block.html) ? <InlineText html={block.html} /> : 'Heading preview'}
    </p>
  );
}

export function QuotePreview({ block }: BlockPreviewProps) {
  if (block.type !== 'quote') return null;
  return (
    <blockquote
      data-testid="composer-preview-body"
      className="line-clamp-3 border-l-2 border-accent-gold/70 pl-2 text-xs italic opacity-90"
    >
      {previewText(block.html) ? <InlineText html={block.html} /> : 'Quote preview'}
    </blockquote>
  );
}

export function CalloutPreview({ block }: BlockPreviewProps) {
  if (block.type !== 'callout') return null;
  const tone =
    block.tone === 'warning'
      ? 'border-amber-500/60 bg-amber-500/10'
      : block.tone === 'action'
        ? 'border-emerald-500/60 bg-emerald-500/10'
        : 'border-sky-500/60 bg-sky-500/10';
  return (
    <div
      data-testid="composer-preview-body"
      className={`line-clamp-3 rounded-lg border px-2 py-1.5 text-[11px] leading-snug ${tone}`}
    >
      {previewText(block.html) ? <InlineText html={block.html} /> : 'Callout preview'}
    </div>
  );
}

export function ButtonPreview({ block }: BlockPreviewProps) {
  if (block.type !== 'button') return null;
  return (
    <span
      data-testid="composer-preview-body"
      className="inline-flex items-center rounded-lg bg-accent-gold px-2.5 py-1 text-[11px] font-black text-ink-strong shadow-sm"
    >
      {block.label || 'Button label'}
    </span>
  );
}

function ListPreview({ block, ordered }: BlockPreviewProps & { ordered: boolean }) {
  if (block.type !== 'bulletList' && block.type !== 'orderedList') return null;
  const seen = new Map<string, number>();
  const items = block.items
    .map((html) => {
      const text = previewText(html);
      const count = (seen.get(html) ?? 0) + 1;
      seen.set(html, count);
      return { key: `${html}#${count}`, html, text };
    })
    .filter((item) => item.text);
  const listClass = `space-y-0.5 pl-4 text-[11px] leading-snug opacity-90 ${
    ordered ? 'list-decimal' : 'list-disc'
  }`;
  const listItems = (
    <>
      {items.slice(0, 3).map(({ key, html }) => (
        <li key={key} className="line-clamp-1">
          <InlineText html={html} />
        </li>
      ))}
      {items.length > 3 ? (
        <li className="list-none text-[9px] opacity-60">+{items.length - 3} more</li>
      ) : null}
    </>
  );
  return ordered ? (
    <ol data-testid="composer-preview-body" className={listClass}>
      {listItems}
    </ol>
  ) : (
    <ul data-testid="composer-preview-body" className={listClass}>
      {listItems}
    </ul>
  );
}

export function BulletListPreview({ block }: BlockPreviewProps) {
  return <ListPreview block={block} ordered={false} />;
}

export function OrderedListPreview({ block }: BlockPreviewProps) {
  return <ListPreview block={block} ordered />;
}

export function CodePreview({ block }: BlockPreviewProps) {
  if (block.type !== 'code') return null;
  return (
    <pre
      data-testid="composer-preview-body"
      className="max-h-16 overflow-hidden whitespace-pre-wrap rounded-md bg-current/10 p-1.5 font-mono text-[9px] leading-snug"
    >
      {block.text || 'Code preview'}
    </pre>
  );
}

export function ImagePreview({ block }: BlockPreviewProps) {
  if (block.type !== 'image') return null;
  const safeSrc = (() => {
    if (!block.src.trim()) return null;
    try {
      // Relative sources belong to the page being edited. Resolving them
      // against a placeholder host requests a different origin than the
      // saved block does, so the preview can fail exactly where the page works.
      const base =
        typeof window === 'undefined' ? 'https://preview.invalid' : window.location.origin;
      const url = new URL(block.src, base);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return url.href.replace(/["\\\n\r]/g, encodeURIComponent);
    } catch {
      return null;
    }
  })();
  const dimensions = block.width && block.height ? `${block.width}×${block.height}` : '';
  return (
    <div data-testid="composer-preview-body" className="space-y-1">
      <div className="relative flex h-16 items-end overflow-hidden rounded-lg border border-current/20 bg-current/5 p-1.5">
        {/*
          A real image element with the block's own width/height, not a
          background image: the size attributes are what the saved renderer
          emits, so the mini preview is the one place an author can see the
          measured pair before publishing. `next/image` with a pass-through
          loader serves arbitrary author URLs without adding this preview's
          hosts to the optimizer's allowlist; the measured branch is the one
          that carries the attributes, while an unmeasured URL keeps the
          background placeholder. Tailwind's sizing keeps the box fixed.
        */}
        {safeSrc && block.width && block.height ? (
          <Image
            src={safeSrc}
            alt=""
            width={block.width}
            height={block.height}
            loader={PASSTHROUGH_IMAGE_LOADER}
            unoptimized
            data-testid="composer-preview-image"
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
          />
        ) : (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={safeSrc ? { backgroundImage: `url("${safeSrc}")` } : undefined}
          />
        )}
        {/* The label stays visible over a real image too: a broken URL
            should leave a placeholder, not an empty box. */}
        <span className="relative flex items-center gap-1 rounded bg-slate-950/65 px-1 py-0.5 text-[9px] font-bold text-white">
          <ImageIcon size={11} />
          <span className="line-clamp-1">{block.alt || 'Image without alt text'}</span>
        </span>
      </div>
      <p className="truncate text-[9px] opacity-60">
        {dimensions ? `Intrinsic ${dimensions}` : 'Width and height not set'}
      </p>
      {/* An accessibility defect the composer can point at without a scan. */}
      {!block.alt.trim() ? (
        <p className="text-[9px] font-bold text-rose-300">Missing alt text</p>
      ) : null}
      {block.caption ? (
        <p className="line-clamp-1 text-[9px] italic opacity-70">{block.caption}</p>
      ) : null}
    </div>
  );
}

export function DividerPreview({ block }: BlockPreviewProps) {
  if (block.type !== 'divider') return null;
  return (
    <div data-testid="composer-preview-body" className="py-2">
      <hr className="border-t border-current opacity-30" />
    </div>
  );
}

/** One sanitized inline node as React output, with no raw HTML. */
function inlineNode(node: ChildNode, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const element = node as Element;
  const tag = element.tagName.toLowerCase();
  const children = [...element.childNodes].map((child, index) => inlineNode(child, index));
  if (tag === 'br') return <br key={key} />;
  if (tag === 'a') {
    const href = element.getAttribute('href');
    return href ? (
      <a key={key} href={href}>
        {children}
      </a>
    ) : (
      <Fragment key={key}>{children}</Fragment>
    );
  }
  if (isInlineTag(tag)) return createElement(tag, { key }, children);
  return <Fragment key={key}>{children}</Fragment>;
}

/**
 * Stored inline HTML as the marks a reader sees.
 *
 * The shared inline allowlist normalizes the HTML first, so this walk sees only
 * text, `<br>`, a trusted link and the editor's inline tags. Building React
 * nodes, rather than setting HTML, keeps the preview off the raw-HTML path and
 * cannot carry an attribute the allowlist dropped.
 */
function InlineText({ html }: { html: string }) {
  const safe = inlineHtmlFromStored(html);
  if (!safe) return null;
  // The overlay is client-only today; a server render still shows the words.
  if (typeof document === 'undefined') return previewText(html);
  const template = document.createElement('template');
  template.innerHTML = safe;
  // `createElement`, not a JSX fragment: JSX keeps the spaces around an
  // expression on one line, and a cell's text must not gain a leading space.
  return createElement(
    Fragment,
    null,
    ...[...template.content.childNodes].map((node, index) => inlineNode(node, index))
  );
}

export function TablePreview({ block }: BlockPreviewProps) {
  if (block.type !== 'table') return null;
  // Keep empty header cells: filtering them would shift every later heading
  // one column left, while the saved table keeps the empty cell's place.
  const head = block.head;
  const rows = block.rows.slice(0, 2);
  /*
   * A cell's bold, italic and link are its content, not decoration. Strip them
   * and the preview disagrees with both the editor and the saved body. The
   * shared inline allowlist keeps only tags, trusted hrefs and escaped text,
   * and it lives in its own lean module so this preview does not pull the full
   * publish sanitizer into the client bundle.
   */
  return (
    <table data-testid="composer-preview-body" className="w-full text-left text-[9px]">
      {head.length > 0 ? (
        <thead>
          <tr className="border-b border-current/30">
            {keyed(head).map(({ key, value }) => (
              <th key={key} className="py-0.5 pr-2 font-black">
                <InlineText html={value} />
              </th>
            ))}
          </tr>
        </thead>
      ) : null}
      <tbody>
        {keyed(rows).map(({ key: rowKey, value: row }) => (
          <tr key={rowKey} className="border-b border-current/10">
            {keyed(row).map(({ key: cellKey, value: cell }) => (
              <td key={cellKey} className="py-0.5 pr-2 opacity-80">
                <InlineText html={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function UnsupportedPreview({ block }: BlockPreviewProps) {
  if (block.type !== 'unsupported') return null;
  return (
    <p
      data-testid="composer-preview-body"
      className="line-clamp-3 text-xs leading-relaxed opacity-80"
    >
      {previewText(block.html) || 'Raw HTML block'}
    </p>
  );
}
