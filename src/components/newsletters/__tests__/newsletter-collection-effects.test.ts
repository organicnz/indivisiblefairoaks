// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const deleteCivicNewsletter = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/actions/civic', () => ({ deleteCivicNewsletter }));
vi.mock('sonner', () => ({ toast }));

const { newsletterCollectionEffects } = await import(
  '@/components/newsletters/newsletter-collection-effects'
);

describe('newsletterCollectionEffects', () => {
  beforeEach(() => {
    deleteCivicNewsletter.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
  });

  it('binds the delete action and Sonner toast methods as the default ports', async () => {
    deleteCivicNewsletter.mockResolvedValue({ success: true });

    await expect(newsletterCollectionEffects.deleteNewsletter('summer-bulletin')).resolves.toEqual({
      success: true,
    });
    expect(deleteCivicNewsletter).toHaveBeenCalledWith('summer-bulletin');

    newsletterCollectionEffects.notify.success('Saved');
    newsletterCollectionEffects.notify.error('Failed');
    expect(toast.success).toHaveBeenCalledWith('Saved');
    expect(toast.error).toHaveBeenCalledWith('Failed');
  });
});
