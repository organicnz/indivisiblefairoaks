'use client';

import type { ReactNode } from 'react';
import { Editor } from '@/components/editor';
import { cn } from '@/lib/utils';
import type { EditorWorkspaceHistory } from './editor-action-state';

interface EditorWorkspaceProps {
  /** The history stack the rich toolbars inside the document area read. */
  history: EditorWorkspaceHistory;
  /** The authoring column: alerts, fields and the block document. */
  children: ReactNode;
  /** The companion column: settings, or the live bulletin preview. */
  rail: ReactNode;
  className?: string;
  mainClassName?: string;
}

/**
 * The shared two-column document workspace.
 *
 * `Editor.HistoryProvider` wraps only the main document column, not the rail
 * or the surrounding page/modal chrome. Rich toolbars inside the document get
 * the stack they need; settings controls and the header/footer action bar are
 * outside that context (the action bar receives history explicitly).
 */
export function EditorWorkspace({
  history,
  children,
  rail,
  className,
  mainClassName,
}: EditorWorkspaceProps) {
  return (
    <div data-editor-workspace="" className={cn('grid', className)}>
      <Editor.HistoryProvider
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={history.onUndo}
        onRedo={history.onRedo}
      >
        <div data-editor-workspace-main="" className={cn('min-w-0', mainClassName)}>
          {children}
        </div>
      </Editor.HistoryProvider>
      {/*
        The rail fills the row and lets its single child stretch both ways.
        A plain wrapper would leave the bulletin preview's bordered surface
        only as tall as its content.
      */}
      <div data-editor-workspace-rail="" className="flex min-w-0 [&>*]:min-w-0 [&>*]:flex-1">
        {rail}
      </div>
    </div>
  );
}
