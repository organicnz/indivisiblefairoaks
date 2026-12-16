// @vitest-environment node
import { revalidateTag } from 'next/cache';
import { describe, expect, it, vi } from 'vitest';

const requireAdmin = vi.hoisted(() => vi.fn());

vi.mock('@/lib/admin-auth', () => ({ requireAdmin }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

const {
  getCivicEventsAdmin,
  saveCivicEvent,
  deleteCivicEvent,
  getCivicNewslettersAdmin,
  saveCivicNewsletter,
  deleteCivicNewsletter,
  getCoalitionLinksAdmin,
  saveCoalitionLink,
  deleteCoalitionLink,
} = await import('@/lib/actions/civic');
const { createMockAdminClient } = await import('./supabase-mock');

describe('Civic Server Actions', () => {
  describe('getCivicEventsAdmin', () => {
    it('returns event rows from Supabase', async () => {
      const mockEvents = [
        {
          slug: 'monthly-gathering',
          title: 'Monthly Chapter Gathering',
          category: 'Meetings',
          date_label: 'Oct 14',
          time_label: '6:30 PM',
          starts_at: '2026-10-14T18:30:00Z',
          ends_at: '2026-10-14T20:00:00Z',
          location_name: 'Library',
          address: 'Fair Oaks',
          description: 'Monthly gathering',
          rsvp_url: 'https://mobilize.us',
          highlight: true,
          sort_order: 1,
        },
      ];

      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ events: { rows: mockEvents } }),
      });

      const res = await getCivicEventsAdmin();
      expect(res.success).toBe(true);
      if (res.success && res.data) {
        expect(res.data.length).toBe(1);
        expect(res.data[0]?.slug).toBe('monthly-gathering');
      }
    });

    it('handles query failures gracefully', async () => {
      requireAdmin.mockResolvedValue({
        adminClient: {
          from: () => ({
            select: () => ({
              order: () => ({
                order: async () => ({ data: null, error: new Error('DB Connection Refused') }),
              }),
            }),
          }),
        },
      });

      const res = await getCivicEventsAdmin();
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error).toContain('DB Connection Refused');
      }
    });
  });

  describe('saveCivicEvent', () => {
    it('saves a valid event and revalidates paths', async () => {
      const savedEvent = {
        slug: 'rallies-action',
        title: 'Peaceful Rally',
        category: 'Rallies & Street Action' as const,
        date_label: 'Saturday, Oct 24',
        time_label: '10:00 AM',
        starts_at: null,
        ends_at: null,
        location_name: 'Corner',
        address: 'Fair Oaks Blvd',
        description: 'Stand for democracy',
        rsvp_url: 'https://mobilize.us',
        highlight: false,
        sort_order: 10,
      };

      const auditInsert = vi.fn(async () => ({ error: null }));
      requireAdmin.mockResolvedValue({
        adminUserId: 'admin-1',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
        adminClient: {
          from: (table: string) => {
            if (table === 'admin_audit_log') return { insert: auditInsert };
            return {
              // The action reads the row's `external_id` before writing, to decide
              // whether an edit should pause the Mobilize sync (issue #153).
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
                }),
              }),
              upsert: () => ({
                select: () => ({
                  single: async () => ({ data: savedEvent, error: null }),
                }),
              }),
            };
          },
        },
      });

      const res = await saveCivicEvent(savedEvent);
      expect(res.success).toBe(true);
      if (res.success && res.data) {
        expect(res.data.slug).toBe('rallies-action');
        expect(res.data.title).toBe('Peaceful Rally');
      }
      expect(auditInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          actor_user_id: 'admin-1',
          action: 'event.create',
          target_type: 'event',
          target_id: 'rallies-action',
          target_label: 'Peaceful Rally',
          before: null,
          after: savedEvent,
          mfa_level: 'aal2',
          outcome: 'success',
        })
      );
      expect(vi.mocked(revalidateTag)).toHaveBeenCalledWith('events', { expire: 0 });
    });

    it('pauses the Mobilize sync when an admin edits a synced row', async () => {
      // Issue #153: a corrected title must not be overwritten by the next sync
      // pass, so editing a sourced row sets `sync_locked`.
      const synced = {
        slug: 'mobilize-1011420',
        title: 'Choir rehearsal (edited)',
        category: 'Resistance Choir' as const,
        date_label: 'Wednesday, October 21',
        time_label: '6:30 PM',
        starts_at: null,
        ends_at: null,
        location_name: 'Church hall',
        address: '',
        description: 'Edited by an organizer',
        rsvp_url: 'https://www.mobilize.us/indivisible/event/1011420/',
        highlight: false,
        sort_order: 100,
      };
      const upsert = vi.fn(() => ({
        select: () => ({
          single: async () => ({ data: { ...synced, sync_locked: true }, error: null }),
        }),
      }));

      const auditInsert = vi.fn(async () => ({ error: null }));
      requireAdmin.mockResolvedValue({
        adminUserId: 'admin-1',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
        adminClient: {
          from: (table: string) => {
            if (table === 'admin_audit_log') return { insert: auditInsert };
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { external_id: '1011420' }, error: null }),
                }),
              }),
              upsert,
            };
          },
        },
      });

      const res = await saveCivicEvent(synced);
      expect(res.success).toBe(true);
      expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ sync_locked: true }), {
        onConflict: 'slug',
      });
      expect(auditInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'event.update',
          before: { external_id: '1011420' },
          after: expect.objectContaining({ ...synced, sync_locked: true }),
          outcome: 'success',
        })
      );
    });

    it('renames an existing event in place instead of creating a duplicate', async () => {
      const rows = [
        {
          slug: 'old-rally',
          title: 'Old Rally',
          category: 'Rallies & Street Action',
          date_label: 'Saturday, Oct 24',
          time_label: '10:00 AM',
          starts_at: null,
          ends_at: null,
          location_name: 'Corner',
          address: 'Fair Oaks Blvd',
          description: 'Stand for democracy',
          rsvp_url: '',
          highlight: false,
          sort_order: 10,
          external_id: null,
        },
      ];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ events: { rows } }),
      });

      const res = await saveCivicEvent({
        slug: 'new-rally',
        original_slug: 'old-rally',
        title: 'Old Rally',
        category: 'Rallies & Street Action' as const,
        date_label: 'Saturday, Oct 24',
        time_label: '10:00 AM',
        starts_at: null,
        ends_at: null,
        location_name: 'Corner',
        address: 'Fair Oaks Blvd',
        description: 'Stand for democracy',
        rsvp_url: '',
        highlight: false,
        sort_order: 10,
      });

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.slug).toBe('new-rally');
    });

    it('does not unlock a synced event when the ownership lookup fails', async () => {
      const upsert = vi.fn();
      requireAdmin.mockResolvedValue({
        adminClient: {
          from: () => ({
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: null,
                  error: { message: 'connection reset' },
                }),
              }),
            }),
            upsert,
          }),
        },
      });

      const res = await saveCivicEvent({
        slug: 'mobilize-1011420',
        title: 'Choir rehearsal (edited)',
        category: 'Resistance Choir' as const,
        date_label: 'Wednesday, October 21',
        time_label: '6:30 PM',
        starts_at: null,
        ends_at: null,
        location_name: 'Church hall',
        address: '',
        description: 'Edited by an organizer',
        rsvp_url: 'https://www.mobilize.us/indivisible/event/1011420/',
        highlight: false,
        sort_order: 100,
      });

      expect(res).toMatchObject({ success: false, error: 'connection reset' });
      expect(upsert).not.toHaveBeenCalled();
    });

    it('rejects invalid categories or empty titles', async () => {
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ events: { rows: [] } }),
      });

      const res = await saveCivicEvent({
        title: '',
        category: 'InvalidCategory' as unknown as 'Meetings',
        date_label: 'Oct 24',
        time_label: '10:00 AM',
      });

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error).toBeDefined();
      }
    });
  });

  describe('deleteCivicEvent', () => {
    it('deletes an event by slug', async () => {
      const rows = [{ slug: 'monthly-gathering', title: 'Monthly Gathering' }];
      const auditRows: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminUserId: 'admin-1',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
        adminClient: createMockAdminClient({
          events: { rows },
          admin_audit_log: { rows: auditRows },
        }),
      });

      const res = await deleteCivicEvent('monthly-gathering');

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(0);
      expect(auditRows[0]).toMatchObject({
        action: 'event.delete',
        target_type: 'event',
        target_id: 'monthly-gathering',
        target_label: 'Monthly Gathering',
        before: { slug: 'monthly-gathering', title: 'Monthly Gathering' },
        after: null,
        outcome: 'success',
      });
    });

    it('reports an event that no longer exists', async () => {
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ events: { rows: [] } }),
      });

      const res = await deleteCivicEvent('monthly-gathering');

      expect(res).toEqual({ success: false, error: 'Event not found' });
    });

    it('refuses to delete a Mobilize-sourced event that the sync would recreate', async () => {
      const rows = [
        {
          slug: 'mobilize-1011420',
          title: 'Synced event',
          external_id: '1011420',
        },
      ];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ events: { rows } }),
      });

      const res = await deleteCivicEvent('mobilize-1011420');

      expect(res).toEqual({
        success: false,
        error: 'This event comes from Mobilize. Hide it instead of deleting it.',
      });
      expect(rows).toHaveLength(1);
    });
  });

  describe('Newsletters CRUD', () => {
    it('fetches newsletters', async () => {
      const mockNewsletters = [
        {
          slug: 'bulletin-summer',
          title: 'Summer Bulletin',
          date_label: 'July 2026',
          description: 'Summer organizing',
          topics: ['Election Defense'],
          sort_order: 1,
          published_at: '2026-07-01T00:00:00Z',
        },
      ];

      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ newsletters: { rows: mockNewsletters } }),
      });

      const res = await getCivicNewslettersAdmin();
      expect(res.success).toBe(true);
      if (res.success && res.data) {
        expect(res.data.length).toBe(1);
        expect(res.data[0]?.title).toBe('Summer Bulletin');
      }
    });

    it('creates a newsletter and records the audit entry', async () => {
      const saved = {
        slug: 'bulletin-summer',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        body: 'The full summer issue.',
        pdf_url: 'https://example.org/summer.pdf',
        archive_url: null,
        topics: ['Election Defense', 'election defense'],
        sort_order: 1,
        published_at: '2026-07-01T00:00:00Z',
      };
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];

      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter(saved);

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.topics).toEqual(['Election Defense']);
      expect(rows[0]?.body).toBe('The full summer issue.');
      expect(rows[0]?.pdf_url).toBe('https://example.org/summer.pdf');
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        action: 'newsletter.create',
        target_type: 'newsletter',
        target_id: 'bulletin-summer',
        outcome: 'success',
      });
      expect(vi.mocked(revalidateTag)).toHaveBeenCalledWith('newsletters', { expire: 0 });
    });

    it('refuses a create whose body links to a missing internal page', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        slug: 'bulletin-summer',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        body: '<p>Read <a href="/not-a-page">the plan</a>.</p>',
        topics: [],
        sort_order: 1,
        published_at: '2026-07-01T00:00:00Z',
      });

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error).toContain('Not saved');
        expect(res.error).toContain('/not-a-page');
        expect(res.error).toContain('the plan');
      }
      expect(rows).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it('writes a broken bulletin only with the explicit override', async () => {
      const rows: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: [] },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter(
        {
          slug: 'bulletin-summer',
          title: 'Summer Bulletin',
          date_label: 'July 2026',
          description: 'Summer organizing',
          body: '<p>Read <a href="/not-a-page">the plan</a>.</p>',
          topics: [],
          sort_order: 1,
          published_at: '2026-07-01T00:00:00Z',
        },
        { allowBrokenLinks: true }
      );

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(1);
    });

    it('refuses a missing internal PDF and archive URL', async () => {
      const rows: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: [] },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        slug: 'bulletin-summer',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        pdf_url: 'https://indivisiblefairoaks.org/uploads/deleted-issue.pdf',
        archive_url: 'https://indivisiblefairoaks.org/uploads/deleted-archive.pdf',
        topics: [],
        sort_order: 1,
        published_at: '2026-07-01T00:00:00Z',
      });

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error).toContain('/uploads/deleted-issue.pdf');
        expect(res.error).toContain('/uploads/deleted-archive.pdf');
        expect(res.error).toContain('PDF');
        expect(res.error).toContain('Archive');
      }
      expect(rows).toHaveLength(0);
    });

    it('refuses to overwrite an existing bulletin when the slug is reused', async () => {
      const rows = [
        {
          slug: 'bulletin-summer',
          title: 'Original Bulletin',
          date_label: 'July 2026',
          description: 'Original summary',
          topics: [],
          sort_order: 1,
          published_at: '2026-07-01T00:00:00Z',
        },
      ];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ newsletters: { rows } }),
      });

      const res = await saveCivicNewsletter({
        slug: 'bulletin-summer',
        title: 'Replacement Bulletin',
        date_label: 'August 2026',
        description: 'This must not replace the original',
        topics: [],
        sort_order: 1,
        published_at: '2026-08-01T00:00:00Z',
      });

      expect(res.success).toBe(false);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.title).toBe('Original Bulletin');
    });

    it('renames an existing newsletter in place instead of creating a duplicate', async () => {
      const rows = [
        {
          slug: 'bulletin-summer',
          title: 'Summer Bulletin',
          date_label: 'July 2026',
          description: 'Summer organizing',
          topics: ['Election Defense'],
          sort_order: 1,
          published_at: '2026-07-01T00:00:00Z',
        },
      ];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ newsletters: { rows } }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        slug: 'bulletin-autumn',
        original_slug: 'bulletin-summer',
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        topics: ['Election Defense'],
        sort_order: 1,
        published_at: '2026-07-01T00:00:00Z',
      });

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.slug).toBe('bulletin-autumn');
    });

    it('deletes a newsletter by slug', async () => {
      const rows = [{ slug: 'bulletin-summer', title: 'Summer Bulletin' }];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ newsletters: { rows } }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await deleteCivicNewsletter('bulletin-summer');

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(0);
    });

    it('reports a newsletter that no longer exists and audits the failed delete', async () => {
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows: [] },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await deleteCivicNewsletter('bulletin-summer');

      expect(res).toEqual({ success: false, error: 'Newsletter not found' });
      expect(audits[0]).toMatchObject({
        action: 'newsletter.delete',
        target_id: 'bulletin-summer',
        outcome: 'failure',
        error: 'Newsletter not found',
      });
    });

    it('returns the schema error for invalid bulletin input without writing or auditing', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        title: '   ',
        date_label: 'July 2026',
        description: 'Summer organizing',
      });

      expect(res).toEqual({ success: false, error: 'Title is required' });
      expect(rows).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it('refuses an invalid edit identifier without writing or auditing', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        original_slug: '!!!',
      });

      expect(res).toEqual({
        success: false,
        error: 'The bulletin being edited has an invalid identifier. Refresh and try again.',
      });
      expect(rows).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it('reports a bulletin that disappeared before the edit save', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
        original_slug: 'gone-bulletin',
      });

      expect(res).toEqual({
        success: false,
        error: 'This bulletin no longer exists. Refresh and try again.',
      });
      expect(rows).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it('refuses a save when the link check cannot run', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
          content_redirects: { rows: [], error: { message: 'redirects down' } },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
      });

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error).toContain('Could not check links');
        expect(res.error).toContain('redirects down');
      }
      expect(rows).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it('returns a write failure and records the failed audit', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows, insertError: { message: 'database unavailable' } },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await saveCivicNewsletter({
        title: 'Summer Bulletin',
        date_label: 'July 2026',
        description: 'Summer organizing',
      });

      expect(res).toEqual({ success: false, error: 'database unavailable' });
      expect(rows).toHaveLength(0);
      expect(audits[0]).toMatchObject({
        action: 'newsletter.create',
        target_id: 'summer-bulletin',
        outcome: 'failure',
        error: 'database unavailable',
      });
    });

    it('refuses an empty delete slug before touching the table', async () => {
      const rows: Record<string, unknown>[] = [];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await deleteCivicNewsletter('   ');

      expect(res).toEqual({ success: false, error: 'Newsletter slug is required' });
      expect(rows).toHaveLength(0);
      expect(audits).toHaveLength(0);
    });

    it('returns a delete failure and audits it', async () => {
      const rows = [{ slug: 'bulletin-summer', title: 'Summer Bulletin' }];
      const audits: Record<string, unknown>[] = [];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({
          newsletters: { rows, deleteError: { message: 'delete unavailable' } },
          admin_audit_log: { rows: audits },
        }),
        adminUserId: 'admin-123',
        adminEmail: 'admin@example.com',
        mfaLevel: 'aal2',
      });

      const res = await deleteCivicNewsletter('bulletin-summer');

      expect(res).toEqual({ success: false, error: 'delete unavailable' });
      expect(rows).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        action: 'newsletter.delete',
        target_id: 'bulletin-summer',
        target_label: 'Summer Bulletin',
        outcome: 'failure',
        error: 'delete unavailable',
      });
    });
  });

  describe('Coalition Links Admin Actions', () => {
    it('returns coalition links rows from Supabase', async () => {
      const mockLinks = [
        {
          slug: 'sister-district',
          name: 'Sister District Project',
          category: 'Electoral Strategy',
          url: 'https://sisterdistrict.com',
          description: 'Focusing resources on competitive state legislative races.',
          badge: 'Allies',
          sort_order: 10,
        },
      ];

      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ coalition_links: { rows: mockLinks } }),
      });

      const res = await getCoalitionLinksAdmin();
      expect(res.success).toBe(true);
      if (res.success && res.data) {
        expect(res.data.length).toBe(1);
        expect(res.data[0]?.name).toBe('Sister District Project');
      }
    });

    it('validates and saves a coalition link', async () => {
      const saved = {
        slug: 'sister-district',
        name: 'Sister District Project',
        category: 'Electoral Strategy',
        url: 'https://sisterdistrict.com',
        description: 'Focusing resources on competitive state legislative races.',
        badge: 'Allies',
        sort_order: 10,
      };

      requireAdmin.mockResolvedValue({
        adminClient: {
          from: () => ({
            upsert: () => ({
              select: () => ({
                single: async () => ({ data: saved, error: null }),
              }),
            }),
          }),
        },
      });

      const res = await saveCoalitionLink(saved);
      expect(res.success).toBe(true);
      if (res.success && res.data) {
        expect(res.data.name).toBe('Sister District Project');
      }
      expect(vi.mocked(revalidateTag)).toHaveBeenCalledWith('coalition-links', { expire: 0 });
    });

    it('renames an existing coalition link in place instead of creating a duplicate', async () => {
      const rows = [
        {
          slug: 'sister-district',
          name: 'Sister District Project',
          category: 'Electoral Strategy',
          url: 'https://sisterdistrict.com',
          description: 'Focusing resources on competitive state legislative races.',
          badge: 'Allies',
          sort_order: 10,
        },
      ];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ coalition_links: { rows } }),
      });

      const res = await saveCoalitionLink({
        slug: 'sister-district-project',
        original_slug: 'sister-district',
        name: 'Sister District Project',
        category: 'Electoral Strategy',
        url: 'https://sisterdistrict.com',
        description: 'Focusing resources on competitive state legislative races.',
        badge: 'Allies',
        sort_order: 10,
      });

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.slug).toBe('sister-district-project');
    });

    it('rejects an invalid coalition link with missing fields', async () => {
      const invalid = {
        name: '',
        category: '',
        url: 'not-a-url',
        description: '',
      };

      const res = await saveCoalitionLink(
        invalid as unknown as Parameters<typeof saveCoalitionLink>[0]
      );
      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error).toBeDefined();
      }
    });

    it('deletes a coalition link by slug', async () => {
      const rows = [{ slug: 'sister-district', name: 'Sister District Project' }];
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ coalition_links: { rows } }),
      });

      const res = await deleteCoalitionLink('sister-district');

      expect(res.success).toBe(true);
      expect(rows).toHaveLength(0);
    });

    it('reports a coalition link that no longer exists', async () => {
      requireAdmin.mockResolvedValue({
        adminClient: createMockAdminClient({ coalition_links: { rows: [] } }),
      });

      const res = await deleteCoalitionLink('sister-district');

      expect(res).toEqual({ success: false, error: 'Link not found' });
    });
  });
});
