// @vitest-environment node
import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockAdminClient } from './supabase-mock';

const createPublicClient = vi.hoisted(() => vi.fn());
const requireAdminApi = vi.hoisted(() => vi.fn());
const revalidateTag = vi.hoisted(() => vi.fn());
const revalidatePath = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase-server', () => ({ createPublicClient }));
vi.mock('@/lib/admin-api-auth', () => ({ requireAdminApi }));
vi.mock('next/cache', () => ({ revalidateTag, revalidatePath }));

function adminSession(adminClient: unknown) {
  return {
    ok: true as const,
    session: {
      supabase: adminClient,
      adminClient,
      adminUserId: 'admin-123',
      adminEmail: 'admin@example.com',
      mfaLevel: 'aal2',
    },
  };
}

const {
  GET: getEvents,
  POST: postEvent,
  DELETE: deleteEvent,
} = await import('@/app/api/civic/events/route');
const {
  GET: getNewsletters,
  POST: postNewsletter,
  DELETE: deleteNewsletter,
} = await import('@/app/api/civic/newsletters/route');

describe('Civic Events Edge API Route (/api/civic/events)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET returns formatted civic events from public client', async () => {
    const mockEvents = [
      {
        slug: 'test-event',
        title: 'Community Gathering',
        category: 'Meetings',
        date_label: 'Nov 10, 2026',
        time_label: '6:30 PM',
        starts_at: '2026-11-10T18:30:00Z',
        ends_at: '2026-11-10T20:00:00Z',
        location_name: 'Community Hall',
        address: '123 Main St',
        description: 'Monthly gathering',
        rsvp_url: 'https://example.com/rsvp',
        highlight: true,
        sort_order: 10,
      },
    ];

    createPublicClient.mockReturnValue({
      from: () => ({
        select: () => ({
          // Issue #153: the read now excludes hidden Mobilize rows before the
          // two ordering clauses.
          eq: () => ({
            order: () => ({
              order: async () => ({ data: mockEvents, error: null }),
            }),
          }),
        }),
      }),
    });

    const req = new Request(
      'https://indivisiblefairoaks.org/api/civic/events'
    ) as unknown as NextRequest;
    const res = await getEvents(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.events).toHaveLength(1);
    expect(json.events[0].id).toBe('test-event');
    expect(json.events[0].title).toBe('Community Gathering');
    expect(json.events[0].highlight).toBe(true);
    expect(json.events[0].sortOrder).toBe(10);
  });

  it('POST rejects unauthenticated users', async () => {
    requireAdminApi.mockResolvedValue({ ok: false, status: 401, error: 'Unauthenticated' });

    const req = new Request('https://indivisiblefairoaks.org/api/civic/events', {
      method: 'POST',
      body: JSON.stringify({ title: 'New Event' }),
    }) as unknown as NextRequest;

    const res = await postEvent(req);
    expect(res.status).toBe(401);
  });

  it('POST returns the step-up challenge instead of writing from an AAL1 session', async () => {
    requireAdminApi.mockResolvedValue({
      ok: false,
      status: 403,
      error: 'MFA verification required. Please complete 2FA.',
      mfaRequired: true,
    });

    const req = new Request('https://indivisiblefairoaks.org/api/civic/events', {
      method: 'POST',
      body: JSON.stringify({ title: 'New Event' }),
    }) as unknown as NextRequest;

    const res = await postEvent(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ mfaRequired: true });
  });

  it('POST tells an admin with no TOTP factor to enroll instead of retrying', async () => {
    requireAdminApi.mockResolvedValue({
      ok: false,
      status: 403,
      error: 'MFA enrollment required. Set up an authenticator app to continue.',
      mfaEnrollmentRequired: true,
    });

    const req = new Request('https://indivisiblefairoaks.org/api/civic/events', {
      method: 'POST',
      body: JSON.stringify({ title: 'New Event' }),
    }) as unknown as NextRequest;

    const res = await postEvent(req);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ mfaEnrollmentRequired: true });
  });

  it('POST saves new event when user is admin', async () => {
    const mockSaved = {
      slug: 'rally-2026',
      title: 'Democracy Rally',
      category: 'Rallies & Street Action',
      date_label: 'Oct 20, 2026',
      time_label: '10:00 AM',
      location_name: 'Square',
      address: 'Fair Oaks Blvd',
      description: 'Peaceful stand',
      rsvp_url: '',
      highlight: false,
      sort_order: 15,
    };

    const auditInsert = vi.fn(async () => ({ error: null }));
    requireAdminApi.mockResolvedValue(
      adminSession({
        from: (table: string) => {
          if (table === 'admin_audit_log') return { insert: auditInsert };
          return {
            upsert: () => ({
              select: () => ({
                single: async () => ({ data: mockSaved, error: null }),
              }),
            }),
          };
        },
      })
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/events', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Democracy Rally',
        category: 'Rallies & Street Action',
        date_label: 'Oct 20, 2026',
        time_label: '10:00 AM',
      }),
    }) as unknown as NextRequest;

    const res = await postEvent(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.event.title).toBe('Democracy Rally');
    expect(revalidateTag).toHaveBeenCalledWith('events', { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/events');
    expect(revalidatePath).toHaveBeenCalledWith('/');
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_user_id: 'admin-123',
        action: 'event.create',
        target_type: 'event',
        target_id: 'rally-2026',
        target_label: 'Democracy Rally',
        before: null,
        after: mockSaved,
        mfa_level: 'aal2',
        outcome: 'success',
      })
    );
  });

  it('POST renames an existing event in place instead of upserting a duplicate', async () => {
    const renamed = {
      slug: 'renaissance-rally',
      title: 'Renaissance Rally',
      category: 'Rallies & Street Action',
      date_label: 'Oct 20, 2026',
      time_label: '10:00 AM',
    };
    const update = vi.fn(() => ({
      eq: () => ({
        select: () => ({
          single: async () => ({ data: renamed, error: null }),
        }),
      }),
    }));
    const upsert = vi.fn();
    requireAdminApi.mockResolvedValue(
      adminSession({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { external_id: null }, error: null }),
            }),
          }),
          update,
          upsert,
        }),
      })
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/events', {
      method: 'POST',
      body: JSON.stringify({
        slug: 'renaissance-rally',
        original_slug: 'old-rally',
        title: 'Renaissance Rally',
        category: 'Rallies & Street Action',
        date_label: 'Oct 20, 2026',
        time_label: '10:00 AM',
      }),
    }) as unknown as NextRequest;

    const res = await postEvent(req);
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ slug: 'renaissance-rally' }));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('DELETE removes event by slug when user is admin', async () => {
    const auditInsert = vi.fn(async () => ({ error: null }));
    requireAdminApi.mockResolvedValue(
      adminSession({
        from: (table: string) => {
          if (table === 'admin_audit_log') return { insert: auditInsert };
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { external_id: null }, error: null }),
              }),
            }),
            delete: () => ({
              eq: async () => ({ error: null }),
            }),
          };
        },
      })
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/events?slug=test-event', {
      method: 'DELETE',
    }) as unknown as NextRequest;

    const res = await deleteEvent(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deletedSlug).toBe('test-event');
    expect(revalidateTag).toHaveBeenCalledWith('events', { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/events');
    expect(revalidatePath).toHaveBeenCalledWith('/');
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_user_id: 'admin-123',
        action: 'event.delete',
        target_type: 'event',
        target_id: 'test-event',
        before: { external_id: null },
        after: null,
        mfa_level: 'aal2',
        outcome: 'success',
      })
    );
  });

  it('DELETE refuses a Mobilize-sourced event that the sync would recreate', async () => {
    const deleteEq = vi.fn(async () => ({ error: null }));
    requireAdminApi.mockResolvedValue(
      adminSession({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { external_id: '1011420' }, error: null }),
            }),
          }),
          delete: () => ({ eq: deleteEq }),
        }),
      })
    );

    const req = new Request(
      'https://indivisiblefairoaks.org/api/civic/events?slug=mobilize-1011420',
      { method: 'DELETE' }
    ) as unknown as NextRequest;

    const res = await deleteEvent(req);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: 'This event comes from Mobilize. Hide it instead of deleting it.',
    });
    expect(deleteEq).not.toHaveBeenCalled();
  });
});

describe('Civic Newsletters Edge API Route (/api/civic/newsletters)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET returns newsletters from database', async () => {
    const mockNewsletters = [
      {
        slug: 'fall-bulletin-2026',
        title: 'Fall Action Bulletin',
        date_label: 'October 2026',
        description: 'Organizing priorities',
        body: '<p>Hello</p><script>alert(1)</script>',
        topics: ['Elections', 'Community'],
        sort_order: 10,
        published_at: '2026-10-01T00:00:00Z',
      },
    ];

    const or = vi.fn(() => ({
      order: () => ({
        order: async () => ({ data: mockNewsletters, error: null }),
      }),
    }));

    createPublicClient.mockReturnValue({
      from: () => ({
        select: () => ({ or }),
      }),
    });

    const res = await getNewsletters();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.newsletters).toHaveLength(1);
    expect(json.newsletters[0].slug).toBe('fall-bulletin-2026');
    expect(json.newsletters[0].body).toContain('<p>Hello</p>');
    expect(json.newsletters[0].body).not.toContain('<script>');
    expect(or).toHaveBeenCalledWith(
      expect.stringMatching(/^published_at\.is\.null,published_at\.lte\./)
    );
  });

  it('GET normalizes each public row field independently and sanitizes only the body', async () => {
    const rows = [
      {
        slug: 'full',
        title: 'Full',
        date_label: 'October 2026',
        description: 'All fields',
        body: '<p>Hello</p><script>alert(1)</script>',
        pdf_url: '  https://example.test/full.pdf  ',
        archive_url: 'https://example.test/full',
        topics: ['Elections', 'Community'],
        sort_order: 10,
        published_at: '2026-10-01T00:00:00Z',
        extra: 'kept',
      },
      {
        slug: 'legacy',
        title: 'Legacy',
        date_label: 'September 2026',
        description: 'Missing reader fields',
        sort_order: 20,
        published_at: null,
      },
      {
        slug: 'blank',
        title: 'Blank',
        date_label: 'August 2026',
        description: 'Blank and non-string fields',
        body: null,
        pdf_url: '   ',
        archive_url: '',
        topics: null,
        sort_order: 30,
        published_at: null,
      },
      {
        slug: 'pdf-only',
        title: 'PDF only',
        date_label: 'July 2026',
        description: 'One destination',
        body: 42,
        pdf_url: 'https://example.test/pdf-only.pdf',
        archive_url: '   ',
        topics: 'not-an-array',
        sort_order: 40,
        published_at: null,
      },
      {
        slug: 'archive-only',
        title: 'Archive only',
        date_label: 'June 2026',
        description: 'Archive destination and padded body',
        body: '  ',
        pdf_url: null,
        archive_url: '  https://example.test/archive  ',
        topics: [],
        sort_order: 50,
        published_at: null,
      },
    ];
    const secondOrder = vi.fn(async () => ({ data: rows, error: null }));
    const order = vi.fn(() => ({ order: secondOrder }));
    const or = vi.fn(() => ({ order }));
    const from = vi.fn(() => ({ select: () => ({ or }) }));
    createPublicClient.mockReturnValue({ from });

    const res = await getNewsletters();

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(
      'public, s-maxage=60, stale-while-revalidate=300'
    );
    expect(await res.json()).toEqual({
      success: true,
      newsletters: [
        { ...rows[0], body: '<p>Hello</p>' },
        { ...rows[1], body: '', pdf_url: null, archive_url: null, topics: [] },
        { ...rows[2], body: '', pdf_url: null, archive_url: null, topics: [] },
        {
          ...rows[3],
          body: '',
          pdf_url: 'https://example.test/pdf-only.pdf',
          archive_url: null,
          topics: [],
        },
        {
          ...rows[4],
          body: '  ',
          pdf_url: null,
          archive_url: '  https://example.test/archive  ',
          topics: [],
        },
      ],
    });
    expect(from).toHaveBeenCalledWith('newsletters');
    expect(or).toHaveBeenCalledWith(
      expect.stringMatching(/^published_at\.is\.null,published_at\.lte\./)
    );
    expect(order).toHaveBeenCalledWith('sort_order', { ascending: true });
    expect(secondOrder).toHaveBeenCalledWith('published_at', { ascending: false });
  });

  it('GET returns an empty list when the query returns no rows', async () => {
    for (const data of [null, undefined]) {
      const order = vi.fn(() => ({ order: async () => ({ data, error: null }) }));
      createPublicClient.mockReturnValue({
        from: () => ({ select: () => ({ or: () => ({ order }) }) }),
      });

      const res = await getNewsletters();

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true, newsletters: [] });
    }
  });

  it('GET returns 500 when the newsletters query reports an error', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const order = vi.fn(() => ({
        order: async () => ({ data: null, error: { message: 'db down' } }),
      }));
      createPublicClient.mockReturnValue({
        from: () => ({ select: () => ({ or: () => ({ order }) }) }),
      });

      const res = await getNewsletters();

      expect(res.status).toBe(500);
      expect(res.headers.get('Cache-Control')).toBeNull();
      expect(await res.json()).toEqual({ error: 'Failed to fetch newsletters from database' });
      expect(errorSpy).toHaveBeenCalledWith('Civic newsletters query failed:', {
        message: 'db down',
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('GET returns 500 when the public client throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      createPublicClient.mockImplementationOnce(() => {
        throw new Error('boom');
      });

      const res = await getNewsletters();

      expect(res.status).toBe(500);
      expect(res.headers.get('Cache-Control')).toBeNull();
      expect(await res.json()).toEqual({ error: 'Failed to fetch newsletters from database' });
      expect(errorSpy).toHaveBeenCalledWith('Civic newsletters route failed:', expect.any(Error));
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('GET returns 500 when the newsletters query rejects', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const order = vi.fn(() => ({
        order: () => Promise.reject(new Error('rejected down')),
      }));
      createPublicClient.mockReturnValue({
        from: () => ({ select: () => ({ or: () => ({ order }) }) }),
      });

      const res = await getNewsletters();

      expect(res.status).toBe(500);
      expect(res.headers.get('Cache-Control')).toBeNull();
      expect(await res.json()).toEqual({ error: 'Failed to fetch newsletters from database' });
      expect(errorSpy).toHaveBeenCalledWith('Civic newsletters route failed:', expect.any(Error));
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('POST creates a newsletter when the slug is free', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        topics: ['Review'],
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.newsletter.title).toBe('Winter Bulletin');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.slug).toBe('winter-bulletin');
    expect(audits[0]).toMatchObject({ action: 'newsletter.create', outcome: 'success' });
    expect(revalidateTag).toHaveBeenCalledWith('newsletters', { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/newsletters');
  });

  it('POST refuses a broken internal link without writing', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: audits } })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        body: '<p>Read <a href="/not-a-page">the plan</a>.</p>',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain('Not saved');
    expect(json.error).toContain('/not-a-page');
    expect(json.error).toContain('the plan');
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('POST answers 500, and writes nothing, when the link check cannot run', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
          // The redirect read is part of the slug set the gate needs. A failure
          // is not evidence the links are fine, so the write must not happen.
          content_redirects: { rows: [], error: { message: 'redirects down' } },
        })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        body: '<p>An ordinary summary.</p>',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    // 500, not 422: the author has nothing to fix, and the API says the check
    // itself failed rather than blaming a destination.
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toContain('Could not check links');
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('POST does not treat a string "true" as the allow_broken_links override', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: audits } })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        body: '<p>Read <a href="/not-a-page">the plan</a>.</p>',
        // Only a literal boolean is the documented escape hatch. A string from
        // a hand-written request must leave the rule in force.
        allow_broken_links: 'true',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(422);
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('POST writes with the explicit allow_broken_links override', async () => {
    const rows: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: [] } }))
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        body: '<p>Read <a href="/not-a-page">the plan</a>.</p>',
        allow_broken_links: true,
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty('allow_broken_links');
  });

  it('POST refuses a missing internal PDF or archive URL', async () => {
    const rows: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: [] } }))
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        pdf_url: 'https://indivisiblefairoaks.org/uploads/deleted-issue.pdf',
        archive_url: 'https://indivisiblefairoaks.org/uploads/deleted-archive.pdf',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain('/uploads/deleted-issue.pdf');
    expect(json.error).toContain('/uploads/deleted-archive.pdf');
    expect(rows).toHaveLength(0);
  });

  it('POST refuses to replace a bulletin when a create reuses its slug', async () => {
    const rows = [
      {
        slug: 'winter-bulletin',
        title: 'Original Winter Bulletin',
        date_label: 'December 2026',
        description: 'Original summary',
        topics: [],
        sort_order: 10,
        published_at: '2026-12-01T00:00:00Z',
      },
    ];
    requireAdminApi.mockResolvedValue(
      adminSession(createMockAdminClient({ newsletters: { rows } }))
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        slug: 'winter-bulletin',
        title: 'Replacement',
        date_label: 'January 2027',
        description: 'This must not overwrite the original',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(409);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.title).toBe('Original Winter Bulletin');
  });

  it('POST renames an existing newsletter in place instead of creating a duplicate', async () => {
    const rows = [
      {
        slug: 'bulletin-summer',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        topics: [],
        sort_order: 10,
        published_at: '2026-07-01T00:00:00Z',
      },
    ];
    requireAdminApi.mockResolvedValue(
      adminSession(createMockAdminClient({ newsletters: { rows } }))
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        slug: 'bulletin-autumn',
        original_slug: 'bulletin-summer',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.slug).toBe('bulletin-autumn');
  });

  it('DELETE removes newsletter by slug when user is admin', async () => {
    const rows = [
      {
        slug: 'fall-bulletin-2026',
        title: 'Fall Bulletin',
        date_label: 'October 2026',
        description: 'Fall organizing',
        topics: [],
        sort_order: 10,
        published_at: '2026-10-01T00:00:00Z',
      },
    ];
    requireAdminApi.mockResolvedValue(
      adminSession(createMockAdminClient({ newsletters: { rows } }))
    );

    const req = new Request(
      'https://indivisiblefairoaks.org/api/civic/newsletters?slug=fall-bulletin-2026',
      { method: 'DELETE' }
    ) as unknown as NextRequest;

    const res = await deleteNewsletter(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deletedSlug).toBe('fall-bulletin-2026');
    expect(rows).toHaveLength(0);
    expect(revalidateTag).toHaveBeenCalledWith('newsletters', { expire: 0 });
    expect(revalidatePath).toHaveBeenCalledWith('/newsletters');
  });

  it('POST answers the admin auth gate before reading the request body', async () => {
    for (const auth of [
      {
        ok: false as const,
        status: 403,
        error: 'MFA verification required. Please complete 2FA.',
        mfaRequired: true,
      },
      {
        ok: false as const,
        status: 403,
        error: 'MFA enrollment required. Set up an authenticator app to continue.',
        mfaEnrollmentRequired: true,
      },
    ]) {
      requireAdminApi.mockResolvedValue(auth);
      const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
        method: 'POST',
      }) as unknown as NextRequest;

      const res = await postNewsletter(req);
      expect(res.status).toBe(auth.status);
      expect(await res.json()).toMatchObject({
        error: auth.error,
        ...(auth.mfaRequired ? { mfaRequired: true } : {}),
        ...(auth.mfaEnrollmentRequired ? { mfaEnrollmentRequired: true } : {}),
      });
    }
  });

  it('POST returns 400 with the schema message for invalid input', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: audits } })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({ title: '   ', date_label: '', description: '' }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'Title is required' });
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('POST returns 400 for an invalid edit identifier without writing', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: audits } })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        original_slug: '!!!',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: 'The bulletin being edited has an invalid identifier. Refresh and try again.',
    });
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('POST returns 404 when the edit target no longer exists', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: audits } })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        original_slug: 'gone-bulletin',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      error: 'This bulletin no longer exists. Refresh and try again.',
    });
    expect(rows).toHaveLength(0);
    expect(audits).toHaveLength(0);
  });

  it('POST returns 500 when the existing-row lookup fails', async () => {
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows: [], error: { message: 'lookup down' } },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: 'lookup down' });
    expect(audits).toHaveLength(0);
  });

  it('POST maps an insert unique violation to 409 and audits the failure', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows, insertError: { message: 'duplicate key', code: '23505' } },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      error: '"winter-bulletin" is already used by another bulletin. Pick another slug.',
    });
    expect(rows).toHaveLength(0);
    expect(audits[0]).toMatchObject({
      action: 'newsletter.create',
      target_id: 'winter-bulletin',
      outcome: 'failure',
    });
  });

  it('POST maps a vanished update row to 404 and audits the failure', async () => {
    const rows = [
      {
        slug: 'summer-bulletin',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        topics: [],
        sort_order: 1,
        published_at: '2026-07-01T00:00:00Z',
      },
    ];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows, updateError: { message: 'no rows updated', code: 'PGRST116' } },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        slug: 'autumn-bulletin',
        original_slug: 'summer-bulletin',
        title: 'Autumn Bulletin',
        date_label: 'September 2026',
        description: 'Autumn organizing',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      error: 'This bulletin no longer exists. Refresh and try again.',
    });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.update',
      target_id: 'autumn-bulletin',
      outcome: 'failure',
    });
  });

  it('POST returns 500 for a generic write error and audits the failure', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows, insertError: { message: 'write failed' } },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
      }),
    }) as unknown as NextRequest;

    const res = await postNewsletter(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: 'write failed' });
    expect(rows).toHaveLength(0);
    expect(audits[0]).toMatchObject({
      action: 'newsletter.create',
      outcome: 'failure',
      error: 'write failed',
    });
  });

  it('routes newsletter row writes through the session client and audits through the admin client', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const writeClient = createMockAdminClient({ newsletters: { rows } });
    const adminClient = createMockAdminClient({ admin_audit_log: { rows: audits } });
    requireAdminApi.mockResolvedValue({
      ok: true as const,
      session: {
        supabase: writeClient,
        adminClient,
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      },
    });

    const createReq = new Request('https://indivisiblefairoaks.org/api/civic/newsletters', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
      }),
    }) as unknown as NextRequest;
    const createRes = await postNewsletter(createReq);
    expect(createRes.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: 'newsletter.create', outcome: 'success' });

    const deleteReq = new Request(
      'https://indivisiblefairoaks.org/api/civic/newsletters?slug=winter-bulletin',
      { method: 'DELETE' }
    ) as unknown as NextRequest;
    const deleteRes = await deleteNewsletter(deleteReq);
    expect(deleteRes.status).toBe(200);
    expect(rows).toHaveLength(0);
    expect(audits[1]).toMatchObject({ action: 'newsletter.delete', outcome: 'success' });
  });

  it('DELETE answers the admin auth gate before parsing the query', async () => {
    for (const auth of [
      {
        ok: false as const,
        status: 403,
        error: 'MFA verification required. Please complete 2FA.',
        mfaRequired: true,
      },
      {
        ok: false as const,
        status: 403,
        error: 'MFA enrollment required. Set up an authenticator app to continue.',
        mfaEnrollmentRequired: true,
      },
    ]) {
      requireAdminApi.mockResolvedValue(auth);
      const req = new Request(
        'https://indivisiblefairoaks.org/api/civic/newsletters?slug=winter-bulletin',
        { method: 'DELETE' }
      ) as unknown as NextRequest;

      const res = await deleteNewsletter(req);
      expect(res.status).toBe(auth.status);
      expect(await res.json()).toMatchObject({
        error: auth.error,
        ...(auth.mfaRequired ? { mfaRequired: true } : {}),
        ...(auth.mfaEnrollmentRequired ? { mfaEnrollmentRequired: true } : {}),
      });
    }
  });

  it('DELETE applies the route 120-character raw-slug limit before slugifying', async () => {
    const rows = [
      {
        slug: 'winter-bulletin',
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        topics: [],
        sort_order: 1,
        published_at: '2026-12-01T00:00:00Z',
      },
    ];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows }, admin_audit_log: { rows: audits } })
      )
    );
    const rawSlug = `${'-'.repeat(120)}winter-bulletin`;

    const req = new Request(
      `https://indivisiblefairoaks.org/api/civic/newsletters?slug=${rawSlug}`,
      { method: 'DELETE' }
    ) as unknown as NextRequest;

    const res = await deleteNewsletter(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'Newsletter slug is required' });
    expect(rows).toHaveLength(1);
    expect(audits).toHaveLength(0);
  });

  it('DELETE returns 400 for an empty delete slug', async () => {
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({ newsletters: { rows: [] }, admin_audit_log: { rows: audits } })
      )
    );

    const req = new Request('https://indivisiblefairoaks.org/api/civic/newsletters?slug=!!!', {
      method: 'DELETE',
    }) as unknown as NextRequest;

    const res = await deleteNewsletter(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: 'Newsletter slug is required' });
    expect(audits).toHaveLength(0);
  });

  it('DELETE returns 500 when the lookup fails', async () => {
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows: [], error: { message: 'lookup down' } },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request(
      'https://indivisiblefairoaks.org/api/civic/newsletters?slug=winter-bulletin',
      { method: 'DELETE' }
    ) as unknown as NextRequest;

    const res = await deleteNewsletter(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: 'lookup down' });
    expect(audits).toHaveLength(0);
  });

  it('DELETE returns 404 and records no audit when the bulletin does not exist', async () => {
    const rows: Record<string, unknown>[] = [];
    const audits: Record<string, unknown>[] = [];
    const client = createMockAdminClient({
      newsletters: { rows },
      admin_audit_log: { rows: audits },
    });
    requireAdminApi.mockResolvedValue(adminSession(client));

    const req = new Request(
      'https://indivisiblefairoaks.org/api/civic/newsletters?slug=missing-bulletin',
      { method: 'DELETE' }
    ) as unknown as NextRequest;

    const res = await deleteNewsletter(req);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: 'Newsletter not found' });
    expect(client.from).toHaveBeenCalledTimes(1);
    expect(audits).toHaveLength(0);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('DELETE maps a delete error to 500 and audits the failure', async () => {
    const rows = [
      {
        slug: 'winter-bulletin',
        title: 'Winter Bulletin',
        date_label: 'December 2026',
        description: 'End of year review',
        topics: [],
        sort_order: 1,
        published_at: '2026-12-01T00:00:00Z',
      },
    ];
    const audits: Record<string, unknown>[] = [];
    requireAdminApi.mockResolvedValue(
      adminSession(
        createMockAdminClient({
          newsletters: { rows, deleteError: { message: 'delete failed' } },
          admin_audit_log: { rows: audits },
        })
      )
    );

    const req = new Request(
      'https://indivisiblefairoaks.org/api/civic/newsletters?slug=winter-bulletin',
      { method: 'DELETE' }
    ) as unknown as NextRequest;

    const res = await deleteNewsletter(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: 'delete failed' });
    expect(audits[0]).toMatchObject({
      action: 'newsletter.delete',
      target_id: 'winter-bulletin',
      outcome: 'failure',
      error: 'delete failed',
    });
  });
});
