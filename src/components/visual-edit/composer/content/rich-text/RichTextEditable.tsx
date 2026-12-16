'use client';

import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { useContentEditableBinding } from '@/components/editor/useContentEditableBinding';
import { stripTags } from '@/lib/blocks';

interface RichTextEditableProps {
  id?: string;
  value: string;
  onChange: (html: string, intent?: string | null) => void;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  minHeightClassName?: string;
  editorRef?: RefObject<HTMLDivElement | null>;
  dataListIndex?: number;
  onFormatShortcut?: (command: InlineFormatCommand) => void;
  onEnter?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onBackspace?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

/**
 * One uncontrolled `contentEditable` whose HTML is the value the block owns.
 *
 * The shared `useContentEditableBinding` owns the DOM lifecycle: external value
 * sync, selection memory, link-click/drop suppression, paste conversion,
 * shortcut dispatch and Enter/Backspace hooks. This component supplies the
 * block's placeholder and the composition-specific Enter/Backspace callbacks,
 * and never keeps a second copy of the HTML.
 */
export function RichTextEditable({
  id,
  value,
  onChange,
  ariaLabelledBy,
  ariaLabel,
  placeholder,
  className,
  minHeightClassName = 'min-h-6',
  editorRef,
  dataListIndex,
  onFormatShortcut,
  onEnter,
  onBackspace,
}: RichTextEditableProps) {
  const showPlaceholder = !stripTags(value).trim();
  const { editableProps } = useContentEditableBinding({
    value,
    onChange,
    editorRef,
    id,
    ariaLabelledBy,
    ariaLabel,
    placeholder,
    dataListIndex,
    multiline: true,
    className: `${minHeightClassName} ${className ?? ''}`.trim(),
    onFormatShortcut,
    onEnter,
    onBackspace,
  });

  return (
    <div className="relative">
      {showPlaceholder && placeholder ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 truncate text-slate-400"
        >
          {placeholder}
        </span>
      ) : null}
      <div {...editableProps} />
    </div>
  );
}
