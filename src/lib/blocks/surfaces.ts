import { contentTypeModule } from '@/lib/content-types';
import { INSERTABLE_BLOCK_TYPES, type InsertableBlockType } from './definitions';

/**
 * Where a block document is authored.
 *
 * A surface is composition, not a second block list. It selects block types
 * from `BLOCK_DEFINITIONS` and states which chrome the document gets; it never
 * declares a block's fields, validation or HTML. Those belong to the one
 * definition, so a field rule cannot drift between a page and a bulletin.
 *
 * Blog posts and news items share the `post` surface on purpose: the site has
 * one post row, and `/news` and the article route read it. A second surface
 * would be a second document type, not a second label.
 */
export const BLOCK_SURFACE_IDS = ['page', 'post', 'action', 'event', 'newsletter'] as const;

export type BlockSurfaceId = (typeof BLOCK_SURFACE_IDS)[number];

export interface BlockSurface {
  readonly id: BlockSurfaceId;
  /** The name used in tests and documentation, not a page title. */
  readonly label: string;
  /**
   * The insert menu's types, in menu order.
   *
   * Every surface derives this from `INSERTABLE_BLOCK_TYPES`, so a block added
   * to the registry is offered everywhere it is enabled without a second edit.
   * A surface that must not offer a type excludes it here, next to the reason,
   * and the surface tests fail if any other surface silently loses it.
   */
  readonly blockTypes: readonly InsertableBlockType[];
  /**
   * Whether the document may open the visual composer.
   *
   * A bulletin issue is saved without a layout row and has no composer route,
   * so it never receives a compose link even if a caller passes one.
   */
  readonly compose: boolean;
}

const ALL_BLOCKS: readonly InsertableBlockType[] = INSERTABLE_BLOCK_TYPES;

/**
 * The one surface composition.
 *
 * Missing a surface is a type error, exactly as a missing block module is. The
 * shape is a record so a new surface is one entry here plus its route or modal;
 * the registry tests then require it to name the blocks it enables.
 */
export const BLOCK_SURFACES = {
  page: {
    id: 'page',
    label: 'Page',
    blockTypes: ALL_BLOCKS,
    compose: true,
  },
  post: {
    id: 'post',
    label: 'Blog / news post',
    blockTypes: ALL_BLOCKS,
    compose: true,
  },
  action: {
    id: 'action',
    label: 'Action',
    blockTypes: ALL_BLOCKS,
    compose: true,
  },
  event: {
    id: 'event',
    label: 'Event',
    blockTypes: ALL_BLOCKS,
    compose: true,
  },
  newsletter: {
    id: 'newsletter',
    label: 'Bulletin issue',
    blockTypes: ALL_BLOCKS,
    compose: false,
  },
} as const satisfies Record<BlockSurfaceId, BlockSurface>;

/** Read one surface. The id is a closed union, so this cannot miss. */
export function surfaceById(id: BlockSurfaceId): BlockSurface {
  return BLOCK_SURFACES[id];
}

/**
 * The surface a content row is edited on.
 *
 * Delegates the fallback to `contentTypeModule`, the one place that decides how
 * an unknown or legacy `content.type` is treated. Rendering an unreadable type
 * as a page is the old behaviour, and the editor must agree with the reader.
 */
export function surfaceForContentType(type: string | null | undefined): BlockSurface {
  const resolved = contentTypeModule(type);
  return BLOCK_SURFACES[resolved.type];
}

/** The default surface for a document rendered without an explicit one. */
export const DEFAULT_BLOCK_SURFACE = BLOCK_SURFACES.page;
