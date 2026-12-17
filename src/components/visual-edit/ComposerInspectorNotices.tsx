'use client';

import { AlertTriangle, Eye } from 'lucide-react';
import { DraftRecoveryNotice } from '@/components/admin/editorial/DraftRecoveryNotice';
import type { StoredDraft } from '@/lib/draft-recovery';
import type { ComposerInspectorBlockTarget } from './composer-inspector-contract';

export interface ComposerInspectorNoticesProps {
  recovered: StoredDraft | null;
  onAcceptRecovery: () => void;
  onDiscardRecovery: () => void;
  designDirty: boolean;
  previewContentHtml: string | null;
  showLivePreviewStatus: boolean;
  removedTargetCount: number;
  isBatchMode: boolean;
  selectedBlockIndexes: readonly number[];
  selectedBlockTargets: readonly ComposerInspectorBlockTarget[];
}

/**
 * The inspector's status banners, in the order an operator reads them:
 * live page preview, recovered local draft, shortened batch target list and
 * the batch scope summary.
 */
export function ComposerInspectorNotices({
  recovered,
  onAcceptRecovery,
  onDiscardRecovery,
  designDirty,
  previewContentHtml,
  showLivePreviewStatus,
  removedTargetCount,
  isBatchMode,
  selectedBlockIndexes,
  selectedBlockTargets,
}: ComposerInspectorNoticesProps) {
  return (
    <>
      {/*
        The page is the preview now. Say so while the draft is live, and say
        the part that matters: this is a draft, not a write. An operator who does
        not know the difference is one Esc away from a scare they did not earn.
        The last sentence is the honest part: the preview paints copy, classes,
        inline theme and the badge, but inline CSS on a block that will be
        wrapped, and the anchor id, only exist after the save.

        The gate is "something is painted", not "something is dirty". A copy
        draft on markup with no single root has nothing to paint, and a banner
        that claimed otherwise would be the bug this line exists to avoid.
      */}
      {(designDirty || previewContentHtml !== null) && showLivePreviewStatus ? (
        <p
          data-testid="composer-live-preview-status"
          className="flex items-center gap-1.5 border-b border-emerald-400/20 bg-emerald-500/[0.07] px-5 py-1.5 text-[10px] font-semibold text-emerald-200"
        >
          <Eye size={11} className="shrink-0" aria-hidden="true" />
          <span>
            Previewing on the page — nothing is saved until you apply. Inline CSS and anchor id
            apply on save.
          </span>
        </p>
      ) : null}

      {recovered ? (
        <DraftRecoveryNotice
          tone="dark"
          recovered={recovered}
          onAccept={onAcceptRecovery}
          onDiscard={onDiscardRecovery}
          className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-100"
        />
      ) : null}

      {/* A batch that lost a block says so, instead of quietly styling fewer. */}
      {removedTargetCount > 0 ? (
        <p
          role="status"
          className="flex items-start gap-1.5 border-b border-rose-400/30 bg-rose-500/10 px-5 py-2 text-[10px] leading-relaxed text-rose-200"
        >
          <AlertTriangle size={11} className="mt-0.5 shrink-0" />
          <span>
            {removedTargetCount === 1
              ? '1 of the blocks you chose is'
              : `${removedTargetCount} of the blocks you chose are`}{' '}
            no longer on the page and will not be styled.
          </span>
        </p>
      ) : null}

      {/* Batch styling applies design controls only: the content and code tabs
          are hidden, and this says why rather than leaving a silent omission. */}
      {isBatchMode ? (
        <div className="border-b border-accent-gold/20 bg-accent-gold/[0.06] px-5 py-2 text-[10px] leading-relaxed text-accent-gold">
          <p>
            Batch styling applies design controls to all {selectedBlockIndexes.length} blocks. Each
            block keeps its own copy, anchor id and code.
          </p>

          {/* The scope, not merely the size of it. */}
          {selectedBlockTargets.length > 0 ? (
            <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Blocks this batch will style">
              {selectedBlockTargets.slice(0, 4).map((target) => (
                <li
                  key={target.index}
                  data-testid="batch-target"
                  className="inline-flex max-w-[190px] items-center gap-1 rounded-full border border-accent-gold/30 bg-slate-950/40 px-2 py-0.5"
                >
                  <span className="shrink-0 text-[9px] font-black uppercase tracking-wider text-accent-gold/80">
                    {target.type}
                  </span>
                  <span className="truncate text-[10px] text-slate-200">{target.label}</span>
                </li>
              ))}
              {selectedBlockTargets.length > 4 ? (
                <li className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                  +{selectedBlockTargets.length - 4} more
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
