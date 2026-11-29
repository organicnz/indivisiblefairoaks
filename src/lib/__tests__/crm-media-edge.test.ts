// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock('server-only', () => ({}));

const recordAdminAudit = vi.hoisted(() =>
  vi.fn(
    async (): Promise<{ ok: boolean; error?: string; queued?: boolean }> => ({
      ok: true,
      queued: false,
    })
  )
);
vi.mock('@/lib/admin-audit', () => ({ recordAdminAudit }));

// The shared row mock does not model `.or()` / `.textSearch()`; the reference
// checks here use `.like()`, `.eq()` and `.limit()`, all evaluated row by row.
const mockStorageFrom = {
  list: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
};

const mockAdminClient = {
  from: vi.fn(),
  storage: {
    from: vi.fn(() => mockStorageFrom),
  },
};

vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: vi.fn(async () => ({
    adminClient: mockAdminClient,
    adminUserId: 'admin-uuid-test',
    adminEmail: 'admin@indivisiblefairoaks.org',
    mfaLevel: 'aal2' as const,
  })),
}));

import {
  deleteCRMMedia,
  getCRMEdgeFunctionHealth,
  getCRMMediaFiles,
  uploadCRMMedia,
} from '@/lib/actions/crm';
import { CRM_AUDIT_LOST_DETAIL } from '@/lib/actions/crm/shared';
import { env } from '@/lib/env';

describe('CRM Supabase S3 Storage Media & Edge Function API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getCRMMediaFiles', () => {
    it('scans the requested folder and filters out placeholders', async () => {
      mockStorageFrom.list.mockResolvedValueOnce({
        data: [
          {
            name: 'protest-march.jpg',
            id: 'crm/protest-march.jpg',
            created_at: '2026-10-01T12:00:00Z',
            metadata: { size: 1048576, mimetype: 'image/jpeg' },
          },
          {
            name: '.emptyFolderPlaceholder',
            id: 'placeholder',
          },
        ],
        error: null,
      });

      const res = await getCRMMediaFiles({ folder: 'crm' });
      expect(res.items).toHaveLength(1);
      expect(res.items[0].name).toBe('protest-march.jpg');
      expect(res.items[0].folder).toBe('crm');
      expect(res.items[0].size).toBe(1048576);
      expect(res.items[0].mimeType).toBe('image/jpeg');
      expect(res.items[0].url).toContain('crm/protest-march.jpg');
    });

    it('clamps invalid and excessive limits before reaching storage', async () => {
      mockStorageFrom.list.mockResolvedValue({ data: [], error: null });

      await getCRMMediaFiles({ folder: 'crm', limit: -10 });
      expect(mockStorageFrom.list).toHaveBeenLastCalledWith(
        'crm',
        expect.objectContaining({ limit: 1 })
      );

      await getCRMMediaFiles({ folder: 'crm', limit: 10_000 });
      expect(mockStorageFrom.list).toHaveBeenLastCalledWith(
        'crm',
        expect.objectContaining({ limit: 200 })
      );

      await getCRMMediaFiles({ folder: 'crm', limit: Number.NaN });
      expect(mockStorageFrom.list).toHaveBeenLastCalledWith(
        'crm',
        expect.objectContaining({ limit: 100 })
      );
    });

    it('filters by search term case-insensitively', async () => {
      mockStorageFrom.list.mockResolvedValueOnce({
        data: [
          {
            name: 'rally-flyer.png',
            id: 'crm/rally-flyer.png',
            created_at: '2026-10-02T12:00:00Z',
            metadata: { size: 500000, mimetype: 'image/png' },
          },
          {
            name: 'canvassing-map.png',
            id: 'crm/canvassing-map.png',
            created_at: '2026-10-03T12:00:00Z',
            metadata: { size: 300000, mimetype: 'image/png' },
          },
        ],
        error: null,
      });

      const res = await getCRMMediaFiles({ folder: 'crm', search: 'RALLY' });
      expect(res.items).toHaveLength(1);
      expect(res.items[0].name).toBe('rally-flyer.png');
    });

    it('sorts newest first across the scanned folders', async () => {
      // The comparator only runs with two or more rows: single-item seeds
      // leave it uncovered, which is exactly how the functions floor went red.
      mockStorageFrom.list.mockResolvedValueOnce({
        data: [
          {
            name: 'older.jpg',
            id: 'crm/older.jpg',
            created_at: '2026-10-01T12:00:00Z',
            metadata: { size: 100, mimetype: 'image/jpeg' },
          },
          {
            name: 'newer.jpg',
            id: 'crm/newer.jpg',
            created_at: '2026-10-03T12:00:00Z',
            metadata: { size: 100, mimetype: 'image/jpeg' },
          },
        ],
        error: null,
      });

      const res = await getCRMMediaFiles({ folder: 'crm' });
      expect(res.items.map((item) => item.name)).toEqual(['newer.jpg', 'older.jpg']);
    });

    it('defaults to the crm folder when no folder is given', async () => {
      // `options?.folder || 'crm'` — the caller may pass no options at all,
      // and the default is the folder the media library opens on.
      mockStorageFrom.list.mockResolvedValueOnce({ data: [], error: null });

      const res = await getCRMMediaFiles();
      expect(res.items).toEqual([]);
      expect(mockStorageFrom.list).toHaveBeenCalledWith('crm', expect.anything());
    });

    it('fails closed when the folder listing errors', async () => {
      mockStorageFrom.list.mockResolvedValueOnce({
        data: null,
        error: { message: 'storage unavailable' },
      });

      await expect(getCRMMediaFiles({ folder: 'crm' })).rejects.toThrow(
        'Failed to list crm media: storage unavailable'
      );
    });

    it('does not return a partial all-folder library when a later folder fails', async () => {
      mockStorageFrom.list
        .mockResolvedValueOnce({
          data: [
            {
              name: 'crm-file.jpg',
              id: 'crm/crm-file.jpg',
              created_at: '2026-10-01T12:00:00Z',
              metadata: { size: 100, mimetype: 'image/jpeg' },
            },
          ],
          error: null,
        })
        .mockResolvedValueOnce({
          data: null,
          error: { message: 'content unavailable' },
        });

      await expect(getCRMMediaFiles({ folder: 'all' })).rejects.toThrow(
        'Failed to list content media: content unavailable'
      );
    });

    it('fills in the defaults a storage row may be missing', async () => {
      // A row with no `metadata`, no `id` and no timestamps is what a file
      // uploaded outside the CRM looks like. Every field the library shows has
      // a fallback, and this is the test that says the fallbacks are the ones
      // that are used — a row missing `metadata` must not render `undefined`
      // bytes or a broken URL.
      mockStorageFrom.list.mockResolvedValueOnce({
        data: [{ name: 'bare-upload.jpg' }],
        error: null,
      });

      const res = await getCRMMediaFiles({ folder: 'crm' });
      expect(res.items).toHaveLength(1);
      const item = res.items[0];
      expect(item.size).toBe(0);
      expect(item.mimeType).toBe('image/jpeg');
      // No `created_at` and no `updated_at`: the library falls back to now.
      expect(item.createdAt).toBeTruthy();
      // No `id`: the object's path is the reference.
      expect(item.id).toBe('crm/bare-upload.jpg');
    });
  });

  describe('uploadCRMMedia', () => {
    it('rejects upload when no file is present', async () => {
      const fd = new FormData();
      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(false);
      expect(res.error).toBe('No file provided');
    });

    it('rejects SVG files to prevent stored XSS', async () => {
      const fd = new FormData();
      const svgFile = new File(['<svg><script>alert(1)</script></svg>'], 'vector.svg', {
        type: 'image/svg+xml',
      });
      fd.append('file', svgFile);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(false);
      expect(res.error).toContain('SVG is prohibited');
    });

    it('rejects files exceeding the 5MB ceiling', async () => {
      const fd = new FormData();
      const largeFile = new File([new Uint8Array(6 * 1024 * 1024)], 'giant.png', {
        type: 'image/png',
      });
      fd.append('file', largeFile);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(false);
      expect(res.error).toContain('5MB or smaller');
    });

    it('successfully uploads valid images under crm/ namespace', async () => {
      mockStorageFrom.upload.mockResolvedValueOnce({
        data: { path: 'crm/banner-abc.png' },
        error: null,
      });

      const fd = new FormData();
      const validPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'banner.png', {
        type: 'image/png',
      });
      fd.append('file', validPng);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(true);
      expect(res.data?.folder).toBe('crm');
      expect(res.data?.mimeType).toBe('image/png');
      expect(res.data?.path).toMatch(/^crm\/banner-[a-z0-9]+\.png$/);
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.upload',
          targetType: 'media_asset',
          targetId: expect.stringMatching(/^crm\/banner-[a-z0-9]+\.png$/),
          targetLabel: 'banner.png',
          outcome: 'success',
          actorUserId: 'admin-uuid-test',
          actorEmail: 'admin@indivisiblefairoaks.org',
          mfaLevel: 'aal2',
        })
      );
    });

    it('warns when an uploaded file could not be audited', async () => {
      recordAdminAudit.mockResolvedValueOnce({
        ok: false,
        error: 'audit log offline',
        queued: false,
      });
      mockStorageFrom.upload.mockResolvedValueOnce({
        data: { path: 'crm/banner-abc.png' },
        error: null,
      });

      const fd = new FormData();
      const validPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'banner.png', {
        type: 'image/png',
      });
      fd.append('file', validPng);

      const res = await uploadCRMMedia(fd);

      expect(res.success).toBe(true);
      expect(res.data?.path).toMatch(/^crm\/banner-[a-z0-9]+\.png$/);
      expect(res.warning).toBe(`The media file was uploaded, but ${CRM_AUDIT_LOST_DETAIL}`);
    });

    it('names a file whose name reduces to nothing', async () => {
      // A file called `.jpg` has an empty stem once the extension is removed,
      // and an empty name is not a name — so the fallback is `media`. The
      // extension itself is still taken from the file's *type*, not from the
      // name, which is why the path ends in `.jpg` and not in nothing.
      mockStorageFrom.upload.mockResolvedValueOnce({
        data: { path: 'crm/media-abc.jpg' },
        error: null,
      });

      const fd = new FormData();
      const nameless = new File([new Uint8Array([1, 2, 3])], '.jpg', {
        type: 'image/jpeg',
      });
      fd.append('file', nameless);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(true);
      expect(res.data?.path).toMatch(/^crm\/media-[a-z0-9]+\.jpg$/);
    });

    it('falls back to a generic message when the upload throws a non-Error', async () => {
      mockStorageFrom.upload.mockRejectedValueOnce('storage quota exceeded');

      const fd = new FormData();
      const validPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'banner.png', {
        type: 'image/png',
      });
      fd.append('file', validPng);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(false);
      expect(res.error).toBe('Failed to upload media');
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.upload',
          targetType: 'media_asset',
          outcome: 'failure',
          error: 'Failed to upload media',
        })
      );
    });

    it('surfaces the message when the upload throws an Error', async () => {
      // The other side of the same branch: a thrown `Error` carries a message
      // worth showing, and only a thrown *non-Error* has to be replaced with
      // a generic one.
      mockStorageFrom.upload.mockRejectedValueOnce(new Error('bucket is read-only'));

      const fd = new FormData();
      const validPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'banner.png', {
        type: 'image/png',
      });
      fd.append('file', validPng);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(false);
      expect(res.error).toBe('bucket is read-only');
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.upload',
          targetType: 'media_asset',
          outcome: 'failure',
          error: 'bucket is read-only',
        })
      );
    });

    it('reports an auth-layer failure instead of rejecting the action call', async () => {
      // requireCRMAdmin is the one call in upload that sits outside the storage
      // try/catch. If the session lookup itself fails, the composer still has
      // to receive an upload result it can show — an unhandled rejection from a
      // server action becomes a generic client error with no message.
      const { requireAdmin } = await import('@/lib/admin-auth');
      vi.mocked(requireAdmin).mockRejectedValueOnce(new Error('auth service unavailable'));

      const fd = new FormData();
      fd.append(
        'file',
        new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'banner.png', {
          type: 'image/png',
        })
      );

      const res = await uploadCRMMedia(fd);

      expect(res).toEqual({ success: false, error: 'auth service unavailable' });
      expect(mockStorageFrom.upload).not.toHaveBeenCalled();
    });

    it('surfaces the storage error message when the upload is rejected', async () => {
      mockStorageFrom.upload.mockResolvedValueOnce({
        data: null,
        error: { message: 'bucket quota exceeded' },
      });

      const fd = new FormData();
      const validPng = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'banner.png', {
        type: 'image/png',
      });
      fd.append('file', validPng);

      const res = await uploadCRMMedia(fd);
      expect(res.success).toBe(false);
      expect(res.error).toBe('bucket quota exceeded');
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.upload',
          targetType: 'media_asset',
          outcome: 'failure',
          error: 'bucket quota exceeded',
        })
      );
    });
  });

  describe('deleteCRMMedia', () => {
    /**
     * The namespace guard used to be `crm/` only, which refused every delete
     * the media library made possible: the dialog the visual editor and the
     * content editor both open defaults to `content/`, so its delete button
     * answered "not allowed" for a file the same dialog had just uploaded. A
     * guard that refuses its own uploads protects nothing, so the guard is now
     * "one of the three folders, with the right reference check for that
     * folder".
     */
    it('refuses a namespace that is not a media folder', async () => {
      const res = await deleteCRMMedia('secret/crucial-page.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('restricted to the crm, content, gallery media folders');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetType: 'media_asset',
          targetId: 'secret/crucial-page.jpg',
          targetLabel: 'crucial-page.jpg',
          outcome: 'denied',
        })
      );
    });

    it('refuses path traversal attempts', async () => {
      const res = await deleteCRMMedia('crm/../sensitive.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('restricted to the crm, content, gallery media folders');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
    });

    it('removes a content/ asset no page or revision references', async () => {
      mockAdminClient.from.mockImplementation(() => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
          eq: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));
      mockStorageFrom.remove.mockResolvedValueOnce({
        data: [{ name: 'content/crucial-page.jpg' }],
        error: null,
      });

      const res = await deleteCRMMedia('content/crucial-page.jpg');
      expect(res.success).toBe(true);
      expect(mockStorageFrom.remove).toHaveBeenCalledWith(['content/crucial-page.jpg']);
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetType: 'media_asset',
          targetId: 'content/crucial-page.jpg',
          targetLabel: 'crucial-page.jpg',
          outcome: 'success',
          after: { deleted: true, folder: 'content' },
        })
      );
    });

    it('refuses a content/ asset a live page still references', async () => {
      mockAdminClient.from.mockImplementation(() => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [{ id: 7 }], error: null }),
          })),
          eq: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));

      const res = await deleteCRMMedia('content/crucial-page.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('still used by a page or one of its revisions');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetType: 'media_asset',
          outcome: 'denied',
          error: expect.stringContaining('still used by a page or one of its revisions'),
        })
      );
    });

    it('fails safely when a content reference check errors', async () => {
      mockAdminClient.from.mockImplementation((table: string) => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi
              .fn()
              .mockResolvedValue(
                table === 'content'
                  ? { data: null, error: { message: 'db down' } }
                  : { data: [], error: null }
              ),
          })),
          eq: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));

      const res = await deleteCRMMedia('content/crucial-page.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Could not verify');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetType: 'media_asset',
          outcome: 'failure',
          error: expect.stringContaining('Could not verify'),
        })
      );
    });

    it('refuses a gallery/ asset a page still references', async () => {
      mockAdminClient.from.mockImplementation((table: string) => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi
              .fn()
              .mockResolvedValue(
                table === 'content' ? { data: [{ id: 7 }], error: null } : { data: [], error: null }
              ),
          })),
          eq: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));

      const res = await deleteCRMMedia('gallery/photo.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('still used by a page');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
    });

    it('refuses a content/ asset only a saved broadcast references', async () => {
      // Nothing in the page tables names this file, but a broadcast body does.
      // Deleting it would break a message that was already sent and is the
      // reason the broadcast table is consulted for content/ at all.
      mockAdminClient.from.mockImplementation((table: string) => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi
              .fn()
              .mockResolvedValue(
                table === 'crm_broadcasts'
                  ? { data: [{ id: 'b1' }], error: null }
                  : { data: [], error: null }
              ),
          })),
          eq: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));

      const res = await deleteCRMMedia('content/sent-broadcast.jpg');

      expect(res).toEqual({
        success: false,
        error: 'This image is still used in a saved broadcast and cannot be deleted yet.',
      });
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetId: 'content/sent-broadcast.jpg',
          outcome: 'denied',
          error: expect.stringContaining('saved broadcast'),
        })
      );
    });

    it('audits a delete whose reference check throws', async () => {
      // A thrown client error is not a refusal the caller can see, so the
      // attempt still has to reach the audit log with the path it was for.
      mockAdminClient.from.mockImplementation(() => {
        throw new Error('database unavailable');
      });

      const res = await deleteCRMMedia('crm/stranded.jpg');

      expect(res).toEqual({ success: false, error: 'database unavailable' });
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetId: 'crm/stranded.jpg',
          targetLabel: 'stranded.jpg',
          outcome: 'failure',
          error: 'database unavailable',
        })
      );
    });

    it('removes allowed crm/ assets no broadcast references', async () => {
      // `mediaReferenceReason` checks broadcasts + content + revisions for a
      // `crm/` path, so all three reads resolve empty here.
      mockAdminClient.from.mockImplementation(() => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));
      mockStorageFrom.remove.mockResolvedValueOnce({
        data: [{ name: 'crm/test.jpg' }],
        error: null,
      });

      const res = await deleteCRMMedia('crm/test.jpg');
      expect(res.success).toBe(true);
      expect(mockStorageFrom.remove).toHaveBeenCalledWith(['crm/test.jpg']);
    });

    it('warns when a deleted file could not be audited', async () => {
      recordAdminAudit.mockResolvedValueOnce({
        ok: false,
        error: 'audit log offline',
        queued: false,
      });
      // `mediaReferenceReason` checks broadcasts + content + revisions for a
      // `crm/` path, so all three reads resolve empty here.
      mockAdminClient.from.mockImplementation(() => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));
      mockStorageFrom.remove.mockResolvedValueOnce({
        data: [{ name: 'crm/test.jpg' }],
        error: null,
      });

      const res = await deleteCRMMedia('crm/test.jpg');

      expect(res.success).toBe(true);
      expect(res.warning).toBe(`The media file was deleted, but ${CRM_AUDIT_LOST_DETAIL}`);
    });

    it('surfaces the storage error message when the removal itself fails', async () => {
      mockAdminClient.from.mockImplementation(() => ({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      }));
      mockStorageFrom.remove.mockResolvedValueOnce({
        data: null,
        error: { message: 'storage backend unreachable' },
      });

      const res = await deleteCRMMedia('crm/test.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toBe('storage backend unreachable');
      expect(recordAdminAudit).toHaveBeenCalledWith(
        mockAdminClient,
        expect.objectContaining({
          action: 'media.delete',
          targetType: 'media_asset',
          outcome: 'failure',
          error: 'storage backend unreachable',
        })
      );
    });

    it('refuses deletion while a saved broadcast references the image', async () => {
      mockAdminClient.from.mockReturnValueOnce({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [{ id: 'broadcast-1' }], error: null }),
          })),
        })),
      });

      const res = await deleteCRMMedia('crm/rally-banner.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('still used in a saved broadcast');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
    });

    it('fails safely when the reference check itself errors', async () => {
      mockAdminClient.from.mockReturnValueOnce({
        select: vi.fn(() => ({
          like: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: null, error: new Error('db down') }),
          })),
        })),
      });

      const res = await deleteCRMMedia('crm/rally-banner.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toContain('Could not verify');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
    });

    it('returns an error when requireAdmin throws', async () => {
      const { requireAdmin } = await import('@/lib/admin-auth');
      vi.mocked(requireAdmin).mockRejectedValueOnce(new Error('auth failed'));

      const res = await deleteCRMMedia('crm/test.jpg');
      expect(res.success).toBe(false);
      expect(res.error).toBe('auth failed');
      expect(mockStorageFrom.remove).not.toHaveBeenCalled();
      expect(recordAdminAudit).not.toHaveBeenCalled();
    });
  });

  describe('getCRMEdgeFunctionHealth', () => {
    it('returns backend, storage, and edge function status', async () => {
      mockAdminClient.from.mockReturnValueOnce({
        select: vi.fn(() => ({
          limit: vi.fn().mockResolvedValue({ error: null, data: [{ id: '1' }] }),
        })),
      });

      mockStorageFrom.list.mockResolvedValueOnce({
        data: [],
        error: null,
      });

      const status = await getCRMEdgeFunctionHealth();
      expect(status.database).toBe(true);
      expect(status.storage).toBe(true);
      expect(typeof status.edgeFunction).toBe('boolean');
    });

    it('falls back to a generic message when requireAdmin throws a non-Error', async () => {
      const { requireAdmin } = await import('@/lib/admin-auth');
      vi.mocked(requireAdmin).mockRejectedValueOnce('admin probe exploded');

      const status = await getCRMEdgeFunctionHealth();
      expect(status.database).toBe(false);
      expect(status.storage).toBe(false);
      expect(status.error).toBe('Failed to query CRM health');
    });

    it('surfaces the message when requireAdmin throws an Error', async () => {
      // The other side of the same branch: a thrown `Error` carries a message
      // worth showing, and only a thrown *non-Error* has to be replaced.
      const { requireAdmin } = await import('@/lib/admin-auth');
      vi.mocked(requireAdmin).mockRejectedValueOnce(new Error('admin session expired'));

      const status = await getCRMEdgeFunctionHealth();
      expect(status.database).toBe(false);
      expect(status.error).toBe('admin session expired');
    });

    describe('with CRM_BROADCAST_FUNCTION_URL set', () => {
      const originalUrl = env.CRM_BROADCAST_FUNCTION_URL;

      beforeEach(() => {
        env.CRM_BROADCAST_FUNCTION_URL = 'https://test-function.supabase.co';
      });

      afterEach(() => {
        if (originalUrl === undefined) {
          env.CRM_BROADCAST_FUNCTION_URL = undefined;
        } else {
          env.CRM_BROADCAST_FUNCTION_URL = originalUrl;
        }
        vi.unstubAllGlobals();
      });

      it('probes the edge function and reports ready', async () => {
        mockAdminClient.from.mockReturnValueOnce({
          select: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ error: null, data: [{ id: '1' }] }),
          })),
        });
        mockStorageFrom.list.mockResolvedValueOnce({ data: [], error: null });

        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ ready: true, missing: [] }),
          })
        );

        const status = await getCRMEdgeFunctionHealth();
        expect(status.edgeFunction).toBe(true);
        expect(status.edgeFunctionDetails?.ready).toBe(true);
        expect(status.edgeFunctionDetails?.endpoint).toBe('https://test-function.supabase.co');
      });

      it('reports HTTP error when the probe returns non-ok', async () => {
        mockAdminClient.from.mockReturnValueOnce({
          select: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ error: null, data: [{ id: '1' }] }),
          })),
        });
        mockStorageFrom.list.mockResolvedValueOnce({ data: [], error: null });

        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue({
            ok: false,
            status: 503,
          })
        );

        const status = await getCRMEdgeFunctionHealth();
        expect(status.edgeFunction).toBe(false);
        expect(status.edgeFunctionDetails?.ready).toBe(false);
        expect(status.edgeFunctionDetails?.missing).toContain('HTTP_503');
      });

      it('treats a probe body with neither `ready` nor `ok` as ready', async () => {
        // `body.ready ?? body.ok ?? true`: a probe that answers with a body it
        // does not recognise is not a failure. The default is the optimistic
        // one, and this is the test that says so — a probe that answered
        // `false` for a body it did not understand would report every
        // deployment as broken.
        mockAdminClient.from.mockReturnValueOnce({
          select: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ error: null, data: [{ id: '1' }] }),
          })),
        });
        mockStorageFrom.list.mockResolvedValueOnce({ data: [], error: null });

        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ status: 'unknown-shape' }),
          })
        );

        const status = await getCRMEdgeFunctionHealth();
        expect(status.edgeFunction).toBe(true);
      });

      it('reports unreachable when the probe throws', async () => {
        mockAdminClient.from.mockReturnValueOnce({
          select: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ error: null, data: [{ id: '1' }] }),
          })),
        });
        mockStorageFrom.list.mockResolvedValueOnce({ data: [], error: null });

        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

        const status = await getCRMEdgeFunctionHealth();
        expect(status.edgeFunction).toBe(false);
        expect(status.edgeFunctionDetails?.ready).toBe(false);
        expect(status.edgeFunctionDetails?.missing).toContain('UNREACHABLE_OR_TIMEOUT');
      });
    });
  });
});
