'use client';

import { Lock } from 'lucide-react';
import { useId } from 'react';

export type UnsupportedBlockFieldsProps =
  | { surface: 'inline'; html: string }
  | {
      surface: 'inspector';
      html: string;
      /** Required: the inspector is the only surface that may change the markup. */
      onChange: (html: string) => void;
      id?: string;
    };

/**
 * Preserved markup, in both presentations.
 *
 * The inline surface shows the words and says the block is read-only, because
 * opening a page and saving it must never delete content the editor did not
 * author. The inspector is the deliberate escape hatch: one labelled textarea,
 * the same field the rest of the inspector uses. The props are a union, so the
 * editable presentation cannot compile without its write handler — a textarea
 * that silently ignores input is not expressible.
 */
export function UnsupportedBlockFields(props: UnsupportedBlockFieldsProps) {
  const generatedId = useId();

  if (props.surface === 'inline') {
    return (
      <div
        data-testid="unsupported-block-fields"
        data-surface="inline"
        className="rounded-xl border border-amber-300 bg-amber-50 p-4"
      >
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800">
          <Lock size={13} aria-hidden="true" />
          Unsupported markup — preserved, not editable
        </p>
        <p className="mt-1.5 text-sm text-amber-900">
          This block uses markup the editor has no control for. It is kept exactly as written so
          saving does not delete it, but you cannot edit it here.
        </p>
        <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-surface-card/70 p-2 text-xs text-amber-900">
          {props.html}
        </pre>
      </div>
    );
  }

  const { html, onChange, id } = props;
  const fieldId = id ?? generatedId;

  return (
    <div data-testid="unsupported-block-fields" data-surface="inspector" className="space-y-2">
      <label htmlFor={fieldId} className="block text-slate-300 font-bold">
        Raw HTML Markup
      </label>
      <textarea
        id={fieldId}
        rows={8}
        value={html}
        onChange={(event) => onChange(event.target.value)}
        placeholder="<div>...</div>"
        className="w-full rounded-xl border border-white/10 bg-slate-900 p-3 text-sky-400 placeholder:text-white/40 focus:border-accent-gold/50 focus:outline-none font-mono text-[11px]"
      />
    </div>
  );
}
