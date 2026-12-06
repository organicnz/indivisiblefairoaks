'use client';

import { useCallback, useId, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { validateLinkTarget } from '@/lib/trusted-links';
import { useFocusTrap } from './useFocusTrap';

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

interface LinkEntryDialogProps<TContext> {
  controller: LinkEntryController<TContext>;
  /** Inline in the composer rail, or a modal over the page. */
  presentation: 'inline' | 'modal';
  title?: string;
  description?: string;
  /** Editing an anchor whose href is empty still reads as an update. */
  editing?: boolean;
  /** The overlay's modal offers same-site shortcuts. */
  quickRoutes?: boolean;
  insertLabel?: string;
  updateLabel?: string;
}

const QUICK_ROUTES = [
  '/',
  '/events',
  '/news',
  '/gallery',
  '/about',
  '/donate',
  '/voter-info',
  '/contact',
] as const;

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
export function LinkEntryDialog<TContext>({
  controller,
  presentation,
  title = 'Insert link',
  description,
  editing = false,
  quickRoutes = false,
  insertLabel = 'Insert link',
  updateLabel = 'Update link',
}: LinkEntryDialogProps<TContext>) {
  const confirmLabel = controller.initialHref || editing ? updateLabel : insertLabel;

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
            {quickRoutes ? (
              <div className="pt-1.5 space-y-1">
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">
                  Quick route shortcuts:
                </span>
                <div className="flex flex-wrap gap-1">
                  {QUICK_ROUTES.map((path) => (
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
