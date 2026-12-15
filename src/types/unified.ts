/**
 * Unified Domain Types — Visual Editor, CRM, Content, and Platform Integration
 *
 * Single source of truth for types shared across the visual editor, CRM,
 * content management, and Supabase platform integrations (Storage, Edge Functions,
 * S3 Media, and backend API surfaces).
 *
 * This file re-exports and extends types from domain-specific files to provide
 * a unified import path and ensures every backend surface (Postgres RLS,
 * Storage buckets, Edge Functions, and authorization gates) has a typed
 * contract.
 */

import type { CalloutTone, ContentBlockType, HeadingLevel } from '@/lib/blocks';
import type { PublishedSection } from '@/lib/visual-sections';
import type { Database } from '@/types/supabase';
import type { CRMSegment, CRMStats } from './crm';

// ==========================================
// 1. Content / Visual Editor Domain
// ==========================================

export type {
  Block,
  CalloutTone,
  ContentBlockType,
  HeadingLevel,
} from '@/lib/blocks';

export interface VisualContentRow
  extends Pick<
    Database['public']['Tables']['content']['Row'],
    | 'id'
    | 'title'
    | 'slug'
    | 'excerpt'
    | 'type'
    | 'status'
    | 'body'
    | 'featured_image'
    | 'created_at'
    | 'published_at'
    | 'updated_at'
  > {
  metadata: Record<string, string> | null;
}

export interface VisualSectionCoords {
  blockIndex: number;
  domIndex: number | null;
  label: string;
  blockType: ContentBlockType;
}

export interface VisualSectionFrame {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
}

export interface VisualSectionOverlayItem extends VisualSectionCoords, VisualSectionFrame {}

export interface CopyRegionDefinition {
  id: string;
  label: string;
}

export type { BreadcrumbBarProps } from '@/components/visual-edit/BreadcrumbBar';
export type { BlockTemplate } from '@/components/visual-edit/block-library-templates';
export type { CommandPaletteProps } from '@/components/visual-edit/CommandPalette';
export type {
  AdvancedMotionStudioProps,
  BlockContentStudioProps,
  BoxModelStudioProps,
  CodeStudioProps,
  DevicePreviewFrameProps,
  InspectorHeaderProps,
  PresetStudioProps,
  SectionStudioProps,
  StudioInputProps,
  StudioOption,
  StudioSectionProps,
  StudioSelectProps,
  StudioToggleProps,
  ThemePreviewToggleProps,
  TypographyStudioProps,
} from '@/components/visual-edit/composer';
export type { ScannedDataPoint } from '@/components/visual-edit/DataPointDrawer';
export type { ElementInspectorHudProps } from '@/components/visual-edit/ElementInspectorHud';
export type { AuditIssue } from '@/components/visual-edit/PageA11yAuditor';
export type { PageNavigatorDrawerProps } from '@/components/visual-edit/PageNavigatorDrawer';
export type {
  SlashCommandItem,
  SlashCommandMenuProps,
} from '@/components/visual-edit/SlashCommandMenu';
export type {
  UseBlockWriterArgs,
  WriteToBlockArgs,
  WriteToCopyRegionArgs,
} from '@/components/visual-edit/useBlockWriter';
export type { ViewportDeviceBarProps } from '@/components/visual-edit/ViewportDeviceBar';
export type { VisualComposerInspectorProps } from '@/components/visual-edit/VisualComposerInspector';
export type {
  ModifiedBlockItem,
  ModifiedDataPointItem,
  VisualDiffModalProps,
} from '@/components/visual-edit/VisualDiffModal';
export type {
  ImageEditSession,
  InlineEditSession,
} from '@/components/visual-edit/VisualEditOverlay';
export type { PublishedSection, VisualSection } from '@/lib/visual-sections';
export type {
  StylePreset,
  VisualComposerAtmospherePreset,
  VisualComposerBackground,
  VisualComposerBehaviorPreset,
  VisualComposerBlockCategory,
  VisualComposerBorder,
  VisualComposerBorderPreset,
  VisualComposerBoxModel,
  VisualComposerBoxModelTab,
  VisualComposerCivicPreset,
  VisualComposerCodeTab,
  VisualComposerColumnPreset,
  VisualComposerColumnSlot,
  VisualComposerDevice,
  VisualComposerDimensionsTab,
  VisualComposerEffects,
  VisualComposerFilterPreset,
  VisualComposerFlexPreset,
  VisualComposerHoverPreset,
  VisualComposerLayout,
  VisualComposerMode,
  VisualComposerMotion,
  VisualComposerMotionPreset,
  VisualComposerMotionTab,
  VisualComposerPositionPreset,
  VisualComposerPreset,
  VisualComposerPresetCategory,
  VisualComposerPresetCategoryFilter,
  VisualComposerPresetTab,
  VisualComposerResponsive,
  VisualComposerResponsivePreset,
  VisualComposerSection,
  VisualComposerSectionLayoutPreset,
  VisualComposerSectionPreset,
  VisualComposerSectionPresetCategoryFilter,
  VisualComposerSectionTab,
  VisualComposerSectionVisibilityPreset,
  VisualComposerShapeDividerPreset,
  VisualComposerSizingPreset,
  VisualComposerStyles,
  VisualComposerTab,
  VisualComposerThemeMode,
  VisualComposerTimingPreset,
  VisualComposerTransform,
  VisualComposerTransformPreset,
  VisualComposerTypography,
  VisualComposerTypographyEditorialPreset,
  VisualComposerTypographyEffectsPreset,
  VisualComposerTypographyPalettePreset,
  VisualComposerTypographyTab,
} from './visual-composer';

// ==========================================
// 2. CRM Domain — fully unified
// ==========================================

export type {
  BroadcastProgress,
  BroadcastRecipient,
  BroadcastTarget,
  ConsentDecision,
  ConsentFilter,
  CRMActivity,
  CRMActivityInsert,
  CRMBroadcast,
  CRMBroadcastEmailEvent,
  CRMBroadcastInsert,
  CRMBroadcastUpdate,
  CRMContact,
  CRMContactInsert,
  CRMContactStatus,
  CRMContactUpdate,
  CRMSegment,
  CRMSegmentInsert,
  CRMSegmentUpdate,
  CRMStats,
  CRMTagCount,
  CRMTask,
  CRMTaskInsert,
  CRMTaskStatus,
  CRMTaskUpdate,
  CRMTaskWithContact,
} from './crm';

// ==========================================
// 3. Supabase Storage & Media (S3 bucket)
// ==========================================

export type MediaFolder = 'crm' | 'content' | 'gallery';

export interface MediaItem {
  id: string;
  name: string;
  path: string;
  url: string;
  size: number;
  mimeType: string;
  createdAt: string;
  folder: MediaFolder;
  width: number | null;
  height: number | null;
}

export interface MediaUploadResult {
  success: boolean;
  error?: string;
  /** Set when the upload committed but its admin audit record did not. */
  warning?: string;
  data?: MediaItem;
}

export interface MediaListResult {
  items: MediaItem[];
  folders: string[];
}

export type MediaTarget =
  | 'featured'
  | 'section'
  | 'composer'
  | 'gallery'
  | 'media'
  | 'image-replace';

// ==========================================
// 4. Supabase Edge Functions — typed contracts
// ==========================================

export interface EdgeFunctionHealth {
  ready: boolean;
  missing?: string[];
  endpoint: string;
  checkedAt: string;
  latencyMs?: number;
  details?: {
    database: boolean;
    storage: boolean;
    edgeFunction: boolean;
    crmReach?: boolean;
  };
}

export interface BackendStatus {
  database: boolean;
  storage: boolean;
  edgeFunction: boolean;
  edgeFunctionDetails?: EdgeFunctionHealth;
  error?: string;
}

export interface EdgeFunctionResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  code?: number;
}

export interface BroadcastDispatchResult {
  ok: boolean;
  warning?: string;
  error?: string;
  broadcastId?: string;
}

export interface ContactNotifyResult {
  sent: boolean;
  messageId?: string;
  error?: string;
}

export interface SearchResult {
  products: Array<{
    id: string;
    slug: string;
    title: string;
    excerpt: string;
    price: number;
    image: string | null;
  }>;
  content: Array<{
    id: number;
    slug: string;
    title: string;
    excerpt: string;
    type: string;
  }>;
  total: number;
}

// ==========================================
// 5. Visual Email Composer (CRM)
// ==========================================

export type {
  ComposerBlock,
  ComposerTemplate,
  EmailBlockType,
} from '@/components/admin/crm/composer/types';

// ==========================================
// 6. Visual Edit Events & Communication
// ==========================================

export interface VisualSectionsPublishedDetail {
  /**
   * The overlay's real section list — `PublishedSection[]` from
   * `src/lib/visual-sections.ts`, not a local copy. The header renders this
   * verbatim; a parallel shape here is how the header ended up offering to edit
   * a section that was really a different one.
   */
  sections: PublishedSection[];
  pathname: string;
  regionId: string | null;
}

export interface ToggleSectionDetail {
  blockIndex?: number;
  enabled?: boolean;
  all?: boolean;
}

export interface FocusSectionDetail {
  blockIndex: number;
  openEdit?: boolean;
  highlightOnly?: boolean;
}

export interface MoveSectionDetail {
  blockIndex: number;
  direction: 'up' | 'down';
}

export interface AddBlockDetail {
  insertAfterBlockIndex?: number;
  type?: ContentBlockType;
}

export interface DuplicateSectionDetail {
  blockIndex: number;
}

export interface DeleteSectionDetail {
  blockIndex: number;
}

export interface ConvertSectionDetail {
  blockIndex: number;
  type: ContentBlockType;
  headingLevel?: HeadingLevel;
  calloutTone?: CalloutTone;
}

// ==========================================
// 7. Visual page context — one backend snapshot
// ==========================================

export type {
  ContentMediaDeleteResult,
  ContentMediaInsert,
  ContentMediaListResult,
  ContentMediaPatch,
  ContentMediaRow,
  ContentMediaUpdate,
  ContentMediaUploadResult,
} from './content-media';

export interface VisualCatalogCounts {
  /** Null means the count query failed or omitted its exact count — not zero. */
  galleryPhotos: number | null;
  events: number | null;
}

/**
 * The dock health panel's summary, derived from the one-gate
 * `getVisualPageContext` snapshot. Caps are reported, never silent:
 * media is the 60 most recent files, revisions the 20-cap, segments the
 * 500-cap — so each count that can be cut carries its truncation flag.
 */
export interface BackendSummary {
  crmTotal: number | null;
  segments: number | null;
  segmentsTruncated: boolean;
  gallery: number | null;
  events: number | null;
  mediaItems: number | null;
  mediaTruncated: boolean;
  revisionsTruncated: boolean | null;
}

/**
 * One backend context for the in-page visual editor: content row, revision
 * window, media window, edge health, CRM stats, segments and catalog counts.
 * Defined here (not in the server action) so the overlay, the drawer and the
 * action import one shape from one path.
 */
export interface VisualPageContext {
  content: VisualContentRow | null;
  revisions: Database['public']['Tables']['content_revisions']['Row'][];
  revisionsTruncated: boolean;
  /** True when the revision read failed; the empty array is not a real history. */
  revisionsUnavailable?: boolean;
  media: MediaListResult;
  /** True when the media listing failed; the empty list is not a real library. */
  mediaUnavailable?: boolean;
  backend: BackendStatus;
  crmStats: CRMStats | null;
  segments: CRMSegment[];
  segmentsTruncated: boolean;
  /** True when the segment read failed; the empty array is not a real list. */
  segmentsUnavailable?: boolean;
  catalog: VisualCatalogCounts;
}

// ==========================================
// 8. Civic Data Points Domain
// ==========================================

export interface DataPointItem {
  key: string;
  value: string;
  group_name: string;
  label: string;
  created_at?: string;
  updated_at?: string;
}

export interface DataPointsPayload {
  key: string;
  value: string;
  group_name?: string;
  label?: string;
}

export interface DataPointsResponse {
  success: boolean;
  dataPoints: Record<string, string>;
  rows: DataPointItem[];
}
