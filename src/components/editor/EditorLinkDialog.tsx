'use client';

import { ExternalLink, Link2, Unlink, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';
import { useFocusTrap } from '@/components/ui/useFocusTrap';
import { validateLinkTarget } from '@/lib/trusted-links';

/** A validated destination. */
export type LinkEntryTarget = { href: string };

/**
 * A caller's answer to a confirmed link. `keepOpen: false` is for a stale
 * surface that has already moved the operator somewhere else; validation
 * failures are handled by the shared state before this is called.
 */
export type LinkEntryConfirmResult =
  | { ok: true }
  | { ok: false; reason: string; keepOpen?: boolean };

export interface LinkEntryController<TContext> {
  context: TContext | null;
  href: string;
  error: string | null;
  initialHref: string;
  isOpen: boolean;
  open: (context: TContext, initial?: { href?: string }) => void;
  close: () => void;
  setHref: (value: string) => void;
  confirm: () => void;
}

interface LinkEntrySession<TContext> {
  context: TContext;
  href: string;
  initialHref: string;
  error: string | null;
}

/**
 * The one open/confirm/cancel state for a link entry.
 *
 * The caller supplies the surface context (the editor and captured range, or
 * the anchor being edited) and the two actions the context needs.
 * Draft values, the validation refusal and the open/closed lifecycle live here,
 * so an editor cannot validate a link with one rule and render another.
 */
export function useLinkEntryDialog<TContext>({
  onConfirm,
  onCancel,
}: {
  onConfirm: (target: LinkEntryTarget, context: TContext) => LinkEntryConfirmResult;
  onCancel: (context: TContext) => void;
}): LinkEntryController<TContext> {
  const [session, setSession] = useState<LinkEntrySession<TContext> | null>(null);

  const open = useCallback((context: TContext, initial?: { href?: string }) => {
    const href = initial?.href ?? '';
    setSession({ context, href, initialHref: href, error: null });
  }, []);

  const close = useCallback(() => {
    if (!session) return;
    /*
     * Restore the surface before unmounting the dialog, matching the old
     * overlay path: the editor/fallback gets focus while the dialog is still
     * mounted, and the unmount cannot steal it back afterward.
     */
    onCancel(session.context);
    setSession(null);
  }, [onCancel, session]);

  const setHref = useCallback((href: string) => {
    setSession((current) => (current ? { ...current, href, error: null } : current));
  }, []);

  const confirm = useCallback(() => {
    if (!session) return;
    const target = validateLinkTarget(session.href);
    if (!target.ok) {
      setSession({ ...session, error: target.reason });
      return;
    }
    const result = onConfirm({ href: target.href }, session.context);
    if (result.ok || result.keepOpen === false) {
      setSession(null);
      return;
    }
    setSession({ ...session, error: result.reason });
  }, [onConfirm, session]);

  return {
    context: session?.context ?? null,
    href: session?.href ?? '',
    error: session?.error ?? null,
    initialHref: session?.initialHref ?? '',
    isOpen: session !== null,
    open,
    close,
    setHref,
    confirm,
  };
}

interface LinkEntryDialogBaseProps<TContext> {
  controller: LinkEntryController<TContext>;
  /** Inline in the composer rail, a compact form in a block toolbar, or a modal over the page. */
  presentation: 'inline' | 'modal' | 'block';
  title?: string;
  description?: string;
  /** Editing an anchor whose href is empty still reads as an update. */
  editing?: boolean;
  /** Same-site shortcuts to offer in the modal, supplied by the caller. */
  quickRoutes?: readonly string[];
  insertLabel?: string;
  updateLabel?: string;
}

/** Only the block presentation renders the compact Remove link action. */
type LinkEntryDialogProps<TContext> = LinkEntryDialogBaseProps<TContext> &
  (
    | { presentation: 'block'; onRemove?: () => void }
    | { presentation: 'inline' | 'modal'; onRemove?: never }
  );

/** The compact form rendered inside a block's inline toolbar. */
function BlockLinkEntryForm<TContext>({
  controller,
  confirmLabel,
  onRemove,
}: {
  controller: LinkEntryController<TContext>;
  confirmLabel: string;
  onRemove?: () => void;
}) {
  const formRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${useId()}-error`;
  // The block field only offers removal when the selection started on an href;
  // an empty anchor has nothing this compact control can unwrap.
  const editing = controller.initialHref.trim().length > 0;
  // Close the link editor without closing a bulletin dialog around it.
  useEscapeLayer(true, formRef, controller.close);

  useEffect(() => {
    // Select the existing href so typing replaces it, the same gesture as
    // editing any other field. Without the select, the caret lands at the end
    // and a new URL is appended to the old one.
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div ref={formRef} className="mb-1 rounded-lg border border-border bg-surface-muted p-2">
      <div className="flex items-center gap-2">
        <Link2 size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={controller.href}
          onChange={(event) => controller.setHref(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              controller.confirm();
            }
          }}
          placeholder="/contact or https://…"
          aria-label="Link URL"
          aria-invalid={controller.error ? true : undefined}
          aria-describedby={controller.error ? errorId : undefined}
          className="w-full rounded border border-border bg-surface-card px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <button
          type="button"
          onClick={controller.confirm}
          className="shrink-0 rounded-md px-2 py-1.5 text-xs font-bold text-primary dark:text-primary-on-dark transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary"
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={controller.close}
          aria-label="Close link editor"
          className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:text-accent-red focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      {controller.error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-[11px] font-medium text-accent-red">
          {controller.error}
        </p>
      ) : (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <ExternalLink size={11} aria-hidden="true" />
            Untrusted links are removed when the page is published.
          </p>
          {editing && onRemove ? (
            <button
              type="button"
              onClick={onRemove}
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

/** The inline presentation; it owns the focus trap the composer needs. */
function InlineLinkEntryForm<TContext>({
  controller,
  title,
  confirmLabel,
}: {
  controller: LinkEntryController<TContext>;
  title: string;
  confirmLabel: string;
}) {
  const inlineInputId = useId();
  const inlineErrorId = `${inlineInputId}-error`;
  const formRef = useRef<HTMLFormElement>(null);
  const handleKeyDown = useFocusTrap({
    containerRef: formRef,
    onDismiss: controller.close,
    restoreFocus: false,
  });
  return (
    <form
      ref={formRef}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      onSubmit={(event) => {
        event.preventDefault();
        controller.confirm();
      }}
      onKeyDown={handleKeyDown}
      className="space-y-2 border-b border-white/10 bg-slate-950/95 px-2.5 py-2"
    >
      <label
        htmlFor={inlineInputId}
        className="block text-[10px] font-bold uppercase tracking-wider text-slate-300"
      >
        Link URL
      </label>
      <input
        id={inlineInputId}
        data-autofocus
        type="text"
        value={controller.href}
        onChange={(event) => controller.setHref(event.target.value)}
        aria-invalid={Boolean(controller.error)}
        aria-describedby={controller.error ? inlineErrorId : undefined}
        placeholder="https://indivisiblefairoaks.org/page or /page"
        className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-xs text-white placeholder:text-white/30 focus:border-accent-gold/60 focus:outline-none focus:ring-1 focus:ring-accent-gold/40"
      />
      {controller.error ? (
        <p id={inlineErrorId} role="alert" className="text-[10px] font-medium text-rose-300">
          {controller.error}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={controller.close}
          className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="rounded-lg bg-accent-gold px-2.5 py-1 text-[10px] font-black text-ink-strong transition-colors hover:bg-accent-gold/90"
        >
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}

/**
 * The rich editor's single link-entry UI.
 *
 * The composer renders it inline because its inspector rail would clip a
 * floating panel; the page overlay renders the same form in a modal. Both use
 * the shared controller, so Enter, Cancel, Escape, validation and the refusal
 * message cannot drift between the surfaces.
 */
export function LinkEntryDialog<TContext>(props: LinkEntryDialogProps<TContext>) {
  const {
    controller,
    presentation,
    title = 'Insert link',
    description,
    editing = false,
    quickRoutes = [],
    insertLabel = 'Insert link',
    updateLabel = 'Update link',
  } = props;
  const confirmLabel = controller.initialHref || editing ? updateLabel : insertLabel;

  if (presentation === 'block') {
    return (
      <BlockLinkEntryForm
        controller={controller}
        confirmLabel={confirmLabel}
        onRemove={props.onRemove}
      />
    );
  }

  if (presentation === 'inline') {
    return (
      <InlineLinkEntryForm controller={controller} title={title} confirmLabel={confirmLabel} />
    );
  }

  const modalErrorId = 'link-url-error';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) controller.close();
      }}
    >
      <DialogContent className="max-w-md bg-surface-card text-foreground p-6 rounded-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription className="text-xs text-muted-foreground">
              {description}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label htmlFor="link-url" className="block text-xs font-bold text-foreground mb-1">
              URL
            </label>
            <input
              id="link-url"
              type="url"
              autoFocus
              value={controller.href}
              onChange={(event) => controller.setHref(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  controller.confirm();
                }
              }}
              aria-invalid={Boolean(controller.error)}
              aria-describedby={controller.error ? modalErrorId : undefined}
              placeholder="https://indivisiblefairoaks.org/about or /about"
              className="w-full rounded-lg border border-border px-3 py-2 text-sm focus:ring-2 focus:ring-primary"
            />
            {quickRoutes.length > 0 ? (
              <div className="pt-1.5 space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Quick route shortcuts:
                </span>
                <div className="flex flex-wrap gap-1">
                  {quickRoutes.map((path) => (
                    <button
                      key={path}
                      type="button"
                      onClick={() => controller.setHref(path)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono transition-colors cursor-pointer ${
                        controller.href === path
                          ? 'bg-primary text-white font-bold'
                          : 'bg-surface-muted text-foreground hover:bg-border'
                      }`}
                    >
                      {path}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          {controller.error ? (
            <p id={modalErrorId} role="alert" className="text-xs font-medium text-rose-600">
              {controller.error}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={controller.close}
            className="rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-border"
          >
            Cancel
          </button>
          <button
            type="button"
            data-confirm
            disabled={!controller.href.trim()}
            onClick={controller.confirm}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-40"
          >
            {confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
