'use client';

import { Lock } from 'lucide-react';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * Preserved markup the model cannot represent.
 *
 * It is shown read-only so opening a page and saving it never deletes content
 * the editor did not author.
 */
export function UnsupportedBlockEditor({ block }: InlineBlockEditorProps) {
  if (block.type !== 'unsupported') return null;
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
        <Lock size={13} aria-hidden="true" />
        Unsupported markup — preserved, not editable
      </p>
      <p className="mt-1.5 text-sm text-amber-900">
        This block uses markup the editor has no control for. It is kept exactly as written so
        saving does not delete it, but you cannot edit it here.
      </p>
      <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-surface-card/70 p-2 text-xs text-amber-900">
        {block.html}
      </pre>
    </div>
  );
}
