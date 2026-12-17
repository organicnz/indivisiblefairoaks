// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterBroadcastAudienceCard } from '@/components/admin/news/NewsletterBroadcastAudienceCard';
import { NewsletterBroadcastSentPanel } from '@/components/admin/news/NewsletterBroadcastSentPanel';
import {
  type NewsletterBroadcastDialogState,
  useNewsletterBroadcastDialog,
} from '@/components/admin/news/useNewsletterBroadcastDialog';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import type { NewsletterBroadcastResult } from '@/lib/actions/civic-newsletter-broadcast';

const getAudience = vi.hoisted(() => vi.fn());
const sendBroadcast = vi.hoisted(() => vi.fn());
const checkContentLinks = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({
  getCivicNewsletterAudience: getAudience,
  sendCivicNewsletterBroadcast: sendBroadcast,
}));
vi.mock('@/lib/actions/content-links', () => ({ checkContentLinks }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const newsletter = (over: Partial<CivicNewsletterRecord> = {}): CivicNewsletterRecord => ({
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: '<p>Read the plan.</p>',
  pdf_url: null,
  archive_url: null,
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00Z',
  ...over,
});

describe('NewsletterBroadcastDialog extracted parts', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    getAudience.mockReset();
    getAudience.mockResolvedValue({ count: 12, excludedCount: 0 });
    sendBroadcast.mockReset();
    sendBroadcast.mockResolvedValue({ success: true, recipientCount: 12 });
    checkContentLinks.mockReset();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 0 } });
    toast.error.mockReset();
    toast.success.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('renders audience counts, excluded subscribers and the scheduled warning', () => {
    act(() => {
      root.render(
        <NewsletterBroadcastAudienceCard
          audience={{ count: 12, excludedCount: 1 }}
          loadingAudience={false}
          count={12}
          scheduled
        />
      );
    });
    expect(container.textContent).toContain('12 confirmed subscribers');
    expect(container.textContent).toContain('1 confirmed subscriber has since opted out');
    expect(container.textContent).toContain('scheduled for a future date');
  });

  it('renders the sent panel with queued count, campaign log link and warning', () => {
    const result: NewsletterBroadcastResult = {
      success: true,
      recipientCount: 9,
      warning: 'Delivery is still queued.',
    };
    act(() => {
      root.render(<NewsletterBroadcastSentPanel result={result} count={12} />);
    });
    expect(container.textContent).toContain('Queued for 9 confirmed subscribers');
    expect(container.textContent).toContain('Delivery is still queued.');
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/admin/crm/broadcasts');
  });

  it('loads the audience, marks scheduled issues unsendable, and moves to sent after a clean send', async () => {
    const stateRef: { current: NewsletterBroadcastDialogState | null } = { current: null };
    const getState = () => {
      if (!stateRef.current) throw new Error('hook did not render');
      return stateRef.current;
    };
    function Harness({ record }: { record: CivicNewsletterRecord }) {
      stateRef.current = useNewsletterBroadcastDialog({ open: true, newsletter: record });
      return null;
    }

    await act(async () => {
      root.render(<Harness record={newsletter()} />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(getState().loadingAudience).toBe(false);
    expect(getState().count).toBe(12);
    expect(getState().canSend).toBe(true);

    await act(async () => {
      root.render(<Harness record={newsletter({ published_at: '2099-01-01T00:00:00Z' })} />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(getState().scheduled).toBe(true);
    expect(getState().canSend).toBe(false);

    await act(async () => {
      root.render(<Harness record={newsletter()} />);
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      getState().requestSend();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(sendBroadcast).toHaveBeenCalledWith('summer-bulletin', { allowBrokenLinks: false });
    expect(getState().step).toBe('sent');
    expect(getState().result?.recipientCount).toBe(12);
    expect(toast.success).toHaveBeenCalledWith('Bulletin queued for 12 confirmed subscribers.');
  });
});
