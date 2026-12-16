// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newsletterRowFromRecord } from '@/components/newsletters/newsletter-records';
import {
  type NewsletterCollection,
  type NewsletterCollectionOptions,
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

let collection: NewsletterCollection<NewsletterRow>;

function Harness({ options }: { options: NewsletterCollectionOptions<NewsletterRow> }) {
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
    overrides: Partial<NewsletterCollectionOptions<NewsletterRow>> = {}
  ): Promise<NewsletterCollectionOptions<NewsletterRow>> {
    const options: NewsletterCollectionOptions<NewsletterRow> = {
      initialRows: rows,
      rowFromRecord: newsletterRowFromRecord,
      deletedMessage: (title) => `Deleted ${title}`,
      deleteFailedMessage: 'Delete failed',
      deleteRejectedMessage: (error) =>
        error instanceof Error ? error.message : 'Delete rejected',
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
    await mount({ onSaved, savedMessage });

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
