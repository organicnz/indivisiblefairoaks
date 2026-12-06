'use client';

import { cn } from '@/lib/utils';
import { EditorEmojiPicker } from './EditorEmojiPicker';
import { EditorCount } from './EditorStatus';
import { type EditorFeature, useEditorContext } from './editor-context';

type EditorToolbarProps = {
  /** The authority for what this mode can do. No button a mode cannot perform. */
  features?: readonly EditorFeature[];
  className?: string;
};

/**
 * The one editorial toolbar for the plain/email family.
 *
 * Rich surfaces will render the same component with more features once their
 * engine is chosen (issue #210). For now plain prose gets exactly what applies:
 * the shared emoji picker and a grapheme count.
 */
export function EditorToolbar({ features = ['emoji', 'count'], className }: EditorToolbarProps) {
  const context = useEditorContext();
  const showEmoji = features.includes('emoji');
  const showCount = features.includes('count');

  return (
    <div className={cn('flex min-h-8 items-center justify-end gap-2', className)}>
      {showCount ? <EditorCount count={context.count} maxGraphemes={context.maxGraphemes} /> : null}
      {showEmoji ? (
        <EditorEmojiPicker onSelect={context.insertEmoji} disabled={context.disabled} />
      ) : null}
    </div>
  );
}
