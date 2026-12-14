/**
 * The two presentations of the same block field.
 *
 * The inline editor sits inside a document row; the visual composer's
 * inspector sits in a dark side panel. They need different classes, not
 * different field behaviour. Keeping the classes here means a field component
 * can be rendered by either surface without branching on styling in every
 * block module.
 */
export type BlockEditorSurface = 'inline' | 'inspector';

export interface BlockEditorPreset {
  /** Layout for a row of text fields. */
  fieldsClass: string;
  labelClass: string;
  inputClass: string;
  errorClass: string;
  warningClass: string;
  sourceClass: string;
  codeLabelClass: string;
  codeInputClass: string;
}

export const BLOCK_EDITOR_PRESETS: Record<BlockEditorSurface, BlockEditorPreset> = {
  inline: {
    fieldsClass: 'grid gap-2 sm:grid-cols-2',
    labelClass: 'block text-xs font-medium text-muted-foreground',
    inputClass:
      'mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary',
    errorClass: 'mt-2 text-xs font-medium text-accent-red',
    warningClass: 'mt-2 text-[11px] font-medium text-accent-gold',
    sourceClass: '',
    codeLabelClass: 'block text-xs font-medium text-muted-foreground',
    codeInputClass:
      'w-full rounded-lg border border-border bg-secondary px-3 py-2 font-mono text-sm text-ink-on-dark focus-visible:ring-2 focus-visible:ring-primary',
  },
  inspector: {
    fieldsClass: 'space-y-3',
    labelClass: 'block text-[10px] text-slate-400 mb-1',
    inputClass:
      'w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:border-accent-gold/50 focus:outline-none transition-colors',
    errorClass: 'text-[11px] font-medium text-accent-red',
    warningClass: 'text-[11px] font-medium text-accent-gold',
    sourceClass: 'space-y-3',
    codeLabelClass: 'block text-slate-300 font-bold',
    codeInputClass:
      'w-full rounded-xl border border-white/10 bg-slate-900 p-3 text-emerald-400 placeholder:text-white/40 focus:border-accent-gold/50 focus:outline-none font-mono text-[11px]',
  },
};
