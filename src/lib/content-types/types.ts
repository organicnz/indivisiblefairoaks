/**
 * The values a `content.type` row can carry.
 *
 * Kept in this leaf module so the per-type modules below can import the type
 * without importing the registry, and `src/lib/content.ts` can re-export the
 * same tuple it always exported.
 */
export const CONTENT_TYPE_VALUES = ['page', 'post', 'action', 'event'] as const;

export type ContentType = (typeof CONTENT_TYPE_VALUES)[number];

/**
 * How the public reader treats a row.
 *
 * Every article behaviour used to be a separate boolean, and all four moved
 * together on every type. One semantic field is the whole distinction: an
 * article emits Article metadata, prints the created-at date, renders the news
 * back link and marks the hero as the priority image. A standard row does none
 * of them.
 */
export type ContentTypeReader = 'article' | 'standard';

/**
 * The behaviour that differs by content type.
 *
 * Shared editor and reader code asks this contract rather than branching on a
 * string. A new type is then one module plus one registry entry: the editor,
 * the public reader, the metadata and the preview do not each learn about it.
 */
export interface ContentTypeModule {
  readonly type: ContentType;
  /** The label the settings select shows. */
  readonly adminLabel: string;
  /** The short label the admin list's type badge shows. */
  readonly badgeLabel: string;
  /** Tailwind classes for the admin list's type badge. */
  readonly badgeClassName: string;
  /** The noun used in validation and status copy: "Give the post a title". */
  readonly singular: string;
  /** The one public-reader distinction that is not shared by every type. */
  readonly reader: ContentTypeReader;
}
