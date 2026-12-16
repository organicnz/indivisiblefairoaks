// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ADMIN_NEWSLETTER_COLLECTION_COPY,
  ARCHIVE_NEWSLETTER_COLLECTION_COPY,
  newsletterCollectionCopy,
  newsletterCollectionViewState,
  newsletterDeleteOutcome,
  newsletterDeleteRejectedOutcome,
  projectNewsletterCollectionRow,
} from '@/components/newsletters/newsletter-collection';
import {
  newsletterRecordFromRow,
  newsletterRowFromRecord,
} from '@/components/newsletters/newsletter-records';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import type { NewsletterRow } from '@/lib/queries/civic';

const row: NewsletterRow = {
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: '<p>The full summer issue.</p>',
  pdf_url: 'https://example.org/summer.pdf',
  archive_url: 'https://example.org/archive/summer',
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00.000Z',
};

const record: CivicNewsletterRecord = {
  ...row,
  body: '<p>The full summer issue.</p>',
  pdf_url: 'https://example.org/summer.pdf',
  archive_url: 'https://example.org/archive/summer',
  created_at: '2026-06-01T00:00:00.000Z',
};

describe('newsletter collection row projection', () => {
  it('keeps the admin record as the exact same row object', () => {
    const sparse = {
      ...record,
      body: undefined,
      pdf_url: undefined,
      archive_url: undefined,
    } as CivicNewsletterRecord;

    const projected = projectNewsletterCollectionRow(sparse, 'admin');
    expect(projected).toBe(sparse);
    expect(projected).toMatchObject({ created_at: '2026-06-01T00:00:00.000Z' });
    expect((projected as CivicNewsletterRecord).body).toBeUndefined();
  });

  it('normalizes the archive projection through the shared record boundary', () => {
    const sparse = {
      ...record,
      body: undefined,
      pdf_url: undefined,
      archive_url: undefined,
      topics: undefined,
      sort_order: undefined,
      published_at: null,
    } as unknown as CivicNewsletterRecord;

    const projected = projectNewsletterCollectionRow(sparse, 'archive');
    expect(projected).toEqual(newsletterRowFromRecord(sparse));
    expect(projected).not.toBe(sparse);
    expect(projected).toMatchObject({
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 10,
      published_at: null,
    });
  });

  it('round-trips a public row through the editor record and back without losing fields', () => {
    expect(projectNewsletterCollectionRow(newsletterRecordFromRow(row), 'archive')).toEqual(row);
  });
});

describe('newsletter collection copy profiles', () => {
  it('selects the shared archive and admin profiles by surface', () => {
    expect(newsletterCollectionCopy('archive')).toBe(ARCHIVE_NEWSLETTER_COLLECTION_COPY);
    expect(newsletterCollectionCopy('admin')).toBe(ADMIN_NEWSLETTER_COLLECTION_COPY);
  });

  it('keeps the archive toast wording exact', () => {
    expect(ARCHIVE_NEWSLETTER_COLLECTION_COPY.savedMessage?.(record)).toBe(
      'Bulletin "Summer Bulletin" saved successfully'
    );
    expect(ARCHIVE_NEWSLETTER_COLLECTION_COPY.deletedMessage('Summer Bulletin')).toBe(
      'Bulletin "Summer Bulletin" deleted'
    );
    expect(ARCHIVE_NEWSLETTER_COLLECTION_COPY.deleteFailedMessage).toBe(
      'Failed to delete bulletin'
    );
    expect(
      ARCHIVE_NEWSLETTER_COLLECTION_COPY.deleteRejectedMessage(new Error('network down'))
    ).toBe('Failed to delete bulletin');
  });

  it('keeps the admin toast wording exact and leaves save toasts to the editor', () => {
    expect(ADMIN_NEWSLETTER_COLLECTION_COPY.savedMessage).toBeUndefined();
    expect(ADMIN_NEWSLETTER_COLLECTION_COPY.deletedMessage('Summer Bulletin')).toBe(
      'Bulletin deleted'
    );
    expect(ADMIN_NEWSLETTER_COLLECTION_COPY.deleteFailedMessage).toBe('Failed to delete bulletin');
    expect(ADMIN_NEWSLETTER_COLLECTION_COPY.deleteRejectedMessage(new Error('network down'))).toBe(
      'network down'
    );
    expect(ADMIN_NEWSLETTER_COLLECTION_COPY.deleteRejectedMessage('offline')).toBe(
      'Error deleting bulletin'
    );
  });
});

describe('newsletter delete outcome mapping', () => {
  it('returns the success message for a successful action result', () => {
    expect(
      newsletterDeleteOutcome({
        result: { success: true },
        title: 'Summer Bulletin',
        copy: ARCHIVE_NEWSLETTER_COLLECTION_COPY,
      })
    ).toEqual({
      removed: true,
      message: 'Bulletin "Summer Bulletin" deleted',
    });
  });

  it('uses the action error or the copy fallback for a failed delete', () => {
    expect(
      newsletterDeleteOutcome({
        result: { success: false, error: 'Row locked' },
        title: 'Summer Bulletin',
        copy: ARCHIVE_NEWSLETTER_COLLECTION_COPY,
      })
    ).toEqual({ removed: false, reason: 'failed', message: 'Row locked' });

    expect(
      newsletterDeleteOutcome({
        result: { success: false, error: '' },
        title: 'Summer Bulletin',
        copy: ARCHIVE_NEWSLETTER_COLLECTION_COPY,
      })
    ).toEqual({
      removed: false,
      reason: 'failed',
      message: 'Failed to delete bulletin',
    });
  });

  it('maps a rejected action through the surface rejection copy', () => {
    expect(
      newsletterDeleteRejectedOutcome({
        error: new Error('network down'),
        copy: ADMIN_NEWSLETTER_COLLECTION_COPY,
      })
    ).toEqual({ removed: false, reason: 'rejected', message: 'network down' });
    expect(
      newsletterDeleteRejectedOutcome({
        error: 'offline',
        copy: ADMIN_NEWSLETTER_COLLECTION_COPY,
      })
    ).toEqual({ removed: false, reason: 'rejected', message: 'Error deleting bulletin' });
  });
});

describe('newsletterCollectionViewState', () => {
  it('keeps the archive empty state ahead of an active filter', () => {
    expect(
      newsletterCollectionViewState({
        surface: 'archive',
        totalCount: 0,
        visibleCount: 0,
        filtering: true,
      })
    ).toBe('archive');
    expect(
      newsletterCollectionViewState({
        surface: 'archive',
        totalCount: 2,
        visibleCount: 0,
      })
    ).toBe('filtered');
    expect(
      newsletterCollectionViewState({
        surface: 'archive',
        totalCount: 2,
        visibleCount: 1,
      })
    ).toBe('ready');
  });

  it('keeps the admin loading and filtered-empty precedence', () => {
    expect(
      newsletterCollectionViewState({
        surface: 'admin',
        loading: true,
        totalCount: 0,
        visibleCount: 0,
      })
    ).toBe('loading');
    expect(
      newsletterCollectionViewState({
        surface: 'admin',
        visibleCount: 0,
        filtering: true,
      })
    ).toBe('filtered');
    expect(
      newsletterCollectionViewState({
        surface: 'admin',
        visibleCount: 0,
      })
    ).toBe('archive');
    expect(
      newsletterCollectionViewState({
        surface: 'admin',
        visibleCount: 1,
        filtering: true,
      })
    ).toBe('ready');
  });
});
