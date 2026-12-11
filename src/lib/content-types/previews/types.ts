import type { ComponentType } from 'react';
import type { ContentType } from '../types';

/** A preview key: every stored content type plus the separate bulletin row. */
export type PreviewKey = ContentType | 'newsletter';

interface BasePreviewInput {
  /** Selects the per-type renderer. */
  previewKey: PreviewKey;
  /** The live draft title, before any type-specific placeholder is applied. */
  title: string;
}

/** A live `content` row draft: page, post, action or event. */
export interface ContentPreviewInput extends BasePreviewInput {
  previewKey: ContentType;
  body: string;
  featuredImage: string;
  /**
   * The row's creation time — the field `src/app/[slug]/page.tsx` prints as
   * "Published". It is not `published_at`.
   */
  createdAt: string | null;
}

/** A live bulletin draft from the civic newsletter editor. */
export interface NewsletterPreviewInput extends BasePreviewInput {
  previewKey: 'newsletter';
  dateLabel: string;
  description: string;
  /** The archive's active search, so the card preview shows the same crop. */
  query?: string;
  body: string;
  pdfUrl: string;
  archiveUrl: string;
  topics: string[];
  scheduled: boolean;
}

/** The same input every editor hands to the one shared preview shell. */
export type PreviewInput = ContentPreviewInput | NewsletterPreviewInput;

export interface PreviewRendererProps {
  input: PreviewInput;
}

type PreviewRenderer = ComponentType<PreviewRendererProps>;

/**
 * One per-type entry. The renderer owns the visual output; `chrome` decides
 * whether the shared shell adds the full-page dialog around it or renders it
 * inline in the editor it belongs to.
 */
export interface PreviewRendererEntry {
  chrome: 'dialog' | 'inline';
  renderer: PreviewRenderer;
}

/** Narrow a shared draft to a `content` row. */
export function isContentPreviewInput(input: PreviewInput): input is ContentPreviewInput {
  return input.previewKey !== 'newsletter';
}
