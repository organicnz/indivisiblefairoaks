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
  /** Emit Article structured data and the article Open Graph type. */
  readonly article: boolean;
  /** Print the created-at date above the public body. */
  readonly showPublishedDate: boolean;
  /** Render the back-to-news link below the public body. */
  readonly showBackLink: boolean;
  /** Mark the hero as the priority image candidate. */
  readonly priorityHero: boolean;
}
