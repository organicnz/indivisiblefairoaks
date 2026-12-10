'use client';

/**
 * Textarea-based inline format utilities.
 *
 * These operate on `<textarea>` elements by id, wrapping the current selection
 * in HTML tags. This is distinct from the shared toolbar's
 * `applyInlineFormatCommand`, which targets a live DOM selection
 * (`window.getSelection()`) on a `contentEditable` region. A textarea surface
 * that accepts inline HTML can use these without adopting the block editor.
 *
 * Free of React so a caller imports them as plain functions rather than stable
 * callbacks. No hooks inside, so `useCallback` wrapping is unnecessary at
 * module scope.
 */

import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { validateLinkTarget } from '@/lib/trusted-links';

/** Wrap selected text in a textarea with prefix/suffix tags. */
export function wrapSelection(textareaId: string, prefix: string, suffix: string): void {
  const textarea = document.getElementById(textareaId) as HTMLTextAreaElement | null;
  if (!textarea) return;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const text = textarea.value;
  const selected = text.slice(start, end);
  const wrapped = selected ? `${prefix}${selected}${suffix}` : `${prefix}${suffix}`;
  textarea.value = text.slice(0, start) + wrapped + text.slice(end);
  textarea.focus();
  const newPos = start + wrapped.length;
  textarea.setSelectionRange(newPos, newPos);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Escape a value before it becomes text or an attribute in inserted HTML. */
function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Insert a link at the current cursor position in a textarea.
 *
 * The URL must satisfy the shared trusted-link rule, and both the URL and label
 * are escaped before entering the HTML value. A refusal carries the same reason
 * the rest of the editor shows, rather than a bare boolean the caller has to
 * translate or drop.
 */
export type InsertLinkResult = { ok: true } | { ok: false; reason: string };

export function insertLink(textareaId: string, href: string, label = ''): InsertLinkResult {
  const textarea = document.getElementById(textareaId) as HTMLTextAreaElement | null;
  if (!textarea) {
    return { ok: false, reason: 'The editor field is no longer on the page.' };
  }
  const target = validateLinkTarget(href);
  if (!target.ok) return { ok: false, reason: target.reason };
  const url = target.href;

  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selectedText = textarea.value.slice(start, end).trim();
  const linkText = label.trim() || selectedText || 'Link';
  const linkHtml = `<a href="${escapeHtml(url)}">${escapeHtml(linkText)}</a>`;
  textarea.value = textarea.value.slice(0, start) + linkHtml + textarea.value.slice(end);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.focus();
  const newPos = start + linkHtml.length;
  textarea.setSelectionRange(newPos, newPos);
  return { ok: true };
}

/**
 * Apply an inline-format command to a textarea's selected text.
 *
 * Link commands are deliberately absent: they need the caller's dialog so the
 * URL can be validated and the selection captured before focus moves.
 */
export function runTextareaFormatCommand(textareaId: string, command: InlineFormatCommand): void {
  const tags: Partial<Record<InlineFormatCommand, [string, string]>> = {
    bold: ['<strong>', '</strong>'],
    italic: ['<em>', '</em>'],
    code: ['<code>', '</code>'],
    strikethrough: ['<s>', '</s>'],
    underline: ['<u>', '</u>'],
  };
  const tag = tags[command];
  if (tag) {
    wrapSelection(textareaId, tag[0], tag[1]);
  }
}
