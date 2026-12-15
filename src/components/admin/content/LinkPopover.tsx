'use client';

import { ExternalLink, Link2, Unlink, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';
import { validateLinkTarget } from '@/lib/trusted-links';

interface Props {
  /** The href of the anchor under the author's selection, or ''. */
  initialHref?: string;
  /** Returns a reason to keep the field open, or null when the link landed. */
  onApply: (href: string) => string | null;
  /** Present only when there is an existing link to remove. */
  onRemoveLink?: () => void;
  onCancel: () => void;
}

/**
 * Link editor for the inline toolbar.
 *
 * It used to open blank however it was reached, so its "Add or edit link"
 * label promised an edit that could not happen, and its trash icon only closed
 * the popover — a link, once inserted, could not be changed or removed from
 * this editor at all. It now starts from the anchor under the selection,
 * updates it in place through the shared DOM layer, and offers **Remove link**
 * only when there is one.
 *
 * It deliberately does not use `useLinkEntryDialog`: that controller owns the
 * open/confirm/cancel lifecycle of a modal or inspector dialog, while this
 * compact field's open state belongs to the block's toolbar and its captured
 * range belongs to the block editor. What the surfaces must share is the rule
 * (`validateLinkTarget`) and the DOM layer, and they do.
 */
export function LinkPopover({ initialHref = '', onApply, onRemoveLink, onCancel }: Props) {
  const [href, setHref] = useState(initialHref);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const editing = initialHref.trim().length > 0;
  // Close the link editor without closing a bulletin dialog around it.
  useEscapeLayer(true, popoverRef, onCancel);

  useEffect(() => {
    // Select the existing href so typing replaces it, the same gesture as
    // editing any other field. Without the select, the caret lands at the end
    // and a new URL is appended to the old one.
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const result = validateLinkTarget(href);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    const refusal = onApply(result.href);
    if (refusal) setError(refusal);
  };

  return (
    <div ref={popoverRef} className="mb-1 rounded-lg border border-border bg-surface-muted p-2">
      <div className="flex items-center gap-2">
        <Link2 size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={href}
          onChange={(e) => {
            setHref(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="/contact or https://…"
          aria-label="Link URL"
          aria-invalid={error ? true : undefined}
          className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <button
          type="button"
          onClick={submit}
          className="shrink-0 rounded-md px-2 py-1.5 text-xs font-bold text-primary dark:text-primary-on-dark transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary"
        >
          Apply
        </button>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close link editor"
          className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:text-accent-red focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-accent-red">
          {error}
        </p>
      ) : (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <ExternalLink size={11} aria-hidden="true" />
            Untrusted links are removed when the page is published.
          </p>
          {editing && onRemoveLink ? (
            <button
              type="button"
              onClick={onRemoveLink}
              aria-label="Remove link"
              className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-accent-red transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Unlink size={11} aria-hidden="true" />
              Remove link
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
