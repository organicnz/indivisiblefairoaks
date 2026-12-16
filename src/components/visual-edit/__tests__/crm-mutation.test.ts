// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runCrmMutation } from '@/components/visual-edit/crm-mutation';

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

vi.mock('sonner', () => ({ toast }));

describe('runCrmMutation', () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.warning.mockReset();
    toast.error.mockReset();
  });

  it('shows the success message and runs the finally hook', async () => {
    const action = vi.fn(async () => ({ success: true }));
    const onFinally = vi.fn();

    await runCrmMutation({
      action,
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
      onFinally,
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Contact deleted');
    expect(toast.warning).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledTimes(1);
  });

  it('computes the success message from the result', async () => {
    const action = vi.fn(async () => ({ success: true, updatedCount: 3 }));

    await runCrmMutation({
      action,
      successMessage: (result) => `Updated ${result.updatedCount} constituents`,
      fallbackError: 'Failed to update status',
    });

    expect(toast.success).toHaveBeenCalledWith('Updated 3 constituents');
  });

  it('shows the audit warning after the success toast', async () => {
    const action = vi.fn(async () => ({ success: true, warning: 'Audit record was lost.' }));

    await runCrmMutation({
      action,
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
    });

    expect(toast.success).toHaveBeenCalledWith('Contact deleted');
    expect(toast.warning).toHaveBeenCalledWith('Audit record was lost.');
    expect(toast.success.mock.invocationCallOrder[0]).toBeLessThan(
      toast.warning.mock.invocationCallOrder[0]
    );
  });

  it('runs callbacks in the original before-toast, toast, after-toast, finally order', async () => {
    const order: string[] = [];
    const action = vi.fn(async () => {
      order.push('action');
      return { success: true, warning: 'Audit record was lost.' };
    });

    await runCrmMutation({
      action,
      successMessage: () => {
        order.push('message');
        return 'Saved';
      },
      fallbackError: 'Failed to save',
      onSuccessBeforeToast: () => {
        order.push('before');
      },
      onSuccessAfterToast: () => {
        order.push('after');
      },
      onFinally: () => {
        order.push('finally');
      },
    });

    expect(order).toEqual(['action', 'before', 'message', 'after', 'finally']);
    expect(toast.success).toHaveBeenCalledWith('Saved');
    expect(toast.warning).toHaveBeenCalledWith('Audit record was lost.');
  });

  it('shows the server error when the action returns failure', async () => {
    const action = vi.fn(async () => ({ success: false, error: 'Contact not found' }));
    const onSuccessBeforeToast = vi.fn();
    const onSuccessAfterToast = vi.fn();
    const onFinally = vi.fn();

    await runCrmMutation({
      action,
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
      onSuccessBeforeToast,
      onSuccessAfterToast,
      onFinally,
    });

    expect(toast.error).toHaveBeenCalledWith('Contact not found');
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
    expect(onSuccessBeforeToast).not.toHaveBeenCalled();
    expect(onSuccessAfterToast).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledTimes(1);
  });

  it('uses the fallback error when the action returns failure without a message', async () => {
    const action = vi.fn(async () => ({ success: false }));

    await runCrmMutation({
      action,
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
    });

    expect(toast.error).toHaveBeenCalledWith('Failed to delete contact');
  });

  it('uses the thrown error message and still runs finally', async () => {
    const action = vi.fn(async () => {
      throw new Error('Network unavailable');
    });
    const onFinally = vi.fn();

    await runCrmMutation({
      action,
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
      onFinally,
    });

    expect(toast.error).toHaveBeenCalledWith('Network unavailable');
    expect(toast.success).not.toHaveBeenCalled();
    expect(onFinally).toHaveBeenCalledTimes(1);
  });

  it('uses the fallback error for a non-Error rejection', async () => {
    const action = vi.fn(async () => {
      throw 'offline';
    });

    await runCrmMutation({
      action,
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
    });

    expect(toast.error).toHaveBeenCalledWith('Failed to delete contact');
  });
});
