'use client';

import { Link2 } from 'lucide-react';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { INLINE_FORMATS } from './block-definitions';
import { LinkPopover } from './LinkPopover';

export function InlineToolbar({
  onApply,
  onOpenLinkEditor,
  onCloseLinkEditor,
  onApplyLink,
  onRemoveLink,
  linkEditorOpen,
  linkEditorHref,
  linkNotice,
}: {
  onApply: (command: InlineFormatCommand) => void;
  onOpenLinkEditor: () => void;
  onCloseLinkEditor: () => void;
  onApplyLink: (href: string) => string | null;
  onRemoveLink: () => void;
  linkEditorOpen: boolean;
  linkEditorHref: string;
  linkNotice?: string | null;
}) {
  return (
    <div className="mb-1 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-muted p-1">
      {INLINE_FORMATS.map((format) => {
        const Icon = format.icon;
        return (
          <button
            key={format.command}
            type="button"
            // `onMouseDown` + preventDefault keeps the selection: a mousedown that
            // moves focus first would collapse the Range before the command ran.
            onMouseDown={(e) => {
              e.preventDefault();
              onApply(format.command);
            }}
            aria-label={format.label}
            title={`${format.label} (${format.key})`}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Icon size={14} />
          </button>
        );
      })}
      <button
        type="button"
        onMouseDown={(e) => {
          // Keep the selection: a mousedown that moves focus first would
          // collapse the Range before the popover captures it.
          e.preventDefault();
          onOpenLinkEditor();
        }}
        onClick={(e) => {
          // Enter/Space on a button is a click with detail 0 and no mousedown.
          // The pointer path has already opened on mousedown, so only the
          // keyboard activation needs this second route.
          if (e.detail === 0) onOpenLinkEditor();
        }}
        aria-label="Add or edit link"
        aria-expanded={linkEditorOpen}
        title="Add or edit link (Ctrl+K)"
        className={`rounded-md p-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
          linkEditorOpen
            ? 'bg-surface-card text-primary dark:text-primary-on-dark'
            : 'text-muted-foreground hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark'
        }`}
      >
        <Link2 size={14} />
      </button>
      {/*
        The editor is inline, so Ctrl/Cmd+K can reach it without a pointer;
        the button above opens it without moving the captured selection.
      */}
      {linkEditorOpen && (
        <div className="min-w-0 flex-1">
          <LinkPopover
            initialHref={linkEditorHref}
            onApply={onApplyLink}
            onRemoveLink={linkEditorHref ? onRemoveLink : undefined}
            onCancel={onCloseLinkEditor}
          />
        </div>
      )}
      {/*
        Always mounted: some screen readers do not announce a live region that
        appears with its text. The visible copy is separate so the notification
        can stay out of the toolbar's layout when there is nothing to say.
      */}
      <p role="status" className="sr-only">
        {linkNotice ?? ''}
      </p>
      {linkNotice ? (
        <p className="basis-full px-1 text-[11px] text-muted-foreground">{linkNotice}</p>
      ) : null}
    </div>
  );
}
