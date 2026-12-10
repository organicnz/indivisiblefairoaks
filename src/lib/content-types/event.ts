import type { ContentTypeModule } from './types';

/** An event row, rendered without article metadata or a news back link. */
export const eventContentType = {
  type: 'event',
  adminLabel: 'Event',
  badgeLabel: 'Event',
  badgeClassName: 'bg-purple-50 text-purple-800 border-purple-200',
  singular: 'event',
  reader: 'standard',
} as const satisfies ContentTypeModule;
