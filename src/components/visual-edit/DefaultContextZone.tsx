'use client';

import { SlidersHorizontal } from 'lucide-react';
import { DefaultContextPageActions } from './DefaultContextPageActions';
import { DefaultContextQuickActions } from './DefaultContextQuickActions';
import { EditorBlockList } from './EditorBlockList';
import { EditorDocumentPanel } from './EditorDocumentPanel';
import { EditorSupportPanel } from './EditorSupportPanel';
import type { VisualEditorSidebarProps } from './VisualEditorSidebar';

export function DefaultContextZone(props: VisualEditorSidebarProps) {
  return (
    <div className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-3 text-xs">
      {props.isComposerWorkspace && (
        <div
          data-testid="canonical-editing-surface"
          className="rounded-xl border border-accent-gold/40 bg-accent-gold/10 p-2.5"
        >
          <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-accent-gold">
            <SlidersHorizontal size={12} />
            <span>Composer workspace</span>
          </span>
          <p className="mt-1 text-[10px] leading-snug text-ink-muted-on-dark">
            Click any block on the page to edit its content and design here. This is the only block
            editor on this route.
          </p>
        </div>
      )}

      <EditorDocumentPanel props={props} />
      <DefaultContextQuickActions {...props} />
      <DefaultContextPageActions {...props} />
      <EditorSupportPanel props={props} />
      <EditorBlockList props={props} />
    </div>
  );
}
