export type RichTextSurface = 'inline' | 'inspector';

export interface RichTextPreset {
  root: string;
  header: string;
  label: string;
  frame: string;
  body: string;
  stats: string;
  raw: string;
}

export const RICH_TEXT_PRESETS: Record<RichTextSurface, RichTextPreset> = {
  inline: {
    root: 'rounded-xl',
    header: '',
    label: '',
    frame: '',
    body: '',
    stats: '',
    raw: '',
  },
  inspector: {
    root: 'space-y-2',
    header: 'flex items-center justify-between gap-2',
    label: 'block font-bold text-slate-300',
    frame:
      'overflow-hidden rounded-xl border border-white/10 bg-white/5 transition-colors focus-within:border-accent-gold/50 focus-within:ring-1 focus-within:ring-accent-gold/30',
    body: 'p-3',
    stats: 'flex items-center justify-between gap-2 text-[10px] text-slate-400',
    raw: 'w-full rounded-xl border border-white/10 bg-white/5 p-3 font-mono text-[11px] text-white placeholder:text-white/40 focus:border-accent-gold/50 focus:outline-none focus:ring-1 focus:ring-accent-gold/40',
  },
};
