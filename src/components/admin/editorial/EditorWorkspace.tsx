'use client';

import type { ReactNode } from 'react';
import { Editor } from '@/components/editor';
import { cn } from '@/lib/utils';

export interface EditorWorkspaceHistory {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

interface EditorWorkspaceProps {
  /** The history stack every rich toolbar inside the workspace reads. */
  history: EditorWorkspaceHistory;
  /** The authoring column: title, fields, document and alerts. */
  children: ReactNode;
  /** The companion column: settings, or the live bulletin preview. */
  rail: ReactNode;
  className?: string;
  mainClassName?: string;
}

/**
 * The shared two-column document workspace.
 *
 * The content editor and the bulletin modal previously assembled the same
 * grid, main column, rail and `Editor.HistoryProvider` independently. One
 * shell means a new authoring surface gets the same history wiring and
 * responsive structure by composition instead of copying the layout.
 *
 * The surfaces keep their distinct framing: the content editor sits in the
 * admin page, while the bulletin renders this workspace inside its modal form.
 */
export function EditorWorkspace({
  history,
  children,
  rail,
  className,
  mainClassName,
}: EditorWorkspaceProps) {
  return (
    <Editor.HistoryProvider
      canUndo={history.canUndo}
      canRedo={history.canRedo}
      onUndo={history.onUndo}
      onRedo={history.onRedo}
    >
      <div data-editor-workspace="" className={cn('grid', className)}>
        <div data-editor-workspace-main="" className={mainClassName}>
          {children}
        </div>
        {/*
          The rail fills the row and lets its single child stretch both ways.
          A plain wrapper would leave the bulletin preview's bordered surface
          only as tall as its content.
        */}
        <div data-editor-workspace-rail="" className="flex min-w-0 [&>*]:min-w-0 [&>*]:flex-1">
          {rail}
        </div>
      </div>
    </Editor.HistoryProvider>
  );
}
