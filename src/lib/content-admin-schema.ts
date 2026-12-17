import { z } from 'zod';
import {
  CONTENT_EXCERPT_MAX,
  CONTENT_TYPES,
  describeOversizedBody,
  MAX_BODY_BYTES,
} from '@/lib/content';
import { contentTypeModule } from '@/lib/content-types';
import { isWithinGraphemeLimit } from '@/lib/editor/graphemes';

/**
 * The server-side content write schema.
 *
 * It lives outside the `'use server'` action module so the schema, the
 * oversized-body check and their types have one owner, and so the server
 * boundary can be tested without an admin session. The action still validates
 * every write through `parseContentInput`; the client keeps its own pre-check
 * for immediate feedback.
 */

const slugSchema = z
  .string()
  .trim()
  .min(1, 'Slug is required')
  .max(120, 'Slug must be 120 characters or fewer')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Use lowercase letters, numbers and single hyphens — no spaces, underscores or accents'
  );

export const contentSchema = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().trim().min(1, 'Title is required').max(200),
  slug: slugSchema,
  excerpt: z
    .string()
    .trim()
    .refine(
      (value) => isWithinGraphemeLimit(value, CONTENT_EXCERPT_MAX),
      `Excerpt must be ${CONTENT_EXCERPT_MAX} characters or fewer`
    )
    .nullable()
    .optional(),
  type: z.enum(CONTENT_TYPES).default('page'),
  status: z.enum(['publish', 'draft']).default('draft'),
  /** Rendered HTML from the block editor. */
  body: z.string().max(MAX_BODY_BYTES, 'This page is too large to save').default(''),
  featuredImage: z
    .string()
    .trim()
    .url('Featured image must be a full URL')
    .max(600)
    .nullable()
    .optional(),
  publishedAt: z.string().datetime().nullable().optional(),
  /**
   * The `updated_at` this edit was based on, as a precondition on the write.
   *
   * Two organizers on one page is the normal case for a volunteer group, and
   * without this the second save silently discards the first one's work —
   * last-write-wins with no signal at all, on the one surface whose entire
   * purpose is to look after written work.
   *
   * Three states, and they mean different things:
   *   - omitted — no precondition. A caller that does not know the row's
   *     version (a restore, a test, anything older) keeps the old behaviour
   *     rather than being locked out of saving.
   *   - a string — write only if the row still carries this timestamp.
   *   - `null`  — write only if the row's timestamp *is* null. Distinct from
   *     omitted: `expectedUpdatedAt: null` is a claim about the row, and
   *     conflating the two would silently disable the guard for any page whose
   *     timestamp happens to be unset.
   *
   * `.max(64)` rather than `.datetime()`: this value is only ever compared for
   * equality, so rejecting an unfamiliar-but-valid timestamp would block a
   * legitimate save to protect nothing.
   */
  expectedUpdatedAt: z.string().max(64).nullable().optional(),
  /** Free-form SEO/structured fields the editor exposes as key/value rows. */
  metadata: z.record(z.string().max(80), z.string().max(2000)).default({}),
});

export type ContentInput = z.input<typeof contentSchema>;
export type ParsedContentInput = z.output<typeof contentSchema>;

export type ContentInputParseResult =
  | { ok: true; data: ParsedContentInput }
  | { ok: false; error: string };

/**
 * The one server parse path: report an oversized body with its measured count
 * before Zod's bare message, then return the first schema issue as the user
 * message.
 */
export function parseContentInput(rawInput: ContentInput): ContentInputParseResult {
  const oversizedBody = describeOversizedBody(
    typeof rawInput.body === 'string' ? rawInput.body : '',
    contentTypeModule(rawInput.type).singular
  );
  if (oversizedBody) return { ok: false, error: oversizedBody };
  const parsed = contentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || 'Invalid input' };
  }
  return { ok: true, data: parsed.data };
}
