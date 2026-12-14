'use client';

import { CALLOUT_TONES, type CalloutTone } from '@/lib/blocks';
import type { BlockEditorSurface } from './presets';

export interface CalloutToneFieldProps {
  surface: BlockEditorSurface;
  tone: CalloutTone;
  onChange: (tone: CalloutTone) => void;
}

/**
 * The one callout tone control.
 *
 * The inline row uses a select and the composer uses pressed buttons, but the
 * allowed tones come from `CALLOUT_TONES` and the label and state contract are
 * defined here once. A new tone cannot reach one surface and miss the other.
 */
export function CalloutToneField({ surface, tone, onChange }: CalloutToneFieldProps) {
  if (surface === 'inline') {
    return (
      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        Tone
        <select
          value={tone}
          onChange={(event) => onChange(event.target.value as CalloutTone)}
          className="rounded-lg border border-border bg-surface-card px-2 py-1 text-xs focus-visible:ring-2 focus-visible:ring-primary"
        >
          {CALLOUT_TONES.map((option) => (
            <option key={option} value={option}>
              {option[0].toUpperCase() + option.slice(1)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <div className="space-y-3">
      <span className="block font-bold text-slate-300">Callout Tone</span>
      <div className="flex gap-2">
        {CALLOUT_TONES.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            aria-pressed={tone === option}
            className={`flex-1 rounded-lg border py-1.5 font-bold capitalize transition-colors ${
              tone === option
                ? 'border-accent-gold bg-accent-gold font-black text-ink-strong'
                : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
