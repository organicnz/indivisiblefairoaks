'use client';

import { useCallback, useId, useRef, useState } from 'react';
import { RichTextCanvas } from '@/components/editor/blocks/rich-text';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { RawModeToggle } from './RawModeToggle';
import { RichTextEditable } from './RichTextEditable';
import { type RichTextActions, RichTextToolbar } from './RichTextToolbar';
import { richTextStats } from './richTextMetrics';

export interface RichTextBlockEditorProps {
  /** Optional id for the editable/raw field; keeps caller-provided selectors. */
  id?: string;
  label: string;
  value: string;
  onChange: (value: string, intent?: string | null) => void;
  placeholder?: string;
  variant: 'paragraph' | 'heading' | 'quote' | 'callout';
}

const VARIANT_STYLES: Record<RichTextBlockEditorProps['variant'], string> = {
  paragraph: 'text-sm leading-relaxed text-slate-100',
  heading: 'text-xl font-black leading-tight text-white',
  quote: 'border-l-2 border-accent-gold/60 pl-3 text-sm italic leading-relaxed text-slate-100',
  callout: 'text-sm leading-relaxed text-slate-100',
};

const VARIANT_ROWS: Record<RichTextBlockEditorProps['variant'], number> = {
  paragraph: 6,
  heading: 3,
  quote: 4,
  callout: 4,
};

/**
 * The visual editor for a block whose model value is inline HTML.
 *
 * Paragraphs, headings, quotes and callouts differ in typography, not in
 * editing: all four store an inline-HTML string, so one component gives them
 * the same toolbar, shortcuts, link flow and raw-HTML escape hatch.
 */
export function RichTextBlockEditor({
  id: explicitId,
  label,
  value,
  onChange,
  placeholder = 'Write here…',
  variant,
}: RichTextBlockEditorProps) {
  const autoId = useId();
  const id = explicitId ?? autoId;
  const labelId = `${id}-label`;
  const editorRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef<RichTextActions | null>(null);
  const [raw, setRaw] = useState(false);
  const { words, chars } = richTextStats(value);

  const handleShortcut = useCallback((command: InlineFormatCommand) => {
    actionsRef.current?.applyCommand(command);
  }, []);

  return (
    <RichTextCanvas
      surface="inspector"
      id={id}
      label={label}
      labelId={labelId}
      value={value}
      onChange={onChange}
      raw={raw}
      rawRows={VARIANT_ROWS[variant]}
      headerAction={
        <RawModeToggle
          raw={raw}
          ariaLabel={raw ? 'Edit visually' : 'Edit raw HTML'}
          title={raw ? 'Return to the visual editor' : 'Edit the saved HTML directly'}
          onToggle={() => setRaw((current) => !current)}
        />
      }
      toolbar={
        <RichTextToolbar
          getEditor={() => editorRef.current}
          onCommit={(editor, intent) => onChange(editor.innerHTML, intent)}
          actionsRef={actionsRef}
        />
      }
      editable={
        <RichTextEditable
          id={id}
          value={value}
          onChange={onChange}
          ariaLabelledBy={labelId}
          placeholder={placeholder}
          className={VARIANT_STYLES[variant]}
          minHeightClassName="min-h-16"
          editorRef={editorRef}
          onFormatShortcut={handleShortcut}
        />
      }
      stats={
        <>
          <span>
            {words} {words === 1 ? 'word' : 'words'} · {chars} {chars === 1 ? 'char' : 'chars'}
          </span>
          <span>{raw ? 'Raw HTML' : 'Visual editor'}</span>
        </>
      }
    />
  );
}
