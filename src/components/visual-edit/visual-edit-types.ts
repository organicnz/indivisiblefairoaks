import type { ImageHistoryFailure } from '@/lib/visual-edit/image-history';

/** An open in-place text edit, owned by the overlay until commit or cancel. */
export interface InlineEditSession {
  element: HTMLElement;
  initialHtml: string;
  dataPointKey: string | null;
  copyRegionId: string | null;
  blockIndex: number | null;
  href: string | null;
  top: number;
  left: number;
}

/** What the overlay needs to remember while a link dialog is open. */
export interface LinkModalRequest {
  url: string;
  editAnchor?: HTMLAnchorElement | null;
}

/** The result of an image write: saved, failed, or no savable destination. */
export type ImageWriteOutcome = 'saved' | 'failed' | 'unsupported';

/** An open image edit, including its rollback history. */
export interface ImageEditSession {
  element: HTMLImageElement;
  initialSrc: string;
  initialAlt: string;
  copyRegionId: string | null;
  blockIndex: number | null;
  /** Stable block identity, so a reorder cannot retarget an image edit. */
  blockId: string | null;
  /** Position of this image among the block's images, for snapshot rewrites. */
  imageOrdinal: number;
  /** Identifies this image session; each write appends its sequence. */
  historyKey: string;
  /** Monotonic suffix so every optimistic write has its own history entry. */
  writeCount: number;
  /** First failed write in the current run, cleared after a persisted write. */
  failureKey: string | null;
  /** Every image state a failed write installed in the current run. */
  failedImages: ImageHistoryFailure[];
  /** Last image state in this session that reached the backend. */
  baseSrc: string;
  baseAlt: string;
}
