import type { NewsletterRow } from '@/lib/queries/civic';
import type { PublishedPostSummary } from '@/lib/queries/content';

export const CARD_POST: PublishedPostSummary = {
  id: 101,
  title: 'Why Fair Oaks Needs Strong Public Schools',
  slug: 'fair-oaks-public-schools',
  excerpt: 'A deep look at local school board policies and community funding.',
  featured_image: null,
  published_at: '2026-10-10T12:00:00Z',
  created_at: '2026-10-09T10:00:00Z',
};

export const CARD_BULLETIN: NewsletterRow = {
  slug: 'test-bulletin',
  title: 'Test Bulletin',
  date_label: 'July 2026',
  description: 'A short bulletin summary.',
  body: '<p>The complete bulletin.</p>',
  pdf_url: null,
  archive_url: null,
  topics: [],
  sort_order: 0,
  published_at: '2026-07-01T00:00:00Z',
};
