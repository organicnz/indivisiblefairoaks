import type { ContentTypeModule } from './types';

/** A standalone page: no article metadata, date row or news back link. */
export const pageContentType = {
  type: 'page',
  adminLabel: 'Page',
  badgeLabel: 'Page',
  badgeClassName: 'bg-surface-muted text-foreground border-border',
  singular: 'page',
  article: false,
  showPublishedDate: false,
  showBackLink: false,
  priorityHero: false,
} as const satisfies ContentTypeModule;
