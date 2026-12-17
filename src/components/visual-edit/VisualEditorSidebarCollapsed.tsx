'use client';

import { ChevronLeft, Loader2, Sparkles, X } from 'lucide-react';
import type { DocumentLoadState } from './DocumentReadBanner';

type VisualEditorSidebarCollapsedProps = {
  documentLoadState: DocumentLoadState;
  documentStatusLabel: string;
  documentStatusDotClass: string;
  documentReady: boolean;
  documentUnavailable: boolean;
  dirty: boolean;
  savingBackend: boolean;
  unsaveableReason?: string | null;
  onToggleCollapsed: () => void;
  onSave: () => void;
  onToggle: () => void;
};

/**
 * The collapsed sidebar: a narrow icon strip. It shows the same document
 * status dot as the expanded header and keeps the save and close actions
 * reachable without opening the full panel.
 */
export function VisualEditorSidebarCollapsed({
  documentLoadState,
  documentStatusLabel,
  documentStatusDotClass,
  documentReady,
  documentUnavailable,
  dirty,
  savingBackend,
  unsaveableReason,
  onToggleCollapsed,
  onSave,
  onToggle,
}: VisualEditorSidebarCollapsedProps) {
  return (
    <aside
      aria-label="Visual Editor Toolbar"
      data-testid="visual-edit-overlay"
      data-visual-edit-active="true"
      data-document-state={documentLoadState}
      data-editor-focus-fallback
      tabIndex={-1}
      style={{ right: '0' }}
      className="fixed inset-y-0 right-0 z-[9998] flex w-12 flex-col items-center gap-3 border-l border-white/20 bg-secondary/95 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] text-ink-on-dark shadow-float backdrop-blur-md focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent-gold/70"
    >
      <button
        type="button"
        onClick={onToggleCollapsed}
        title="Expand Visual Editor Sidebar"
        aria-label="Expand Visual Editor Sidebar"
        className="rounded-full bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
      >
        <ChevronLeft size={16} />
      </button>

      <span
        role="status"
        aria-label={documentStatusLabel}
        title={documentStatusLabel}
        className={`size-2 rounded-full ${documentStatusDotClass}`}
      />

      {dirty && (
        <button
          type="button"
          onClick={onSave}
          disabled={savingBackend || Boolean(unsaveableReason) || !documentReady}
          title={
            !documentReady
              ? documentUnavailable
                ? 'Reload the saved document before saving'
                : 'Wait for the saved document to open before saving'
              : (unsaveableReason ?? 'Save changes to Supabase (⌘S)')
          }
          aria-label="Save changes to Supabase"
          className="inline-flex items-center justify-center rounded-md bg-accent p-1.5 text-ink-strong hover:bg-accent-gold cursor-pointer disabled:opacity-50"
        >
          {savingBackend ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
        </button>
      )}

      <div className="flex-1" />

      <button
        type="button"
        onClick={onToggle}
        title="Turn off visual editing"
        aria-label="Turn off visual editing"
        className="rounded-full bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer"
      >
        <X size={14} />
      </button>
    </aside>
  );
}
