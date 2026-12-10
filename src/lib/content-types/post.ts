import type { ContentTypeModule } from './types';

/**
 * A blog / news post.
 *
 * The site has one post type for both surfaces: `/news` and the article route
 * read the same rows. The label says both names so the settings select does not
 * suggest they are separate documents.
 */
export const postContentType = {
  type: 'post',
  adminLabel: 'Blog / news post',
  badgeLabel: 'Post',
  badgeClassName: 'bg-blue-50 text-blue-800 border-blue-200',
  singular: 'post',
  article: true,
  showPublishedDate: true,
  showBackLink: true,
  priorityHero: true,
} as const satisfies ContentTypeModule;
