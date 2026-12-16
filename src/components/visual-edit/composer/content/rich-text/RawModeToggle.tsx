'use client';

import { Code2, Eye } from 'lucide-react';

interface RawModeToggleProps {
  raw: boolean;
  ariaLabel: string;
  title: string;
  onToggle: () => void;
}

/** The visual/raw switch, so both editors cannot drift apart on its chrome. */
export function RawModeToggle({ raw, ariaLabel, title, onToggle }: RawModeToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={raw}
      aria-label={ariaLabel}
      title={title}
      onClick={onToggle}
      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
        raw
          ? 'border-accent-gold/50 bg-accent-gold/15 text-accent-gold'
          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
      }`}
    >
      {raw ? <Eye size={11} /> : <Code2 size={11} />}
      <span>{raw ? 'Visual' : 'HTML'}</span>
    </button>
  );
}
