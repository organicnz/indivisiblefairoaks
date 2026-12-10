import { actionContentType } from './action';
import { eventContentType } from './event';
import { pageContentType } from './page';
import { postContentType } from './post';
import type { ContentType, ContentTypeModule } from './types';

export type { ContentType, ContentTypeModule } from './types';
export { CONTENT_TYPE_VALUES } from './types';

/** The one registry. Missing a type is a type error, not a silent page fallback. */
export const CONTENT_TYPE_MODULES = {
  page: pageContentType,
  post: postContentType,
  action: actionContentType,
  event: eventContentType,
} as const satisfies Record<ContentType, ContentTypeModule>;

/**
 * A row's module, with the page module as the safe fallback for legacy or
 * malformed values. A string read from the database is not trusted to be a
 * current enum member, and rendering an unknown row as a page is the old
 * behaviour.
 */
export function contentTypeModule(type: string | null | undefined): ContentTypeModule {
  return CONTENT_TYPE_MODULES[type as ContentType] ?? pageContentType;
}
