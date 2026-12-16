import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath, revalidateTag } from 'next/cache';
import { type AdminAuditMfaLevel, recordAdminAudit } from '@/lib/admin-audit';
import { enforceContentLinks } from '@/lib/link-check';
import { bulletinLinkCheckInput } from '@/lib/newsletter-links';
import {
  newsletterInputSchema,
  normalizeNewsletterTopics,
  slugifyNewsletter,
} from '@/lib/newsletters';
import type { Database } from '@/types/supabase';

/**
 * Shared bulletin write core.
 *
 * This module owns the bulletin save/delete orchestration that the admin server
 * action and the Edge API route previously carried in parallel:
 *
 * - validating the input with `newsletterInputSchema` and deriving the final
 *   slug and `original_slug` with `slugifyNewsletter`;
 * - reading the existing row through the injected `writeClient`, then refusing
 *   a missing edit target or a create slug conflict before any write;
 * - building the bulletin's internal PDF and archive destinations through
 *   `bulletinLinkCheckInput` (`src/lib/newsletter-links.ts`) and calling the
 *   shared `enforceContentLinks` gate before any write;
 * - building the persisted row, choosing insert versus update, normalizing the
 *   saved row's topics through `normalizeNewsletterTopics`, and mapping `23505`
 *   / `PGRST116` write errors;
 * - recording success/failure entries through the injected `adminClient` with
 *   `recordAdminAudit`, and deriving the shared cache invalidation sequence
 *   through `revalidateTag` / `revalidatePath`;
 * - the delete lookup, audit, delete, missing-row and error decisions.
 *
 * The exported `CivicNewsletterRecord` shape is owned here and re-exported by
 * the server action module so consumers keep their existing import path.
 *
 * The PDF/archive destination list and the gate input shape are delegated to
 * `src/lib/newsletter-links.ts`; the link rule, lookup and override decision
 * stay with `src/lib/link-check.ts`.
 *
 * It does NOT own authentication (`requireAdmin` / `requireAdminApi`), the HTTP
 * body/query parsing, response envelopes or status-code mapping, the server
 * action result envelope, or any UI. Callers inject the authenticated clients
 * and actor identity. The HTTP route also keeps its own raw-slug slice and asks
 * for its 404-before-audit missing-row policy through `skipDeleteWhenLookupMissing`;
 * the action asks for its delete-then-audit policy. Those injected choices keep
 * each consumer's existing observable behavior without copying the core.
 */

export interface CivicNewsletterRecord {
  slug: string;
  title: string;
  date_label: string;
  description: string;
  body?: string;
  pdf_url?: string | null;
  archive_url?: string | null;
  topics: string[];
  sort_order: number;
  published_at: string | null;
  created_at?: string;
}

const MISSING_BULLETIN_MESSAGE = 'This bulletin no longer exists. Refresh and try again.';
const INVALID_ORIGINAL_SLUG_MESSAGE =
  'The bulletin being edited has an invalid identifier. Refresh and try again.';
const NEWSLETTER_NOT_FOUND = 'Newsletter not found';

function slugConflictMessage(slug: string): string {
  return `"${slug}" is already used by another bulletin. Pick another slug.`;
}

export interface NewsletterWriteActor {
  userId: string;
  email?: string | null;
  mfaLevel: AdminAuditMfaLevel;
}

export interface NewsletterWriteDeps {
  /** Client that reads/writes the `newsletters` table. */
  writeClient: SupabaseClient<Database>;
  /** Privileged client used by the link gate and the audit log. */
  adminClient: SupabaseClient<Database>;
  actor: NewsletterWriteActor;
}

export interface NewsletterSaveOptions {
  /** The explicit escape hatch; only a literal `true` reaches the link gate. */
  allowBrokenLinks?: boolean;
  /** Caller-specific fallback when Zod reports an empty issue message. */
  invalidFallbackMessage?: string;
}

export type NewsletterSaveFailureKind =
  | 'invalid'
  | 'invalid_original_slug'
  | 'missing'
  | 'conflict'
  | 'link_refused'
  | 'link_unreadable'
  | 'failed';

export type NewsletterSaveResult =
  | { ok: true; newsletter: CivicNewsletterRecord }
  | { ok: false; kind: NewsletterSaveFailureKind; error: string };

export interface NewsletterDeleteOptions {
  /**
   * The HTTP route stops on a missing lookup and returns not-found without an
   * audit entry. The server action keeps its existing behavior: it attempts the
   * delete and records the failed audit when the row is already gone.
   */
  skipDeleteWhenLookupMissing?: boolean;
}

export type NewsletterDeleteFailureKind = 'invalid_slug' | 'not_found' | 'failed';

export type NewsletterDeleteResult =
  | { ok: true; deletedSlug: string }
  | { ok: false; kind: NewsletterDeleteFailureKind; error: string };

function revalidateNewsletterSurfaces(): void {
  // Immediate expiry: a cacheLife profile would serve one stale bulletin first.
  revalidateTag('newsletters', { expire: 0 });
  revalidatePath('/newsletters');
  // A renamed or newly published bulletin must not leave a stale cached
  // detail page behind at the old or new slug.
  revalidatePath('/newsletters/[slug]', 'page');
  revalidatePath('/news');
  revalidatePath('/api/civic/newsletters');
}

function auditNewsletter(
  deps: NewsletterWriteDeps,
  entry: {
    action: 'newsletter.create' | 'newsletter.update' | 'newsletter.delete';
    targetId: string;
    targetLabel: string;
    before: unknown;
    after: unknown;
    outcome: 'success' | 'failure';
    error?: string;
  }
) {
  return recordAdminAudit(deps.adminClient, {
    actorUserId: deps.actor.userId,
    actorEmail: deps.actor.email,
    action: entry.action,
    targetType: 'newsletter',
    targetId: entry.targetId,
    targetLabel: entry.targetLabel,
    before: entry.before,
    after: entry.after,
    mfaLevel: deps.actor.mfaLevel,
    outcome: entry.outcome,
    error: entry.error ?? null,
  });
}

/**
 * Create or update a bulletin.
 *
 * A create is an INSERT, never an upsert. An edit updates only the row named by
 * `original_slug`, so a create that reuses a slug reports a conflict instead of
 * overwriting the original, and a stale edit reports that the row no longer
 * exists instead of resurrecting or replacing it.
 */
export async function saveNewsletter(
  deps: NewsletterWriteDeps,
  rawInput: unknown,
  options: NewsletterSaveOptions = {}
): Promise<NewsletterSaveResult> {
  try {
    const parsed = newsletterInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        ok: false,
        kind: 'invalid',
        error:
          parsed.error.issues[0]?.message ||
          options.invalidFallbackMessage ||
          'Invalid newsletter data',
      };
    }

    const payload = parsed.data;
    const finalSlug =
      (payload.slug ? slugifyNewsletter(payload.slug) : '') ||
      slugifyNewsletter(payload.title) ||
      `newsletter-${Date.now()}`;
    const originalSlug =
      payload.original_slug !== undefined ? slugifyNewsletter(payload.original_slug) : null;
    if (payload.original_slug !== undefined && !originalSlug) {
      return {
        ok: false,
        kind: 'invalid_original_slug',
        error: INVALID_ORIGINAL_SLUG_MESSAGE,
      };
    }

    // Read the row being edited (or prove the slug is free) before choosing the
    // write. The result is also the audit record's "before" value.
    const existingResult = originalSlug
      ? await deps.writeClient
          .from('newsletters')
          .select('*')
          .eq('slug', originalSlug)
          .maybeSingle()
      : await deps.writeClient
          .from('newsletters')
          .select('slug')
          .eq('slug', finalSlug)
          .maybeSingle();
    if (existingResult.error) {
      return { ok: false, kind: 'failed', error: existingResult.error.message };
    }

    const existing = (existingResult.data as CivicNewsletterRecord | null) ?? null;
    if (originalSlug && !existing) {
      return { ok: false, kind: 'missing', error: MISSING_BULLETIN_MESSAGE };
    }
    if (!originalSlug && existing) {
      return { ok: false, kind: 'conflict', error: slugConflictMessage(finalSlug) };
    }

    /*
     * The shared gate, before any write. A bulletin is not a `content` row —
     * its page is `/newsletters/<slug>`, which the rule treats as a deeper
     * route. An empty own slug keeps `/<slug>` from looking like a known page.
     */
    const gate = await enforceContentLinks(
      deps.adminClient,
      bulletinLinkCheckInput({
        body: payload.body,
        pdfUrl: payload.pdf_url,
        archiveUrl: payload.archive_url,
        allowBrokenLinks: options.allowBrokenLinks,
      })
    );
    if (!gate.ok) {
      return {
        ok: false,
        kind: gate.kind === 'refused' ? 'link_refused' : 'link_unreadable',
        error: gate.error,
      };
    }

    const publishedAt = payload.published_at ?? new Date().toISOString();
    const row = {
      slug: finalSlug,
      title: payload.title,
      date_label: payload.date_label,
      description: payload.description,
      body: payload.body,
      pdf_url: payload.pdf_url,
      archive_url: payload.archive_url,
      topics: payload.topics,
      sort_order: payload.sort_order,
      published_at: publishedAt,
    };

    const auditAction = originalSlug ? 'newsletter.update' : 'newsletter.create';
    const audit = (
      outcome: 'success' | 'failure',
      after: Record<string, unknown> | null,
      error?: string
    ) =>
      auditNewsletter(deps, {
        action: auditAction,
        targetId: finalSlug,
        targetLabel: row.title,
        before: existing,
        after,
        outcome,
        error,
      });

    const write = originalSlug
      ? deps.writeClient.from('newsletters').update(row).eq('slug', originalSlug)
      : deps.writeClient.from('newsletters').insert(row);
    const { data, error } = await write.select('*').single();

    if (error) {
      const kind =
        error.code === '23505' ? 'conflict' : error.code === 'PGRST116' ? 'missing' : 'failed';
      const message =
        error.code === '23505'
          ? slugConflictMessage(finalSlug)
          : error.code === 'PGRST116'
            ? MISSING_BULLETIN_MESSAGE
            : error.message;
      await audit('failure', null, message);
      return { ok: false, kind, error: message };
    }

    const saved = {
      ...(data as Record<string, unknown>),
      topics: normalizeNewsletterTopics(
        Array.isArray((data as Record<string, unknown>).topics)
          ? ((data as Record<string, unknown>).topics as string[])
          : []
      ),
    } as CivicNewsletterRecord;

    await audit('success', saved as unknown as Record<string, unknown>);
    revalidateNewsletterSurfaces();

    return { ok: true, newsletter: saved };
  } catch (err) {
    return {
      ok: false,
      kind: 'failed',
      error: err instanceof Error ? err.message : 'Failed to save newsletter',
    };
  }
}

/**
 * Delete a bulletin by slug.
 */
export async function deleteNewsletter(
  deps: NewsletterWriteDeps,
  rawSlug: string,
  options: NewsletterDeleteOptions = {}
): Promise<NewsletterDeleteResult> {
  try {
    const cleanSlug = slugifyNewsletter(rawSlug);
    if (!cleanSlug) {
      return { ok: false, kind: 'invalid_slug', error: 'Newsletter slug is required' };
    }

    const { data: existingData, error: lookupError } = await deps.writeClient
      .from('newsletters')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle();
    if (lookupError) {
      return { ok: false, kind: 'failed', error: lookupError.message };
    }

    const existing = (existingData as CivicNewsletterRecord | null) ?? null;
    if (!existing && options.skipDeleteWhenLookupMissing) {
      return { ok: false, kind: 'not_found', error: NEWSLETTER_NOT_FOUND };
    }

    const audit = (outcome: 'success' | 'failure', error?: string) =>
      auditNewsletter(deps, {
        action: 'newsletter.delete',
        targetId: cleanSlug,
        targetLabel: existing?.title ?? cleanSlug,
        before: existing,
        after: null,
        outcome,
        error,
      });

    const { data: deleted, error } = await deps.writeClient
      .from('newsletters')
      .delete()
      .eq('slug', cleanSlug)
      .select('slug')
      .maybeSingle();
    if (error) {
      await audit('failure', error.message);
      return { ok: false, kind: 'failed', error: error.message };
    }
    if (!deleted) {
      await audit('failure', NEWSLETTER_NOT_FOUND);
      return { ok: false, kind: 'not_found', error: NEWSLETTER_NOT_FOUND };
    }

    await audit('success');
    revalidateNewsletterSurfaces();

    return { ok: true, deletedSlug: cleanSlug };
  } catch (err) {
    return {
      ok: false,
      kind: 'failed',
      error: err instanceof Error ? err.message : 'Failed to delete newsletter',
    };
  }
}
