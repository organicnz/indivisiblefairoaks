export type TableEditorSurface = 'inline' | 'inspector';

export interface TableEditorPreset {
  root: string;
  toolbar: string;
  button: string;
  select: string;
  cell: string;
  headerCell: string;
}

export const TABLE_EDITOR_PRESETS: Record<TableEditorSurface, TableEditorPreset> = {
  inline: {
    root: '',
    toolbar: 'mb-2 flex flex-wrap items-center gap-2',
    button:
      'inline-flex h-6 cursor-pointer items-center gap-1 rounded-lg border border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary',
    select:
      'h-6 rounded-lg border border-border bg-surface-card px-1.5 text-xs text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary',
    cell: 'w-full min-w-24 rounded border border-border bg-surface-card px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-primary',
    headerCell:
      'w-full min-w-24 rounded border border-border bg-surface-card px-2 py-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary',
  },
  inspector: {
    root: 'space-y-4',
    toolbar: '',
    button:
      'inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer',
    select:
      'inline-flex size-5 items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer',
    cell: 'w-full rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-white focus:border-accent-gold/50 focus-visible:ring-1 focus-visible:ring-accent-gold',
    headerCell:
      'w-full rounded border border-white/10 bg-white/5 px-2 py-1 text-xs font-medium text-white focus:border-accent-gold/50 focus-visible:ring-1 focus-visible:ring-accent-gold',
  },
};
