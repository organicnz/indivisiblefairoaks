// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type NewsletterCollection,
  type NewsletterCollectionCopy,
  type NewsletterCollectionOptions,
  type NewsletterCollectionSurface,
  useNewsletterCollection,
} from '@/components/newsletters/useNewsletterCollection';
import { type CivicNewsletterRecord, deleteCivicNewsletter } from '@/lib/actions/civic';
import type { NewsletterRow } from '@/lib/queries/civic';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/lib/actions/civic', () => ({
  deleteCivicNewsletter: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const rows: NewsletterRow[] = [
  {
    slug: 'bravo-bulletin',
    title: 'Bravo Bulletin',
    date_label: 'June 2026',
    description: 'Bravo organizing update.',
    topics: ['Choir Actions'],
    sort_order: 20,
    published_at: null,
  },
  {
    slug: 'alpha-bulletin',
    title: 'Alpha Bulletin',
    date_label: 'May 2026',
    description: 'Alpha organizing update.',
    topics: ['Elections'],
    sort_order: 10,
    published_at: null,
  },
];

const testCopy: NewsletterCollectionCopy = {
  deletedMessage: (title) => `Deleted ${title}`,
  deleteFailedMessage: 'Delete failed',
  deleteRejectedMessage: (error) => (error instanceof Error ? error.message : 'Delete rejected'),
};

type TestSurface = NewsletterCollectionSurface;

let collection: NewsletterCollection<TestSurface>;

function Harness({ options }: { options: NewsletterCollectionOptions<TestSurface> }) {
  collection = useNewsletterCollection(options);
  return <span data-testid="slugs">{collection.newsletters.map((row) => row.slug).join(',')}</span>;
}

describe('useNewsletterCollection', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.mocked(deleteCivicNewsletter).mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  async function mount(
    overrides: Partial<NewsletterCollectionOptions<TestSurface>> = {}
  ): Promise<NewsletterCollectionOptions<TestSurface>> {
    const options: NewsletterCollectionOptions<TestSurface> = {
      initialRows: rows,
      surface: 'archive',
      copy: testCopy,
      ...overrides,
    };
    await act(async () => {
      root.render(<Harness options={options} />);
    });
    return options;
  }

  it('keeps archive order on mount and after a replacement load', async () => {
    await mount();
    expect(collection.newsletters.map((row) => row.slug)).toEqual([
      'alpha-bulletin',
      'bravo-bulletin',
    ]);

    const replacement: NewsletterRow[] = [
      rows[0],
      { ...rows[0], slug: 'zulu-bulletin', title: 'Zulu Bulletin', sort_order: 1 },
    ];
    await act(async () => {
      collection.replaceNewsletters(replacement);
    });

    expect(collection.newsletters.map((row) => row.slug)).toEqual([
      'zulu-bulletin',
      'bravo-bulletin',
    ]);
  });

  it('merges a saved record through the row boundary, removing a stale renamed slug', async () => {
    const onSaved = vi.fn();
    const savedMessage = vi.fn((record: CivicNewsletterRecord) => `Saved ${record.title}`);
    await mount({ onSaved, copy: { ...testCopy, savedMessage } });

    const saved: CivicNewsletterRecord = {
      slug: 'alpha-renamed',
      title: 'Alpha Renamed',
      date_label: 'May 2026',
      description: 'Alpha organizing update.',
      topics: ['Elections'],
      sort_order: 15,
      published_at: null,
    };
    await act(async () => {
      collection.applySavedNewsletter(saved, 'alpha-bulletin');
    });

    expect(collection.newsletters.map((row) => row.slug)).toEqual([
      'alpha-renamed',
      'bravo-bulletin',
    ]);
    expect(collection.newsletters.find((row) => row.slug === 'alpha-renamed')).toMatchObject({
      title: 'Alpha Renamed',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: ['Elections'],
    });
    expect(savedMessage).toHaveBeenCalledWith(saved);
    expect(toast.success).toHaveBeenCalledWith('Saved Alpha Renamed');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('does not add a save toast when the editor already reports the save', async () => {
    const onSaved = vi.fn();
    await mount({ onSaved });

    const saved: CivicNewsletterRecord = {
      ...rows[0],
      title: 'Bravo Bulletin Updated',
    };
    await act(async () => {
      collection.applySavedNewsletter(saved, 'bravo-bulletin');
    });

    expect(collection.newsletters.find((row) => row.slug === 'bravo-bulletin')?.title).toBe(
      'Bravo Bulletin Updated'
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('keeps admin records as rows through the shared identity projection', async () => {
    const adminRecord = {
      ...rows[0],
      body: '',
      pdf_url: null,
      archive_url: null,
      created_at: '2026-06-01T00:00:00.000Z',
    } as CivicNewsletterRecord;
    await mount({ initialRows: [adminRecord], surface: 'admin' });

    const saved: CivicNewsletterRecord = { ...adminRecord, title: 'Admin Updated' };
    await act(async () => {
      collection.applySavedNewsletter(saved, adminRecord.slug);
    });

    expect(collection.newsletters.find((row) => row.slug === saved.slug)).toBe(saved);
  });

  it('routes delete through injected effects without using the default action or toast', async () => {
    const deleteNewsletter = vi.fn().mockResolvedValue({ success: true });
    const notify = { success: vi.fn(), error: vi.fn() };
    const onDeleted = vi.fn();
    await mount({ effects: { deleteNewsletter, notify }, onDeleted });

    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });

    expect(deleteNewsletter).toHaveBeenCalledWith('alpha-bulletin');
    expect(notify.success).toHaveBeenCalledWith('Deleted Alpha Bulletin');
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(deleteCivicNewsletter).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('routes delete failures through injected effects without removing the row', async () => {
    const deleteNewsletter = vi.fn().mockResolvedValue({ success: false, error: 'Row locked' });
    const notify = { success: vi.fn(), error: vi.fn() };
    const onDeleted = vi.fn();
    await mount({ effects: { deleteNewsletter, notify }, onDeleted });

    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });

    expect(notify.error).toHaveBeenCalledWith('Row locked');
    expect(notify.success).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(collection.newsletters.map((row) => row.slug)).toContain('alpha-bulletin');
    expect(deleteCivicNewsletter).not.toHaveBeenCalled();
  });

  it('routes rejected deletes through injected effects with the rejection copy', async () => {
    const deleteNewsletter = vi.fn().mockRejectedValue(new Error('network down'));
    const notify = { success: vi.fn(), error: vi.fn() };
    await mount({
      effects: { deleteNewsletter, notify },
      copy: { ...testCopy, deleteRejectedMessage: () => 'Injected rejection' },
    });

    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });

    expect(notify.error).toHaveBeenCalledWith('Injected rejection');
    expect(notify.success).not.toHaveBeenCalled();
    expect(collection.newsletters.map((row) => row.slug)).toContain('alpha-bulletin');
    expect(deleteCivicNewsletter).not.toHaveBeenCalled();
  });

  it('uses the shared archive copy profile when no copy override is given', async () => {
    vi.mocked(deleteCivicNewsletter).mockResolvedValue({ success: true });
    await mount({ copy: undefined });

    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });

    expect(toast.success).toHaveBeenCalledWith('Bulletin "Alpha Bulletin" deleted');
  });

  it('removes a deleted row, reports its title and calls the delete callback', async () => {
    const onDeleted = vi.fn();
    vi.mocked(deleteCivicNewsletter).mockResolvedValue({ success: true });
    await mount({ onDeleted });

    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });

    expect(deleteCivicNewsletter).toHaveBeenCalledWith('alpha-bulletin');
    expect(collection.newsletters.map((row) => row.slug)).toEqual(['bravo-bulletin']);
    expect(toast.success).toHaveBeenCalledWith('Deleted Alpha Bulletin');
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('keeps the row and reports action failures and rejected deletes', async () => {
    const onDeleted = vi.fn();
    await mount({ onDeleted });

    vi.mocked(deleteCivicNewsletter).mockResolvedValue({ success: false, error: 'Row locked' });
    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });
    expect(toast.error).toHaveBeenCalledWith('Row locked');
    expect(collection.newsletters).toHaveLength(2);
    expect(onDeleted).not.toHaveBeenCalled();

    vi.mocked(toast.error).mockClear();
    vi.mocked(deleteCivicNewsletter).mockResolvedValue({ success: false, error: '' });
    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });
    expect(toast.error).toHaveBeenCalledWith('Delete failed');
    expect(collection.newsletters).toHaveLength(2);

    vi.mocked(toast.error).mockClear();
    vi.mocked(deleteCivicNewsletter).mockRejectedValueOnce(new Error('network down'));
    await act(async () => {
      await collection.deleteNewsletter('alpha-bulletin', 'Alpha Bulletin');
    });
    expect(toast.error).toHaveBeenCalledWith('network down');
    expect(collection.newsletters).toHaveLength(2);
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
