// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createPublicClient = vi.hoisted(() => vi.fn());
const cacheLife = vi.hoisted(() => vi.fn());
const cacheTag = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase-server', () => ({ createPublicClient }));
vi.mock('next/cache', () => ({ cacheLife, cacheTag }));

const { getNewsletterBySlug, getNewsletters } = await import('@/lib/queries/civic');

function mockNewsletters(
  result: { data: unknown; error?: unknown },
  options: { throw?: Error; reject?: Error } = {}
) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'or']) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    });
  }
  builder.order = vi.fn((...args: unknown[]) => {
    calls.push(['order', ...args]);
    return options.reject ? Promise.reject(options.reject) : Promise.resolve(result);
  });
  builder.maybeSingle = vi.fn(async () => {
    if (options.reject) throw options.reject;
    return result;
  });
  const from = vi.fn(() => {
    if (options.throw) throw options.throw;
    return builder;
  });
  createPublicClient.mockReturnValue({ from });
  return { calls, from };
}

const FULL_TOPICS = ['Elections', 'Community'];
const BASE_ROW = {
  slug: 'bulletin',
  title: 'Bulletin',
  date_label: 'October 2026',
  description: 'Summary',
  sort_order: 10,
  published_at: null,
};

const ROW_CASES = [
  {
    name: 'full values and an unrelated column',
    row: {
      ...BASE_ROW,
      slug: 'full',
      body: '<p>Hello</p><script>alert(1)</script>',
      pdf_url: '  https://example.test/full.pdf  ',
      archive_url: 'https://example.test/full',
      topics: FULL_TOPICS,
      extra: 'kept',
    },
    expected: {
      ...BASE_ROW,
      slug: 'full',
      body: '<p>Hello</p><script>alert(1)</script>',
      pdf_url: '  https://example.test/full.pdf  ',
      archive_url: 'https://example.test/full',
      topics: FULL_TOPICS,
      extra: 'kept',
    },
  },
  {
    name: 'missing reader fields',
    row: { ...BASE_ROW, slug: 'legacy' },
    expected: {
      ...BASE_ROW,
      slug: 'legacy',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
    },
  },
  {
    name: 'blank and non-string fields',
    row: {
      ...BASE_ROW,
      slug: 'blank',
      body: null,
      pdf_url: '   ',
      archive_url: '',
      topics: null,
    },
    expected: {
      ...BASE_ROW,
      slug: 'blank',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
    },
  },
  {
    name: 'PDF only with non-string body and topics',
    row: {
      ...BASE_ROW,
      slug: 'pdf-only',
      body: 42,
      pdf_url: 'https://example.test/only.pdf',
      archive_url: '   ',
      topics: 'not-an-array',
    },
    expected: {
      ...BASE_ROW,
      slug: 'pdf-only',
      body: '',
      pdf_url: 'https://example.test/only.pdf',
      archive_url: null,
      topics: [],
    },
  },
  {
    name: 'archive only with a padded body',
    row: {
      ...BASE_ROW,
      slug: 'archive-only',
      body: '  ',
      pdf_url: null,
      archive_url: '  https://example.test/archive  ',
      topics: [],
    },
    expected: {
      ...BASE_ROW,
      slug: 'archive-only',
      body: '  ',
      pdf_url: null,
      archive_url: '  https://example.test/archive  ',
      topics: [],
    },
  },
];

describe('public newsletter queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getNewsletters normalizes each row branch and keeps raw bodies', async () => {
    const { calls, from } = mockNewsletters({
      data: ROW_CASES.map((item) => item.row),
      error: null,
    });

    const result = await getNewsletters();

    expect(result).toEqual(ROW_CASES.map((item) => item.expected));
    expect(result[0].body).toContain('<script>');
    expect(result[0].topics).toBe(FULL_TOPICS);
    expect(from).toHaveBeenCalledWith('newsletters');
    expect(calls).toContainEqual(['select', '*']);
    expect(calls).toContainEqual([
      'or',
      expect.stringMatching(/^published_at\.is\.null,published_at\.lte\./),
    ]);
    expect(calls).toContainEqual(['order', 'sort_order', { ascending: true }]);
    expect(cacheLife).toHaveBeenCalledWith('hours');
    expect(cacheTag).toHaveBeenCalledWith('newsletters');
  });

  it('getNewsletters returns [] for missing/error results, throws and rejections', async () => {
    mockNewsletters({ data: null, error: { message: 'lookup failed' } });
    expect(await getNewsletters()).toEqual([]);

    mockNewsletters({ data: undefined, error: null });
    expect(await getNewsletters()).toEqual([]);

    mockNewsletters({ data: null }, { throw: new Error('sync down') });
    expect(await getNewsletters()).toEqual([]);

    mockNewsletters({ data: null }, { reject: new Error('rejected down') });
    expect(await getNewsletters()).toEqual([]);
  });

  it('getNewsletterBySlug normalizes every row branch and wires the slug filter', async () => {
    for (const { name, row, expected } of ROW_CASES) {
      const { calls, from } = mockNewsletters({ data: row, error: null });

      expect(await getNewsletterBySlug(row.slug), name).toEqual(expected);
      expect(from, name).toHaveBeenCalledWith('newsletters');
      expect(calls, name).toContainEqual(['eq', 'slug', row.slug]);
      expect(calls, name).toContainEqual([
        'or',
        expect.stringMatching(/^published_at\.is\.null,published_at\.lte\./),
      ]);
    }
    expect(cacheLife).toHaveBeenCalledWith('hours');
    expect(cacheTag).toHaveBeenCalledWith('newsletters');
  });

  it('getNewsletterBySlug returns null for absent rows, throws and rejections', async () => {
    mockNewsletters({ data: null, error: { message: 'lookup failed' } });
    expect(await getNewsletterBySlug('missing')).toBeNull();

    mockNewsletters({ data: undefined, error: null });
    expect(await getNewsletterBySlug('missing')).toBeNull();

    mockNewsletters({ data: null }, { throw: new Error('sync down') });
    expect(await getNewsletterBySlug('missing')).toBeNull();

    mockNewsletters({ data: null }, { reject: new Error('rejected down') });
    expect(await getNewsletterBySlug('missing')).toBeNull();
  });
});
