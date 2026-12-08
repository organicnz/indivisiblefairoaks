// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaSettings } from '@/components/account/MfaSettings';

/**
 * The panel's mutation paths.
 *
 * `MfaEnrollmentDialog.test.tsx` covers the form in isolation, but the
 * double-fire defects live one level up: the panel owns the handler that calls
 * `enroll()` and the handler that calls the removal action. A disabled button
 * is rendered a commit later, so a second click in the same commit reaches the
 * handler with the old state — a ref, not `useState`, is what stops it.
 */

const listFactors = vi.hoisted(() => vi.fn());
const enroll = vi.hoisted(() => vi.fn());
const challenge = vi.hoisted(() => vi.fn());
const verify = vi.hoisted(() => vi.fn());
const unenroll = vi.hoisted(() => vi.fn());
const unenrollMfaFactorAction = vi.hoisted(() => vi.fn());
const getMfaRecoveryCodeStatusAction = vi.hoisted(() => vi.fn());
const generateMfaRecoveryCodesAction = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }),
}));

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    auth: {
      mfa: { listFactors, enroll, challenge, verify, unenroll },
    },
  }),
}));

vi.mock('@/lib/mfa', () => ({
  getTotpEnrollmentUri: () => 'otpauth://totp/Test?secret=JBSWY3DPEHPK3PXP',
}));

vi.mock('@/lib/actions/settings', () => ({ unenrollMfaFactorAction }));

vi.mock('@/lib/actions/mfa-recovery', () => ({
  getMfaRecoveryCodeStatusAction,
  generateMfaRecoveryCodesAction,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PHONE = {
  id: 'factor-1',
  status: 'verified',
  factor_type: 'totp',
  friendly_name: 'Phone',
};

let factors: (typeof PHONE)[] = [];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  factors = [];
  listFactors.mockImplementation(async () => ({ data: { all: factors }, error: null }));
  enroll.mockReset();
  challenge.mockReset();
  verify.mockReset();
  unenroll.mockReset().mockResolvedValue({ data: null, error: null });
  unenrollMfaFactorAction.mockReset();
  getMfaRecoveryCodeStatusAction.mockReset().mockResolvedValue({ total: 0, remaining: 0 });
  generateMfaRecoveryCodesAction.mockReset();
  replace.mockClear();

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function renderPanel() {
  // Two commits: the first mounts the provider and subscribes the query, the
  // second lets its resolved promise notify React. Sleeping inside the mount
  // act alone can return while the query is still pending.
  await act(async () => {
    root.render(<MfaSettings />);
  });
  await act(async () => {
    await sleep(60);
  });
}

function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) throw new Error('the control is not rendered');
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function buttonByText(text: string) {
  return [...document.querySelectorAll('button')].find((button) =>
    button.textContent?.trim().includes(text)
  );
}

async function setCode(value: string) {
  const input = document.querySelector<HTMLInputElement>('#mfa-code');
  if (!input) throw new Error('the enrollment code input is not rendered');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      value
    );
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('MfaSettings mutation safety', () => {
  /**
   * Two clicks in one commit both saw `startingEnrollment === false` and both
   * called `startEnrollment`; Supabase allows one in-progress factor per user,
   * so the second call failed with "a factor with this type already exists" and
   * the panel reported an error for the enrollment that had just succeeded.
   */
  it('issues one enroll call when Enable 2FA is clicked twice before it settles', async () => {
    let resolveEnroll: (value: unknown) => void = () => {};
    enroll.mockReturnValue(
      new Promise((resolve) => {
        resolveEnroll = resolve;
      })
    );

    await renderPanel();
    const enable = buttonByText('Enable 2FA');
    if (!enable) throw new Error('the enable control is not rendered');

    await act(async () => {
      enable.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      enable.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await sleep(20);
    });

    expect(enroll).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveEnroll({ data: { id: 'new-factor', totp: {} }, error: null });
      await sleep(20);
    });
    // Let the dialog mount before unmounting, so its portal is cleaned up.
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  /**
   * Confirm used to close the two-step control immediately and leave the idle
   * Remove button live while the server action was still in flight. A second
   * pass through Remove → Confirm sent a second request for the same factor;
   * the first succeeded, the second answered "factor not found", and that error
   * replaced the success message.
   */
  it('disables every removal control while a removal is in flight', async () => {
    factors = [PHONE];
    let resolveRemoval: (value: unknown) => void = () => {};
    unenrollMfaFactorAction.mockReturnValue(
      new Promise((resolve) => {
        resolveRemoval = resolve;
      })
    );

    await renderPanel();
    click(document.querySelector('button[aria-label="Remove Phone"]'));
    // The confirm step uses `confirmLabel="Remove"`, so this is the only
    // Remove-labelled button on screen: the idle control has been replaced.
    click(buttonByText('Remove'));
    await act(async () => {
      await sleep(10);
    });

    const idle = document.querySelector<HTMLButtonElement>('button[aria-label="Remove Phone"]');
    expect(idle?.disabled).toBe(true);
    click(idle);
    expect(document.querySelector('fieldset')).toBeNull();
    expect(unenrollMfaFactorAction).toHaveBeenCalledTimes(1);

    factors = [];
    await act(async () => {
      resolveRemoval({ success: true });
      await sleep(40);
    });
    expect(document.body.textContent).toContain('Authenticator removed.');
  });

  /**
   * Replacing the recovery set is a full delete-and-insert. Two confirms while
   * the first RPC is in flight replace the set twice, and whichever response
   * renders last can show a sheet the database has already superseded.
   */
  it('issues one replacement when Replace recovery codes is confirmed twice', async () => {
    factors = [PHONE];
    getMfaRecoveryCodeStatusAction.mockResolvedValue({ total: 10, remaining: 10 });
    let resolveReplace: (value: unknown) => void = () => {};
    generateMfaRecoveryCodesAction.mockReturnValue(
      new Promise((resolve) => {
        resolveReplace = resolve;
      })
    );

    await renderPanel();
    click(document.querySelector('button[aria-label="Replace recovery codes"]'));
    click(buttonByText('Replace'));
    await act(async () => {
      await sleep(10);
    });

    const idle = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Replace recovery codes"]'
    );
    expect(idle?.disabled).toBe(true);
    click(idle);
    expect(document.querySelector('fieldset')).toBeNull();
    expect(generateMfaRecoveryCodesAction).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveReplace({ codes: ['AAAA-BBBB-CCCC-DDDD'] });
      await sleep(20);
    });
  });

  /**
   * `enroll()` is still in flight when the dialog is cancelled, so there is no
   * factor id for `closeDialog` to remove. The response then arrived for a
   * closed dialog, leaving an invisible unverified factor that made every later
   * Enable fail with "a factor with this type already exists".
   */
  it('removes the factor when enrollment is cancelled before the response lands', async () => {
    let resolveEnroll: (value: unknown) => void = () => {};
    enroll.mockReturnValue(
      new Promise((resolve) => {
        resolveEnroll = resolve;
      })
    );

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(10);
    });

    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);

    await act(async () => {
      resolveEnroll({ data: { id: 'new-factor', totp: {} }, error: null });
      await sleep(40);
    });

    expect(unenroll).toHaveBeenCalledWith({ factorId: 'new-factor' });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  /**
   * The factor can disappear between the query and the action — another tab,
   * another device, a recovery-code reset. GoTrue answers "factor not found",
   * and without a refetch the panel keeps rendering a row that no longer
   * exists, so every retry fails the same way.
   */
  it('reconciles the factor list after a refused removal', async () => {
    factors = [PHONE];
    unenrollMfaFactorAction.mockResolvedValue({ error: 'factor not found' });

    await renderPanel();
    // The other tab wins the race before Confirm is pressed.
    factors = [];
    click(document.querySelector('button[aria-label="Remove Phone"]'));
    click(buttonByText('Remove'));
    await act(async () => {
      await sleep(60);
    });

    expect(document.body.textContent).toContain('factor not found');
    expect(document.querySelector('button[aria-label="Remove Phone"]')).toBeNull();
  });

  /**
   * Cancelling closes the dialog and asks to remove the in-progress factor. If
   * `verify()` was already in flight it can succeed after that removal, so the
   * factor ends up verified while the volunteer believes they cancelled — and
   * the success sentence renders behind a dialog that is gone. The post-verify
   * branch must remove it again and stay silent.
   */
  it('removes the factor and stays silent when verification succeeds after Cancel', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });
    challenge.mockResolvedValue({ data: { id: 'challenge-1' }, error: null });
    let resolveVerify: (value: unknown) => void = () => {};
    verify.mockReturnValue(
      new Promise((resolve) => {
        resolveVerify = resolve;
      })
    );

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(40);
    });

    await setCode('123456');
    click(buttonByText('Verify & Activate'));
    await act(async () => {
      await sleep(10);
    });

    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);

    await act(async () => {
      resolveVerify({ data: {}, error: null });
      await sleep(40);
    });

    // Once from `closeDialog`, once from the reconciliation after the verify
    // resolved. Asserting only the first would pass with the reconciliation
    // deleted — the exact race this test exists for.
    expect(unenroll).toHaveBeenCalledTimes(2);
    expect(unenroll).toHaveBeenNthCalledWith(1, { factorId: 'factor-new' });
    expect(unenroll).toHaveBeenNthCalledWith(2, { factorId: 'factor-new' });
    expect(document.body.textContent).not.toContain('2FA enabled successfully!');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
