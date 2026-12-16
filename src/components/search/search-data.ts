import { formatNewsDate } from '@/lib/news-date';

export const POPULAR_LINKS = [
  { href: '/events', label: 'Upcoming events' },
  { href: '/voter-info', label: 'Voter information' },
  { href: '/newsletters', label: 'Newsletters' },
  { href: '/gallery', label: 'Community gallery' },
] as const;

export function resultDate(value: string | null): string | null {
  return formatNewsDate(value, 'short');
}
