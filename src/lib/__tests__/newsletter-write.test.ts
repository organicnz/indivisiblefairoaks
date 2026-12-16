// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newsletterInputSchema } from '@/lib/newsletters';
import type { Database } from '@/types/supabase';
import { createMockAdminClient, type MockAdminClient, type MockTableConfig } from './supabase-mock';

const revalidateTag = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidateTag, revalidatePath }));

const { deleteNewsletter, saveNewsletter } = await import('@/lib/newsletter-write');

const actor = {
  userId: 'admin-123',
  email: 'admin@example.com',
  mfaLevel: 'aal2' as const,
};

const baseInput = {
  title: 'Winter Bulletin',
  date_label: 'December 2026',
  description: 'End of year review',
};

function asClient(client: MockAdminClient): SupabaseClient<Database> {
  return client as unknown as SupabaseClient<Database>;
}

function depsFor(writeClient: MockAdminClient, adminClient: MockAdminClient = writeClient) {
  return {
    writeClient: asClient(writeClient),
    adminClient: asClient(adminClient),
    actor,
  };
}

function setup(tables: Record<string, MockTableConfig>) {
  const client = createMockAdminClient(tables);
  return { client, deps: depsFor(client) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('shared newsletter write core', () => {
  it('creates a bulletin through the write client and audits through the admin client', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const writeClient = createMockAdminClient({ newsletters: { rows } });
    const adminClient = createMockAdminClient({ admin_audit_log: { rows: audits } });
    const deps = depsFor(writeClient, adminClient);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
    try {
      const result = await saveNewsletter(deps, {
        ...baseInput,
        body: '<p>Issue body</p>',
        topics: ['Review', 'review'],
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.newsletter.slug).toBe('winter-bulletin');
        expect(result.newsletter.published_at).toBe('2026-12-16T12:00:00.000Z');
      }
      expect(rows).toEqual([
        expect.objectContaining({
          slug: 'winter-bulletin',
          title: 'Winter Bulletin',
          body: '<p>Issue body</p>',
          pdf_url: null,
          archive_url: null,
          topics: ['Review'],
          sort_order: 0,
          published_at: '2026-12-16T12:00:00.000Z',
        }),
      ]);
      expect(audits).toEqual([
        expect.objectContaining({
          actor_user_id: 'admin-123',
          actor_email: 'admin@example.com',
          action: 'newsletter.create',
          target_type: 'newsletter',
          target_id: 'winter-bulletin',
          target_label: 'Winter Bulletin',
          before: null,
          outcome: 'success',
          mfa_level: 'aal2',
          error: null,
        }),
      ]);
      expect(revalidateTag).toHaveBeenCalledWith('newsletters', { expire: 0 });
      expect(revalidatePath.mock.calls).toEqual([
        ['/newsletters'],
        ['/newsletters/[slug]', 'page'],
        ['/news'],
        ['/api/civic/newsletters'],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets an explicit slug win and falls back to a timestamped slug when the title has no slug', async () => {
    const rows: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: [] },
    });

    const explicit = await saveNewsletter(deps, {
      ...baseInput,
      slug: '  My Special Issue!!  ',
      title: 'Different Title',
    });
    expect(explicit.ok).toBe(true);
    expect(rows[0]?.slug).toBe('my-special-issue');

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(1_700_000_000_000));
    try {
      const fallback = await saveNewsletter(deps, {
        ...baseInput,
        title: '!!!',
      });
      expect(fallback.ok).toBe(true);
      expect(rows[1]?.slug).toBe('newsletter-1700000000000');
      expect(rows[1]?.published_at).toBe(new Date(1_700_000_000_000).toISOString());
    } finally {
      vi.useRealTimers();
    }
  });

  it('updates the row named by original_slug and audits the update with its before row', async () => {
    const existing = {
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: ['Community'],
      sort_order: 1,
      published_at: '2026-07-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });

    const result = await saveNewsletter(deps, {
      ...baseInput,
      slug: 'autumn-bulletin',
      original_slug: 'summer-bulletin',
      title: 'Autumn Bulletin',
    });

    expect(result.ok).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ slug: 'autumn-bulletin', title: 'Autumn Bulletin' });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.update',
      target_id: 'autumn-bulletin',
      target_label: 'Autumn Bulletin',
      before: expect.objectContaining({ slug: 'summer-bulletin' }),
      after: expect.objectContaining({ slug: 'autumn-bulletin', title: 'Autumn Bulletin' }),
      outcome: 'success',
    });
  });

  it('refuses invalid input and an invalid edit identifier without writing or auditing', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });

    const invalid = await saveNewsletter(deps, { ...baseInput, title: '' });
    expect(invalid).toEqual({ ok: false, kind: 'invalid', error: 'Title is required' });

    const badOriginal = await saveNewsletter(deps, {
      ...baseInput,
      original_slug: '!!!',
    });
    expect(badOriginal).toEqual({
      ok: false,
      kind: 'invalid_original_slug',
      error: 'The bulletin being edited has an invalid identifier. Refresh and try again.',
    });
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('uses the caller validation fallback only when the schema issue has no message', async () => {
    const { client, deps } = setup({
      newsletters: { rows: [] },
      admin_audit_log: { rows: [] },
    });
    const parse = vi.spyOn(newsletterInputSchema, 'safeParse');
    try {
      parse.mockReturnValueOnce({
        success: false,
        error: { issues: [{ message: '' }] },
      } as never);
      const configured = await saveNewsletter(deps, baseInput, {
        invalidFallbackMessage: 'Invalid newsletter payload',
      });
      expect(configured).toEqual({
        ok: false,
        kind: 'invalid',
        error: 'Invalid newsletter payload',
      });

      parse.mockReturnValueOnce({
        success: false,
        error: { issues: [{ message: '' }] },
      } as never);
      const defaulted = await saveNewsletter(deps, baseInput);
      expect(defaulted).toEqual({
        ok: false,
        kind: 'invalid',
        error: 'Invalid newsletter data',
      });
    } finally {
      parse.mockRestore();
    }
    expect(client.from).not.toHaveBeenCalled();
  });

  it('reports a missing edit target and a create slug conflict before writing', async () => {
    const empty = setup({
      newsletters: { rows: [] },
      admin_audit_log: { rows: [] },
    });
    const missing = await saveNewsletter(empty.deps, {
      ...baseInput,
      original_slug: 'gone-bulletin',
    });
    expect(missing).toEqual({
      ok: false,
      kind: 'missing',
      error: 'This bulletin no longer exists. Refresh and try again.',
    });

    const existing = {
      slug: 'winter-bulletin',
      title: 'Original Winter Bulletin',
      date_label: 'December 2026',
      description: 'Original summary',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 10,
      published_at: '2026-12-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const conflict = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });
    const result = await saveNewsletter(conflict.deps, {
      ...baseInput,
      slug: 'winter-bulletin',
      title: 'Replacement',
    });
    expect(result).toEqual({
      ok: false,
      kind: 'conflict',
      error: '"winter-bulletin" is already used by another bulletin. Pick another slug.',
    });
    expect(rows).toEqual([existing]);
    expect(audits).toHaveLength(0);
  });

  it('returns an existing-row lookup failure without writing, auditing, or invalidating', async () => {
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows: [], error: { message: 'lookup failed' } },
      admin_audit_log: { rows: audits },
    });

    const result = await saveNewsletter(deps, baseInput);
    expect(result).toEqual({ ok: false, kind: 'failed', error: 'lookup failed' });
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses broken body links through the shared gate until the literal override is passed', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });
    const input = {
      ...baseInput,
      body: '<p>Read <a href="/not-a-page">the plan</a>.</p>',
    };

    const refused = await saveNewsletter(deps, input);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.kind).toBe('link_refused');
      expect(refused.error).toContain('Not saved');
      expect(refused.error).toContain('/not-a-page');
      expect(refused.error).toContain('the plan');
    }
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();

    const explicitFalse = await saveNewsletter(deps, input, { allowBrokenLinks: false });
    expect(explicitFalse.ok).toBe(false);
    if (!explicitFalse.ok) {
      expect(explicitFalse.kind).toBe('link_refused');
      expect(explicitFalse.error).toContain('/not-a-page');
    }
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();

    const allowed = await saveNewsletter(deps, input, { allowBrokenLinks: true });
    expect(allowed.ok).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty('allow_broken_links');
  });

  it('does not treat the new bulletin slug as a known page while checking its body', async () => {
    const rows: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: [] },
    });

    const result = await saveNewsletter(deps, {
      ...baseInput,
      body: '<p><a href="/winter-bulletin">This issue</a></p>',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('link_refused');
      expect(result.error).toContain('/winter-bulletin');
    }
    expect(rows).toHaveLength(0);
  });

  it('passes the internal PDF and archive URLs to the link gate with their labels', async () => {
    const rows: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: [] },
    });

    const result = await saveNewsletter(deps, {
      ...baseInput,
      pdf_url: 'https://indivisiblefairoaks.org/uploads/deleted-issue.pdf',
      archive_url: 'https://indivisiblefairoaks.org/uploads/deleted-archive.pdf',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('link_refused');
      expect(result.error).toContain('/uploads/deleted-issue.pdf');
      expect(result.error).toContain('/uploads/deleted-archive.pdf');
      expect(result.error).toContain('PDF');
      expect(result.error).toContain('Archive');
    }
    expect(rows).toHaveLength(0);
  });

  it.each([
    {
      label: 'PDF',
      field: {
        pdf_url: 'https://indivisiblefairoaks.org/uploads/deleted-issue.pdf',
      },
      path: '/uploads/deleted-issue.pdf',
    },
    {
      label: 'Archive',
      field: {
        archive_url: 'https://indivisiblefairoaks.org/uploads/deleted-archive.pdf',
      },
      path: '/uploads/deleted-archive.pdf',
    },
  ])('passes an internal $label URL to the gate on its own', async ({ label, field, path }) => {
    const rows: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: [] },
    });

    const result = await saveNewsletter(deps, { ...baseInput, ...field });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('link_refused');
      expect(result.error).toContain(path);
      expect(result.error).toContain(label);
    }
    expect(rows).toHaveLength(0);
  });

  it('reports a link check that cannot run as unreadable without writing', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const writeClient = createMockAdminClient({ newsletters: { rows } });
    const adminClient = createMockAdminClient({
      admin_audit_log: { rows: audits },
      content_redirects: { rows: [], error: { message: 'redirects down' } },
    });

    const result = await saveNewsletter(depsFor(writeClient, adminClient), baseInput);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('link_unreadable');
      expect(result.error).toContain('Could not check links');
      expect(result.error).toContain('redirects down');
    }
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('maps an insert unique violation to conflict and audits the failure', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: {
        rows,
        insertError: { message: 'duplicate key value', code: '23505' },
      },
      admin_audit_log: { rows: audits },
    });

    const result = await saveNewsletter(deps, baseInput);
    const message = '"winter-bulletin" is already used by another bulletin. Pick another slug.';
    expect(result).toEqual({ ok: false, kind: 'conflict', error: message });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.create',
      target_id: 'winter-bulletin',
      outcome: 'failure',
      error: message,
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('maps a vanished update row to missing and audits the failure', async () => {
    const existing = {
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 1,
      published_at: '2026-07-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: {
        rows,
        updateError: { message: 'no rows updated', code: 'PGRST116' },
      },
      admin_audit_log: { rows: audits },
    });

    const result = await saveNewsletter(deps, {
      ...baseInput,
      slug: 'autumn-bulletin',
      original_slug: 'summer-bulletin',
    });
    const message = 'This bulletin no longer exists. Refresh and try again.';
    expect(result).toEqual({ ok: false, kind: 'missing', error: message });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.update',
      target_id: 'autumn-bulletin',
      outcome: 'failure',
      error: message,
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('passes through a generic write error and audits the failure', async () => {
    const existing = {
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 1,
      published_at: '2026-07-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows, updateError: { message: 'write failed' } },
      admin_audit_log: { rows: audits },
    });

    const result = await saveNewsletter(deps, {
      ...baseInput,
      slug: 'autumn-bulletin',
      original_slug: 'summer-bulletin',
    });
    expect(result).toEqual({ ok: false, kind: 'failed', error: 'write failed' });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.update',
      outcome: 'failure',
      error: 'write failed',
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('normalizes the saved row topics returned by the write', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: {
        rows,
        onInsert: (row) => {
          row.topics = ['Election Defense', 'election defense', ''];
        },
      },
      admin_audit_log: { rows: audits },
    });

    const result = await saveNewsletter(deps, baseInput);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.newsletter.topics).toEqual(['Election Defense']);
    }
    expect(audits[0]).toMatchObject({ outcome: 'success' });
  });

  it('maps an unexpected save exception to a failed result with the original message or fallback', async () => {
    const throwingError = {
      from() {
        throw new Error('unexpected boom');
      },
    } as unknown as SupabaseClient<Database>;
    const withError = await saveNewsletter(
      { writeClient: throwingError, adminClient: throwingError, actor },
      baseInput
    );
    expect(withError).toEqual({ ok: false, kind: 'failed', error: 'unexpected boom' });

    const throwingValue = {
      from() {
        throw 'not an error';
      },
    } as unknown as SupabaseClient<Database>;
    const withFallback = await saveNewsletter(
      { writeClient: throwingValue, adminClient: throwingValue, actor },
      baseInput
    );
    expect(withFallback).toEqual({
      ok: false,
      kind: 'failed',
      error: 'Failed to save newsletter',
    });
  });

  it('deletes an existing bulletin, audits success and invalidates every surface', async () => {
    const existing = {
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 1,
      published_at: '2026-07-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });

    const result = await deleteNewsletter(deps, 'Summer Bulletin!', {
      skipDeleteWhenLookupMissing: true,
    });
    expect(result).toEqual({ ok: true, deletedSlug: 'summer-bulletin' });
    expect(rows).toHaveLength(0);
    expect(audits[0]).toMatchObject({
      action: 'newsletter.delete',
      target_id: 'summer-bulletin',
      target_label: 'Summer Bulletin',
      before: expect.objectContaining({ slug: 'summer-bulletin' }),
      after: null,
      outcome: 'success',
    });
    expect(revalidateTag).toHaveBeenCalledWith('newsletters', { expire: 0 });
    expect(revalidatePath.mock.calls).toEqual([
      ['/newsletters'],
      ['/newsletters/[slug]', 'page'],
      ['/news'],
      ['/api/civic/newsletters'],
    ]);
  });

  it('refuses an empty delete slug before any lookup or audit', async () => {
    const { client, deps } = setup({
      newsletters: { rows: [] },
      admin_audit_log: { rows: [] },
    });

    const result = await deleteNewsletter(deps, '!!!');
    expect(result).toEqual({
      ok: false,
      kind: 'invalid_slug',
      error: 'Newsletter slug is required',
    });
    expect(client.from).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('returns a delete lookup failure without auditing or invalidating', async () => {
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows: [], error: { message: 'lookup unavailable' } },
      admin_audit_log: { rows: audits },
    });

    const result = await deleteNewsletter(deps, 'summer-bulletin');
    expect(result).toEqual({ ok: false, kind: 'failed', error: 'lookup unavailable' });
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('stops on a missing lookup without a delete attempt or audit when the caller asks for that policy', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const { client, deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });

    const result = await deleteNewsletter(deps, 'missing-bulletin', {
      skipDeleteWhenLookupMissing: true,
    });
    expect(result).toEqual({ ok: false, kind: 'not_found', error: 'Newsletter not found' });
    expect(client.from).toHaveBeenCalledTimes(1);
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('attempts the delete and audits the missing failure when the lookup-missing policy is not set', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const { client, deps } = setup({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });

    const result = await deleteNewsletter(deps, 'missing-bulletin', {
      skipDeleteWhenLookupMissing: false,
    });
    expect(result).toEqual({ ok: false, kind: 'not_found', error: 'Newsletter not found' });
    expect(client.from).toHaveBeenCalledTimes(3);
    expect(audits[0]).toMatchObject({
      action: 'newsletter.delete',
      target_id: 'missing-bulletin',
      target_label: 'missing-bulletin',
      before: null,
      after: null,
      outcome: 'failure',
      error: 'Newsletter not found',
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('audits a delete error and leaves the row in place', async () => {
    const existing = {
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 1,
      published_at: '2026-07-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const { deps } = setup({
      newsletters: { rows, deleteError: { message: 'delete failed' } },
      admin_audit_log: { rows: audits },
    });

    const result = await deleteNewsletter(deps, 'summer-bulletin');
    expect(result).toEqual({ ok: false, kind: 'failed', error: 'delete failed' });
    expect(rows).toEqual([existing]);
    expect(audits[0]).toMatchObject({
      action: 'newsletter.delete',
      target_id: 'summer-bulletin',
      target_label: 'Summer Bulletin',
      before: expect.objectContaining({ slug: 'summer-bulletin' }),
      after: null,
      outcome: 'failure',
      error: 'delete failed',
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('audits the fetched row when the delete matches no row after the lookup', async () => {
    const existing = {
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 1,
      published_at: '2026-07-01T00:00:00Z',
    };
    const rows = [{ ...existing }];
    const audits: Record<string, unknown>[] = [];
    const client = createMockAdminClient({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });
    const originalFrom = client.from;
    let newsletterCalls = 0;
    client.from = ((table: string) => {
      if (table === 'newsletters') {
        newsletterCalls += 1;
        if (newsletterCalls === 2) rows.length = 0;
      }
      return originalFrom(table);
    }) as MockAdminClient['from'];

    const result = await deleteNewsletter(depsFor(client), 'summer-bulletin', {
      skipDeleteWhenLookupMissing: true,
    });
    expect(result).toEqual({ ok: false, kind: 'not_found', error: 'Newsletter not found' });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.delete',
      target_id: 'summer-bulletin',
      target_label: 'Summer Bulletin',
      before: expect.objectContaining({ slug: 'summer-bulletin' }),
      after: null,
      outcome: 'failure',
      error: 'Newsletter not found',
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('maps an unexpected delete exception to a failed result with the original message or fallback', async () => {
    const throwingError = {
      from() {
        throw new Error('unexpected delete boom');
      },
    } as unknown as SupabaseClient<Database>;
    const withError = await deleteNewsletter(
      { writeClient: throwingError, adminClient: throwingError, actor },
      'summer-bulletin'
    );
    expect(withError).toEqual({
      ok: false,
      kind: 'failed',
      error: 'unexpected delete boom',
    });

    const throwingValue = {
      from() {
        throw 'not an error';
      },
    } as unknown as SupabaseClient<Database>;
    const withFallback = await deleteNewsletter(
      { writeClient: throwingValue, adminClient: throwingValue, actor },
      'summer-bulletin'
    );
    expect(withFallback).toEqual({
      ok: false,
      kind: 'failed',
      error: 'Failed to delete newsletter',
    });
  });
});
