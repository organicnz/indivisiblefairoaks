import { type NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin-api-auth';
import { deleteNewsletter, saveNewsletter } from '@/lib/newsletter-write';
import { buildNewsletterVisibilityFilter } from '@/lib/queries/civic';
import { readJsonBodyWithLimit } from '@/lib/request-body';
import { sanitizeWPContent } from '@/lib/sanitize';
import { createPublicClient } from '@/lib/supabase-server';

/**
 * Bounded JSON bodies: these routes are reachable by admins, not the open
 * internet. The limit covers a full-issue `body` plus its JSON envelope.
 */
const MAX_JSON_BODY_BYTES = 512_000;

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/**
 * GET /api/civic/newsletters
 * Public chapter bulletins. Future-dated entries are omitted until their
 * publication timestamp passes; the admin manager reads the full table.
 */
export async function GET() {
  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from('newsletters')
      // `*` keeps this endpoint working if it is deployed before the migration
      // that adds the reader fields. The normalizer below fills their defaults.
      .select('*')
      .or(buildNewsletterVisibilityFilter(new Date().toISOString()))
      .order('sort_order', { ascending: true })
      .order('published_at', { ascending: false });

    if (error) {
      console.error('Civic newsletters query failed:', error);
      return NextResponse.json(
        { error: 'Failed to fetch newsletters from database' },
        { status: 500 }
      );
    }

    const newsletters = (data ?? []).map((row: Record<string, unknown>) => ({
      ...row,
      // The reader sanitizes on render. The public API is a second consumer,
      // so it gets the same sanitized HTML instead of raw authored markup.
      body: typeof row.body === 'string' ? sanitizeWPContent(row.body) : '',
      pdf_url: typeof row.pdf_url === 'string' && row.pdf_url.trim() ? row.pdf_url : null,
      archive_url:
        typeof row.archive_url === 'string' && row.archive_url.trim() ? row.archive_url : null,
      topics: Array.isArray(row.topics) ? row.topics : [],
    }));

    return NextResponse.json(
      { success: true, newsletters },
      {
        status: 200,
        // Short enough that an admin save is visible without a deploy, long
        // enough that the public page's initial load is served from the edge.
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        },
      }
    );
  } catch (err) {
    console.error('Civic newsletters route failed:', err);
    return NextResponse.json(
      { error: 'Failed to fetch newsletters from database' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/civic/newsletters
 * Admin-authenticated create or update. A create is an INSERT: reusing an
 * existing slug returns a conflict instead of silently replacing that bulletin.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdminApi();
    if (!auth.ok) {
      return NextResponse.json(
        {
          error: auth.error,
          ...(auth.mfaRequired ? { mfaRequired: true } : {}),
          ...(auth.mfaEnrollmentRequired ? { mfaEnrollmentRequired: true } : {}),
        },
        { status: auth.status }
      );
    }

    const body = await readJsonBodyWithLimit(req, MAX_JSON_BODY_BYTES);
    if (!body.ok) {
      return NextResponse.json(
        { error: body.code === 'too-large' ? 'Request body is too large.' : 'Invalid JSON body.' },
        { status: body.code === 'too-large' ? 413 : 400 }
      );
    }
    const json = body.value;
    /*
     * The API's explicit counterpart to the editor's Save anyway. Only a literal
     * `true` bypasses a known broken link: an omitted field, the string "true"
     * or 1 all leave the rule in force. Zod ignores the key when it builds the
     * row, so the override is never written to the bulletin.
     */
    const allowBrokenLinks =
      typeof json === 'object' &&
      json !== null &&
      (json as { allow_broken_links?: unknown }).allow_broken_links === true;

    const result = await saveNewsletter(
      {
        writeClient: auth.session.supabase,
        adminClient: auth.session.adminClient,
        actor: {
          userId: auth.session.adminUserId,
          email: auth.session.adminEmail,
          mfaLevel: auth.session.mfaLevel,
        },
      },
      json,
      {
        allowBrokenLinks,
        invalidFallbackMessage: 'Invalid newsletter payload',
      }
    );
    if (!result.ok) {
      const status =
        result.kind === 'invalid' || result.kind === 'invalid_original_slug'
          ? 400
          : result.kind === 'missing'
            ? 404
            : result.kind === 'conflict'
              ? 409
              : result.kind === 'link_refused'
                ? 422
                : 500;
      return NextResponse.json({ error: result.error }, { status });
    }

    return NextResponse.json(
      { success: true, newsletter: result.newsletter },
      { status: 200, headers: NO_STORE }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save newsletter' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/civic/newsletters
 * Admin-authenticated deletion. A missing row is a 404, not a success.
 */
export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAdminApi();
    if (!auth.ok) {
      return NextResponse.json(
        {
          error: auth.error,
          ...(auth.mfaRequired ? { mfaRequired: true } : {}),
          ...(auth.mfaEnrollmentRequired ? { mfaEnrollmentRequired: true } : {}),
        },
        { status: auth.status }
      );
    }

    const { searchParams } = new URL(req.url);
    // The HTTP route keeps its own 120-character query limit; slugification and
    // the rest of the delete policy live in the shared write core.
    const rawSlug = searchParams.get('slug')?.slice(0, 120) ?? '';
    const result = await deleteNewsletter(
      {
        writeClient: auth.session.supabase,
        adminClient: auth.session.adminClient,
        actor: {
          userId: auth.session.adminUserId,
          email: auth.session.adminEmail,
          mfaLevel: auth.session.mfaLevel,
        },
      },
      rawSlug,
      { skipDeleteWhenLookupMissing: true }
    );
    if (!result.ok) {
      const status = result.kind === 'invalid_slug' ? 400 : result.kind === 'not_found' ? 404 : 500;
      return NextResponse.json({ error: result.error }, { status });
    }

    return NextResponse.json(
      { success: true, deletedSlug: result.deletedSlug },
      { status: 200, headers: NO_STORE }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete newsletter' },
      { status: 500 }
    );
  }
}
