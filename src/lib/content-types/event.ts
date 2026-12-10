import type { ContentTypeModule } from './types';

/** An event row, rendered without article metadata or a news back link. */
export const eventContentType = {
  type: 'event',
  adminLabel: 'Event',
  badgeLabel: 'Event',
  badgeClassName: 'bg-purple-50 text-purple-800 border-purple-200',
  singular: 'event',
  article: false,
  showPublishedDate: false,
  showBackLink: false,
  priorityHero: false,
} as const satisfies ContentTypeModule;
