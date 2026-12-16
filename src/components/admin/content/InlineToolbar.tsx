'use client';

import { Link2 } from 'lucide-react';
import type { ComponentType } from 'react';
import { Editor, type LinkEntryController } from '@/components/editor';
import {
  type InlineFormatCommand,
  inlineCommandLabel,
  inlineCommandSurfacePlacement,
  inlineLinkCommandOwner,
  inlineSurfaceState,
} from '@/components/editor/inline-commands';
import { EMPTY_SELECTION_FORMAT, type SelectionFormat } from '@/lib/rich-text-format';
import type { BlockLinkContext } from './useBlockLinkEditor';

/* Small inline SVGs: these are typographic marks, not layout, and pulling three
   more lucide nodes in for them would bloat the editor bundle for no gain. */
function BoldIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M7 4h6.5a4.5 4.5 0 0 1 3.2 7.7A5 5 0 0 1 14.5 20H7V4zm3 3v4h3.2a2 2 0 1 0 0-4H10zm0 7v4h4a2 2 0 1 0 0-4h-4z" />
    </svg>
  );
}

function ItalicIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M10 4h8v3h-2.7l-3.2 10H14v3H6v-3h2.7l3.2-10H10V4z" />
    </svg>
  );
}

function UnderlineIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M7 4h3v7a5 5 0 0 0 10 0V4h3v7a8 8 0 0 1-16 0V4zM5 19h14v2H5v-2z" />
    </svg>
  );
}

const FORMAT_ICONS: Partial<
  Record<InlineFormatCommand, ComponentType<{ size?: number; className?: string }>>
> = {
  bold: BoldIcon,
  italic: ItalicIcon,
  underline: UnderlineIcon,
};

const CTRL_TITLES: Partial<Record<InlineFormatCommand, { label: string; key: string }>> = {
  bold: { label: 'Bold', key: 'Ctrl+B' },
  italic: { label: 'Italic', key: 'Ctrl+I' },
  underline: { label: 'Underline', key: 'Ctrl+U' },
};

function formatTitle(command: InlineFormatCommand, defaultTitle: string) {
  const format = CTRL_TITLES[command];
  return format ? `${format.label} (${format.key})` : defaultTitle;
}

/**
 * The admin block toolbar: the shared formatting shell plus this surface's
 * link control.
 *
 * The formatting buttons, grouping, active state and link ownership come from
 * the registry's surface capabilities through `inlineSurfaceState('block',
 * selectionFormat)`; this wrapper keeps only what is specific to the block
 * editor — the Ctrl-key titles, the typographic SVGs and the shared link dialog
 * mounted when the block's link controller is open.
 */
export function InlineToolbar({
  selectionFormat = EMPTY_SELECTION_FORMAT,
  onApply,
  onEmojiSelect,
  onOpenLinkEditor,
  onRemoveLink,
  linkEntry = null,
  linkNotice,
}: {
  /** Pressed state read through the shared `useSelectionFormat` hook. */
  selectionFormat?: SelectionFormat;
  onApply: (command: InlineFormatCommand) => void;
  onEmojiSelect: (emoji: string) => boolean;
  onOpenLinkEditor: () => void;
  onRemoveLink: () => void;
  /** The shared link controller while this block's dialog is open. */
  linkEntry?: LinkEntryController<BlockLinkContext> | null;
  linkNotice?: string | null;
}) {
  const state = inlineSurfaceState('block', selectionFormat);
  const linkActive = state.activeCommands.includes('link');
  const linkLabel = inlineCommandLabel('link', linkActive);
  const linkOwner = inlineLinkCommandOwner('block', 'link');
  const linkEditorOpen = Boolean(linkEntry?.isOpen);
  const rendersCustomLinkControl =
    inlineCommandSurfacePlacement('block', 'link') === 'surface-control' &&
    linkOwner === 'block-dialog';

  return (
    <Editor.InlineToolbar
      variant="block"
      commands={state.commands}
      activeCommands={state.activeCommands}
      icons={FORMAT_ICONS}
      onCommand={(command) => {
        if (inlineLinkCommandOwner('block', command) === 'block-dialog') {
          onOpenLinkEditor();
          return;
        }
        onApply(command);
      }}
      onInsertEmoji={onEmojiSelect}
      titleFor={formatTitle}
      className="mb-1 flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-muted p-1"
      trailing={
        <>
          {rendersCustomLinkControl && (
            <button
              type="button"
              // Keep the selection: a mousedown that moves focus first would
              // collapse the Range before the dialog captures it.
              onMouseDown={(e) => {
                e.preventDefault();
                onOpenLinkEditor();
              }}
              onClick={(e) => {
                // Enter/Space on a button is a click with detail 0 and no
                // mousedown. The pointer path has already opened on mousedown,
                // so only the keyboard activation needs this second route.
                if (e.detail === 0) onOpenLinkEditor();
              }}
              aria-label={linkLabel}
              aria-pressed={linkActive}
              aria-expanded={linkEditorOpen}
              title={`${linkLabel} (Ctrl+K)`}
              className={`rounded-md p-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                linkEditorOpen || linkActive
                  ? 'bg-surface-card text-primary dark:text-primary-on-dark'
                  : 'text-muted-foreground hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark'
              }`}
            >
              <Link2 size={14} />
            </button>
          )}
          {/*
            The editor is inline, so Ctrl/Cmd+K can reach it without a pointer;
            the button above opens it without moving the captured selection.
          */}
          {linkEntry?.isOpen && (
            <div className="min-w-0 flex-1">
              <Editor.LinkDialog
                controller={linkEntry}
                presentation="block"
                insertLabel="Apply"
                updateLabel="Apply"
                onRemove={onRemoveLink}
              />
            </div>
          )}
          {/*
            Always mounted: some screen readers do not announce a live region
            that appears with its text. The visible copy is separate so the
            notification can stay out of the toolbar's layout when there is
            nothing to say.
          */}
          <p role="status" className="sr-only">
            {linkNotice ?? ''}
          </p>
          {linkNotice ? (
            <p className="basis-full px-1 text-[11px] text-muted-foreground">{linkNotice}</p>
          ) : null}
        </>
      }
    />
  );
}
