export const STICKY_STRIP_CLASS =
  'sticky top-0 z-10 -mx-5 -mt-5 mb-4 flex border-b border-white/10 bg-slate-950/90 px-3 py-1.5 backdrop-blur-md overflow-x-auto gap-1 text-[11px] no-scrollbar';
export const FILTER_STRIP_CLASS =
  'flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none border-b border-white/10';
const STICKY_BASE_CLASS =
  'shrink-0 px-2.5 py-1 rounded-lg font-medium transition-colors focus-visible:ring-1 focus-visible:ring-accent-gold';
export const STICKY_ACTIVE_CLASS = `${STICKY_BASE_CLASS} bg-accent-gold text-ink-strong font-bold shadow-xs`;
export const STICKY_INACTIVE_CLASS = `${STICKY_BASE_CLASS} text-slate-400 hover:text-white hover:bg-white/5`;
const FILTER_BASE_CLASS =
  'px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer';
export const FILTER_ACTIVE_CLASS = `${FILTER_BASE_CLASS} bg-accent-gold/20 text-accent-gold border border-accent-gold/40`;
export const FILTER_INACTIVE_CLASS = `${FILTER_BASE_CLASS} bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 border border-transparent`;
