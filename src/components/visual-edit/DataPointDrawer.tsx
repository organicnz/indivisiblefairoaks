'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Database, Filter, Loader2, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import type React from 'react';
import { DataPointCard, type ScannedDataPoint } from './DataPointCard';
import { useDataPointDrawer } from './useDataPointDrawer';

export type { ScannedDataPoint };

interface DataPointDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onHighlightElement?: (key: string) => void;
}

export const DataPointDrawer: React.FC<DataPointDrawerProps> = ({
  isOpen,
  onClose,
  onHighlightElement,
}) => {
  const {
    dataPoints,
    searchQuery,
    setSearchQuery,
    selectedGroup,
    setSelectedGroup,
    savingKeys,
    isSavingAll,
    closePrompt,
    setClosePrompt,
    labels,
    groups,
    filtered,
    dirtyCount,
    scanDataPoints,
    requestClose,
    discardUnsavedAndClose,
    handleValueChange,
    handleSpotlight,
    handleSaveOne,
    handleSaveAllModified,
    handleResetOne,
    handleCopyKey,
  } = useDataPointDrawer(isOpen, onClose, onHighlightElement);

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && requestClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in-0" />
        <Dialog.Content
          aria-label="Page DataPoints Manager"
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-white/15 bg-secondary text-white shadow-2xl animate-in slide-in-from-right duration-200 focus:outline-none overscroll-contain"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-6 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-accent-gold/20 text-accent-gold border border-accent-gold/40">
                <Database size={18} />
              </div>
              <div>
                <Dialog.Title className="text-base font-black uppercase tracking-wider text-white">
                  Page DataPoints Matrix
                </Dialog.Title>
                <Dialog.Description className="text-xs text-ink-muted-on-dark">
                  {dataPoints.length} live database fields detected on this page
                </Dialog.Description>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scanDataPoints(true)}
                title="Rescan page for DataPoints"
                aria-label="Rescan page"
                className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition-colors focus-visible:ring-2 focus-visible:ring-accent-gold"
              >
                <RefreshCw size={14} />
              </button>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Close DataPoints drawer"
                className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-accent-gold"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Search & Group Filter Bar */}
          <div className="shrink-0 space-y-3 border-b border-white/10 bg-surface-card/40 p-4">
            <div className="relative">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search keys or copy (e.g. 'gallery.hero', 'No Kings')…"
                className="w-full rounded-xl border border-white/15 bg-black/40 pl-10 pr-4 py-2 text-xs text-white placeholder:text-white/40 focus:border-accent-gold focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-gold"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs focus-visible:ring-1 focus-visible:ring-accent-gold rounded"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
              <Filter size={13} className="text-slate-400 shrink-0 mr-1" />
              {groups.map((grp) => {
                const count =
                  grp === 'all'
                    ? dataPoints.length
                    : dataPoints.filter((d) => d.group === grp).length;
                const isSelected = selectedGroup === grp;
                return (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => setSelectedGroup(grp)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-accent-gold ${
                      isSelected
                        ? 'bg-accent-gold text-ink-strong shadow-xs'
                        : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span>{grp}</span>
                    <span className="ml-1 opacity-70 font-mono text-[10px]">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Items List */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3.5">
            {filtered.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <Database size={28} className="mx-auto text-slate-400 opacity-60" />
                <p className="text-sm font-semibold text-slate-300">No matching DataPoints found</p>
                <p className="text-xs text-ink-muted-on-dark">
                  Try clearing your search query or group filter
                </p>
              </div>
            ) : (
              filtered.map((dp) => (
                <DataPointCard
                  key={dp.key}
                  dp={dp}
                  label={labels[dp.key]}
                  isSaving={savingKeys.has(dp.key)}
                  onCopy={handleCopyKey}
                  onSpotlight={handleSpotlight}
                  onValueChange={handleValueChange}
                  onReset={handleResetOne}
                  onSave={(item) => void handleSaveOne(item)}
                />
              ))
            )}
          </div>

          {closePrompt ? (
            <div
              role="alertdialog"
              aria-label="Unsaved DataPoint changes"
              className="shrink-0 border-t border-amber-500/35 bg-amber-500/10 px-5 py-3"
            >
              <p className="text-xs font-bold text-accent-gold">
                Close with {dirtyCount} unsaved field{dirtyCount === 1 ? '' : 's'}?
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted-on-dark">
                Closing now restores those fields on the page. Saved fields are not affected.
              </p>
              <div className="mt-2 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClosePrompt(false)}
                  autoFocus
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-200 transition-colors hover:bg-white/10"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={discardUnsavedAndClose}
                  className="rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-bold text-accent transition-colors hover:bg-accent/25"
                >
                  Discard and close
                </button>
              </div>
            </div>
          ) : null}

          {/* Drawer Footer with Batch Save */}
          <div className="shrink-0 flex items-center justify-between border-t border-white/10 bg-secondary px-6 py-3.5">
            <span className="text-xs text-ink-muted-on-dark font-mono">
              {dirtyCount > 0 ? (
                <span className="text-accent-gold font-bold">
                  {dirtyCount} modified unsaved field(s)
                </span>
              ) : (
                'All fields synced with live DOM'
              )}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={requestClose}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                Close
              </button>

              <button
                type="button"
                disabled={dirtyCount === 0 || isSavingAll}
                onClick={handleSaveAllModified}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent text-ink-strong px-4 py-1.5 text-xs font-black uppercase tracking-wider hover:bg-accent-gold transition-colors disabled:opacity-40 cursor-pointer shadow-raised"
              >
                {isSavingAll ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Sparkles size={13} />
                )}
                <span>Save All ({dirtyCount})</span>
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
