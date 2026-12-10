import type { ContentTypeModule } from './types';

/** A call-to-action row, rendered without article metadata or a news back link. */
export const actionContentType = {
  type: 'action',
  adminLabel: 'Action item',
  badgeLabel: 'Action',
  badgeClassName: 'bg-amber-50 text-amber-800 border-amber-200',
  singular: 'action item',
  article: false,
  showPublishedDate: false,
  showBackLink: false,
  priorityHero: false,
} as const satisfies ContentTypeModule;
