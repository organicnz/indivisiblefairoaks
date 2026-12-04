'use client';

import { Sparkles, Wand2 } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { NewsFieldHeader } from '@/components/admin/news/NewsFieldHeader';
import { NewsTextReview } from '@/components/admin/news/NewsTextReview';
import { NewsTextStats } from '@/components/admin/news/NewsTextStats';
import { countPersistedGraphemes } from '@/lib/editor/graphemes';
import { inspectNewsText } from '@/lib/news-text';
import { cn } from '@/lib/utils';

type GeneratedSummaryAction = {
  onUse: () => void;
  label?: string;
};

type NewsSummaryFieldProps = {
  /** Stable id used by the label, help copy, and textarea. */
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Maximum reader-visible characters, not UTF-16 code units. */
  maxGraphemes: number;
  /** How much of the summary the public card can show before it clamps. */
  cardLength: number;
  help: ReactNode;
  rows?: number;
  required?: boolean;
  placeholder?: string;
  generatedSummary?: GeneratedSummaryAction;
  className?: string;
};

/**
 * The one summary editor used by bulletins and news posts.
 *
 * Counting, live readability statistics, paste cleanup, the optional generated
 * summary action and the editorial review used to be copied into each editor.
 * Keeping them here means a new summary field gets the same affordances, the
 * same accessible description, and the same advice without another bespoke
 * implementation.
 */
export function NewsSummaryField({
  id,
  label,
  value,
  onChange,
  maxGraphemes,
  cardLength,
  help,
  rows = 4,
  required = false,
  placeholder,
  generatedSummary,
  className,
}: NewsSummaryFieldProps) {
  const { analysis, suggestions, tidied, canTidy } = inspectNewsText(value, { cardLength });
  const [limitNotice, setLimitNotice] = useState<{
    message: string;
    forValue: string;
    forMax: number;
  } | null>(null);
  // A parent can replace the value (a saved row, a generated summary, a reset)
  // while a refusal notice from the previous value is still on screen. Deriving
  // the visible notice from the values it describes clears it in the same
  // render, with no effect and no stale frame.
  const visibleLimitNotice =
    limitNotice?.forValue === value && limitNotice.forMax === maxGraphemes
      ? limitNotice.message
      : null;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef({ start: 0, end: 0 });
  const helpId = `${id}-help`;
  const limitId = `${id}-limit`;
  const reviewId = `${id}-review`;
  const describedBy = value.trim() ? `${helpId} ${reviewId}` : helpId;

  const rememberSelection = (target: HTMLTextAreaElement) => {
    selectionRef.current = { start: target.selectionStart, end: target.selectionEnd };
  };

  return (
    <div className={cn(className)}>
      <NewsFieldHeader
        label={label}
        htmlFor={id}
        required={required}
        count={`${analysis.characters}/${maxGraphemes} characters`}
      />

      <textarea
        ref={textareaRef}
        id={id}
        value={value}
        onSelect={(event) => rememberSelection(event.currentTarget)}
        onClick={(event) => rememberSelection(event.currentTarget)}
        onKeyDown={(event) => rememberSelection(event.currentTarget)}
        onPaste={(event) => rememberSelection(event.currentTarget)}
        onChange={(event) => {
          const next = event.target.value;
          // The server trims before it measures, so invisible leading/trailing
          // whitespace must not spend the author's budget here either.
          const nextCount = countPersistedGraphemes(next);
          // Reject an over-limit edit instead of trimming it: a middle insertion
          // would otherwise preserve the new character and silently drop the
          // last existing one. Changes that reduce an already-over-limit value
          // stay available so a legacy row can be repaired.
          if (nextCount <= maxGraphemes || nextCount <= analysis.characters) {
            setLimitNotice(null);
            onChange(next);
          } else {
            // A rejection that changes nothing on screen reads as a broken
            // textarea. Name the measured count and the ceiling instead.
            setLimitNotice({
              message: `That edit would be ${nextCount} characters. The limit is ${maxGraphemes}. Shorten the summary first.`,
              forValue: value,
              forMax: maxGraphemes,
            });
            // React restores the controlled value after this handler. Restore
            // the caret too, or a paste rejected at character zero leaves the
            // cursor at the end of the old text and the next keystroke lands
            // in the wrong place.
            const selection = selectionRef.current;
            queueMicrotask(() => {
              const target = textareaRef.current;
              if (!target) return;
              const start = Math.min(selection.start, value.length);
              const end = Math.min(selection.end, value.length);
              target.setSelectionRange(start, end);
            });
          }
        }}
        rows={rows}
        placeholder={placeholder}
        required={required}
        aria-describedby={visibleLimitNotice ? `${describedBy} ${limitId}` : describedBy}
        className="w-full resize-y rounded-sm border border-border bg-background px-3.5 py-2.5 text-sm font-medium leading-relaxed transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
      />

      {visibleLimitNotice ? (
        <p
          id={limitId}
          role="status"
          className="mt-1 text-[10px] font-bold leading-relaxed text-amber-700 dark:text-amber-300"
        >
          {visibleLimitNotice}
        </p>
      ) : null}

      <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <p
          id={helpId}
          className="min-w-0 flex-1 basis-48 break-words text-[10px] leading-relaxed text-muted-foreground"
        >
          {help}
          {analysis.words > 0 ? (
            <>
              {' '}
              <NewsTextStats analysis={analysis} />
            </>
          ) : null}
        </p>

        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {generatedSummary ? (
            <button
              type="button"
              onClick={() => {
                setLimitNotice(null);
                generatedSummary.onUse();
              }}
              className="inline-flex items-center gap-1 text-[10px] font-bold text-primary-ink transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-primary-on-dark"
            >
              <Wand2 size={11} aria-hidden="true" />
              {generatedSummary.label ?? 'Use generated'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setLimitNotice(null);
              onChange(tidied);
            }}
            disabled={!canTidy}
            title="Normalize line breaks and repeated spaces without changing the wording"
            aria-label="Tidy summary spacing"
            className="inline-flex items-center gap-1 text-[10px] font-bold text-primary-ink transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40 dark:text-primary-on-dark"
          >
            <Sparkles size={11} aria-hidden="true" />
            Tidy spacing
          </button>
        </div>
      </div>

      <NewsTextReview id={reviewId} value={value} suggestions={suggestions} />
    </div>
  );
}
