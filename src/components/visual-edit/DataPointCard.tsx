'use client';

import { Check, Copy, Crosshair, Loader2, RotateCcw } from 'lucide-react';
import type React from 'react';

export interface ScannedDataPoint {
  key: string;
  group: string;
  initialValue: string;
  currentValue: string;
  isDirty: boolean;
  element: HTMLElement | null;
  /** Every rendered node for this key; repeated labels share one CMS row. */
  elements: HTMLElement[];
}

interface DataPointCardProps {
  dp: ScannedDataPoint;
  label?: string;
  isSaving: boolean;
  onCopy: (key: string) => void;
  onSpotlight: (dp: ScannedDataPoint) => void;
  onValueChange: (key: string, value: string) => void;
  onReset: (dp: ScannedDataPoint) => void;
  onSave: (dp: ScannedDataPoint) => void;
}

export const DataPointCard: React.FC<DataPointCardProps> = ({
  dp,
  label,
  isSaving,
  onCopy,
  onSpotlight,
  onValueChange,
  onReset,
  onSave,
}) => {
  return (
    <div
      data-datapoint-card={dp.key}
      className={`rounded-xl border p-3.5 transition-[border-color,background-color,box-shadow] duration-150 ${
        dp.isDirty
          ? 'border-accent-gold/60 bg-accent-gold/5 shadow-md shadow-accent-gold/5'
          : 'border-white/10 bg-white/5 hover:border-white/20'
      }`}
    >
      {/* Card Top */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`truncate text-xs font-bold ${label ? 'text-white' : 'font-mono text-sky-400'}`}
              title={dp.key}
            >
              {label ?? dp.key}
            </span>
            {dp.isDirty && (
              <span className="shrink-0 rounded bg-accent-gold/20 border border-accent-gold/40 px-1.5 py-0.2 text-[9px] font-bold text-accent-gold uppercase">
                Modified
              </span>
            )}
          </div>
          {label ? (
            <p className="mt-0.5 truncate font-mono text-[10px] text-sky-400/80" title={dp.key}>
              {dp.key}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onCopy(dp.key)}
            title="Copy DataPoint key"
            aria-label={`Copy key ${dp.key}`}
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Copy size={12} />
          </button>

          <button
            type="button"
            onClick={() => onSpotlight(dp)}
            title="Scroll & Spotlight this field on the live page"
            aria-label={`Spotlight ${dp.key}`}
            className="inline-flex items-center gap-1 rounded bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 text-[10px] font-bold text-sky-300 hover:bg-sky-500/25 transition-colors cursor-pointer"
          >
            <Crosshair size={11} />
            <span>Spotlight</span>
          </button>
        </div>
      </div>

      {/* Value Input */}
      <div className="space-y-2">
        <textarea
          rows={dp.currentValue.length > 80 ? 3 : 2}
          value={dp.currentValue}
          onChange={(e) => onValueChange(dp.key, e.target.value)}
          placeholder="Empty string..."
          className="w-full rounded-lg border border-white/15 bg-black/50 p-2.5 text-xs text-white leading-relaxed placeholder:text-white/40 focus:border-accent-gold focus:outline-none focus:ring-1 focus:ring-accent-gold"
        />

        {/* Card Footer Actions */}
        <div className="flex items-center justify-between text-xs pt-1">
          <div className="flex items-center gap-2">
            {dp.isDirty && (
              <button
                type="button"
                onClick={() => onReset(dp)}
                title="Revert changes to initial value"
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white transition-colors"
              >
                <RotateCcw size={11} />
                <span>Revert</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!dp.isDirty || isSaving}
            onClick={() => onSave(dp)}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors disabled:opacity-40 ${
              dp.isDirty
                ? 'bg-accent-gold text-ink-strong hover:bg-amber-400 cursor-pointer'
                : 'bg-white/10 text-slate-400'
            }`}
          >
            {isSaving ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Check size={12} className="stroke-[3]" />
            )}
            <span>{isSaving ? 'Saving' : 'Save Field'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
