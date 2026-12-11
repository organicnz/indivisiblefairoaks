// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaSettings } from '@/components/account/MfaSettings';
import { DataPointsProvider } from '@/components/ui/DataPointsProvider';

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
const getEmailMfaStatusAction = vi.hoisted(() => vi.fn());
const sendEmailMfaCodeAction = vi.hoisted(() => vi.fn());
const verifyEmailMfaCodeAction = vi.hoisted(() => vi.fn());
const disableEmailMfaAction = vi.hoisted(() => vi.fn());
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

vi.mock('@/lib/actions/email-mfa', () => ({
  getEmailMfaStatusAction,
  sendEmailMfaCodeAction,
  verifyEmailMfaCodeAction,
  disableEmailMfaAction,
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
  getEmailMfaStatusAction.mockReset().mockResolvedValue({
    enabled: false,
    email: 'm***@example.com',
    stale: false,
    proofValid: false,
  });
  sendEmailMfaCodeAction.mockReset().mockResolvedValue({
    sent: true,
    email: 'm***@example.com',
  });
  verifyEmailMfaCodeAction.mockReset();
  disableEmailMfaAction.mockReset();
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

/**
 * The copy production actually serves for the two keys that used to drive this
 * panel. The migration seeds them, the root layout sends the whole `account`
 * group, and a `DataPoint` prefers the stored value over its fallback — so a
 * policy sentence inside one of those keys would never render.
 */
const SEEDED_MFA_COPY = {
  'account.mfa.subtitle': 'Secure your account with TOTP',
  'account.mfa.desc_disabled':
    'Add an extra layer of security to your account. When enabled, you will be asked for a verification code from your mobile device when signing in.',
};

async function renderPanel(
  props: { required?: boolean; autoEnroll?: boolean; dataPoints?: Record<string, string> } = {}
) {
  const panel = <MfaSettings required={props.required} autoEnroll={props.autoEnroll} />;
  // Two commits: the first mounts the provider and subscribes the query, the
  // second lets its resolved promise notify React. Sleeping inside the mount
  // act alone can return while the query is still pending.
  await act(async () => {
    root.render(
      props.dataPoints ? (
        <DataPointsProvider dataPoints={props.dataPoints}>{panel}</DataPointsProvider>
      ) : (
        panel
      )
    );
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

function alertText() {
  return [...document.querySelectorAll('[role="alert"]')]
    .map((node) => node.textContent ?? '')
    .join(' ');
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
    // The row is gone; focus must land on the status that explains why, not on
    // `body` where a keyboard user loses their place. `body.textContent`
    // contains the whole panel, so asserting text alone would pass on `body`.
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.getAttribute('role')).toBe('status');
    expect(document.activeElement?.textContent).toContain('Authenticator removed.');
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
   * `verifyEnrollment` is reachable from two clicks in the same task, where the
   * `verifying` prop has not rendered yet. Two challenges for one code: GoTrue
   * consumes the first, and the second failure is what the volunteer sees.
   */
  it('enables Verify only for six digits and normalizes a spaced paste', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });

    const submit = () =>
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]');
    expect(submit()?.disabled).toBe(true);

    await setCode('123');
    expect(submit()?.disabled).toBe(true);

    // No native maxLength may truncate `123 456` to six characters first; the
    // handler strips the space and keeps all six digits.
    await setCode('123 456');
    expect(document.querySelector<HTMLInputElement>('#mfa-code')?.value).toBe('123456');
    expect(submit()?.disabled).toBe(false);
  });

  it('issues one challenge when Verify is clicked twice in one task', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });
    challenge.mockReturnValue(new Promise(() => {}));

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    await setCode('123456');

    const verifyButton = buttonByText('Verify & Activate');
    if (!verifyButton) throw new Error('the verify control is not rendered');
    await act(async () => {
      verifyButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      verifyButton.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      await sleep(20);
    });

    expect(challenge).toHaveBeenCalledTimes(1);
  });

  /**
   * Starting a TOTP enrollment used to clear *any* unverified factor. A phone
   * factor left mid-enrollment elsewhere is not this flow's stale setup, and
   * deleting it is a surprise with no undo.
   */
  it('does not remove an unverified factor of another type', async () => {
    factors = [{ id: 'phone-1', status: 'unverified', factor_type: 'phone', friendly_name: 'SMS' }];
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });

    expect(unenroll).not.toHaveBeenCalledWith({ factorId: 'phone-1' });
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

    // A hung verify must not leave Enable disabled until reload. A new attempt
    // is safe: the per-attempt token keeps this verify's result out of it.
    expect(buttonByText('Enable 2FA')?.disabled).toBe(false);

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

  /**
   * A verify from a cancelled attempt can resolve after a fresh enrollment has
   * opened. The per-attempt token keeps its success (or error) out of the new
   * dialog; a shared boolean reset by the new attempt could not.
   */
  it('ignores a late verify from a cancelled attempt after a new one starts', async () => {
    let enrollCount = 0;
    enroll.mockImplementation(async () => {
      enrollCount += 1;
      return {
        data: { id: enrollCount === 1 ? 'factor-a' : 'factor-b', totp: {} },
        error: null,
      };
    });
    challenge.mockResolvedValue({ data: { id: 'challenge-a' }, error: null });
    let resolveVerify: (value: unknown) => void = () => {};
    verify.mockReturnValue(
      new Promise((resolve) => {
        resolveVerify = resolve;
      })
    );

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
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
    // The first dialog is gone before the second starts, so the assertion below
    // is about the new dialog rather than a leftover.
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    await act(async () => {
      resolveVerify({ data: {}, error: null });
      await sleep(40);
    });

    expect(unenroll).toHaveBeenCalledWith({ factorId: 'factor-a' });
    expect(document.body.textContent).not.toContain('2FA enabled successfully!');
    // The new attempt's dialog is still the one on screen.
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  /**
   * Cancel asks to remove the unverified factor, but that request can fail. If
   * it does, the account still has a setup the volunteer thinks is gone; the
   * panel has to say so instead of reporting a clean cancel.
   */
  it('reports a failed cleanup after a late successful verification', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });
    challenge.mockResolvedValue({ data: { id: 'challenge-1' }, error: null });
    let resolveVerify: (value: unknown) => void = () => {};
    verify.mockReturnValue(
      new Promise((resolve) => {
        resolveVerify = resolve;
      })
    );
    unenroll
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'network' } });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    await setCode('123456');
    click(buttonByText('Verify & Activate'));
    await act(async () => {
      await sleep(20);
    });
    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);
    await act(async () => {
      await sleep(20);
    });

    // The warning says "Remove it below", so the verified row has to be there.
    factors = [
      { id: 'factor-new', status: 'verified', factor_type: 'totp', friendly_name: 'Authenticator' },
    ];
    await act(async () => {
      resolveVerify({ data: {}, error: null });
      await sleep(40);
    });

    expect(unenroll).toHaveBeenCalledTimes(2);
    expect(alertText()).toContain('could not be removed automatically');
    expect(document.querySelector('button[aria-label="Remove Authenticator"]')).not.toBeNull();
  });

  /**
   * Closing the dialog after `enroll()` has returned takes the other cleanup
   * path: `closeDialog` has a factor id and fires the removal without awaiting
   * it. If that removal fails, the same lie is possible — a clean close while
   * the unverified setup remains — so it must report through the panel too.
   */
  it('reports a failed cleanup when the open dialog is cancelled', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });
    unenroll.mockResolvedValue({ data: null, error: { message: 'network' } });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });

    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);
    await act(async () => {
      await sleep(40);
    });

    expect(unenroll).toHaveBeenCalledWith({ factorId: 'factor-new' });
    expect(alertText()).toContain('Cancel could not remove the unfinished');
  });

  /**
   * The warning tells the user to try again, so an immediate retry has to
   * actually clear the setup the failed removal left behind. Enable reads the
   * factor list fresh for this reason: the cleanup's query refetch may not have
   * landed yet.
   */
  it('clears the stale setup on an immediate retry after a failed close cleanup', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-b', totp: {} }, error: null });
    unenroll
      .mockResolvedValueOnce({ data: null, error: { message: 'network' } })
      .mockResolvedValue({ data: null, error: null });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });

    // What the server holds once the failed removal has been reconciled.
    factors = [
      {
        id: 'factor-new',
        status: 'unverified',
        factor_type: 'totp',
        friendly_name: 'Authenticator',
      },
    ];

    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);
    // No sleep: this is the immediate retry the warning invites.
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(50);
    });

    // First the failed close cleanup, then the stale-setup clear before the
    // retry's enroll: one enroll for the original attempt, one for the retry.
    expect(unenroll).toHaveBeenNthCalledWith(2, { factorId: 'factor-new' });
    expect(enroll).toHaveBeenCalledTimes(2);
  });

  /**
   * The warning must not wait on the refetch that follows it. If the network is
   * slow enough to fail the removal, it can be slow enough to hold the factor
   * query open; the user needs the explanation immediately either way.
   */
  it('shows a failed close cleanup before the refetch settles', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });
    unenroll.mockResolvedValue({ data: null, error: { message: 'network' } });
    let listCalls = 0;
    listFactors.mockImplementation(async () => {
      listCalls += 1;
      // 1: the panel query; 2: Enable's fresh check before enrolling. The
      // post-close refetch is the one left hanging.
      if (listCalls <= 2) return { data: { all: [] }, error: null };
      return new Promise(() => {});
    });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);
    await act(async () => {
      await sleep(20);
    });

    expect(alertText()).toContain('Cancel could not remove the unfinished');
  });

  /**
   * The immediate retry can overlap the close cleanup's own unenroll. If that
   * request wins, the stale-clear answers "factor not found"; the retry must
   * treat that as already cleaned up and open the dialog, not abort as though
   * the clear had failed.
   */
  it('continues the retry when the stale factor is already gone', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-b', totp: {} }, error: null });
    let resolveClose: (value: unknown) => void = () => {};
    unenroll
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveClose = resolve;
        })
      )
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Factor not found', code: 'factor_not_found' },
      })
      .mockResolvedValue({ data: null, error: null });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });

    factors = [
      {
        id: 'factor-new',
        status: 'unverified',
        factor_type: 'totp',
        friendly_name: 'Authenticator',
      },
    ];

    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(50);
    });

    expect(unenroll).toHaveBeenNthCalledWith(2, { factorId: 'factor-new' });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(alertText()).not.toContain('could not be cleared');

    await act(async () => {
      resolveClose({ data: null, error: null });
      await sleep(20);
    });
  });

  /**
   * A success response without `all` is not a list. Falling back to the cached
   * array would re-create the stale-list bug; the panel must say it could not
   * check and not call `enroll()`.
   */
  it('stops when the fresh factor list has no data', async () => {
    let listCalls = 0;
    listFactors.mockImplementation(async () => {
      listCalls += 1;
      if (listCalls === 1) return { data: { all: [] }, error: null };
      return { data: null, error: null };
    });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });

    expect(alertText()).toContain('Could not check existing authenticators');
    expect(enroll).not.toHaveBeenCalled();
  });

  /**
   * A late cleanup failure from attempt A must not write its warning while
   * attempt B's dialog is open; the message is about the old attempt.
   */
  it('does not surface a stale close-cleanup error in a newer attempt', async () => {
    let enrollCount = 0;
    enroll.mockImplementation(async () => {
      enrollCount += 1;
      return {
        data: { id: enrollCount === 1 ? 'factor-a' : 'factor-b', totp: {} },
        error: null,
      };
    });
    let rejectClose: (value: unknown) => void = () => {};
    unenroll
      .mockReturnValueOnce(
        new Promise((resolve) => {
          rejectClose = resolve;
        })
      )
      .mockResolvedValue({ data: null, error: null });

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);

    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    await act(async () => {
      rejectClose({ data: null, error: { message: 'network' } });
      await sleep(50);
    });

    expect(alertText()).not.toContain('Cancel could not remove the unfinished');
  });

  /**
   * The other cancelled-verify shape: adding a second authenticator while one
   * is already verified. Closing the pending dialog must leave both the
   * existing factor's Remove and the Add control usable — the panel is not
   * wedged behind a request the volunteer has already cancelled.
   */
  it('leaves the existing factor removable after an add verification is cancelled', async () => {
    factors = [PHONE];
    enroll.mockResolvedValue({ data: { id: 'factor-b', totp: {} }, error: null });
    challenge.mockResolvedValue({ data: { id: 'challenge-b' }, error: null });
    let resolveVerify: (value: unknown) => void = () => {};
    verify.mockReturnValue(
      new Promise((resolve) => {
        resolveVerify = resolve;
      })
    );

    await renderPanel();
    click(buttonByText('Add another authenticator'));
    await act(async () => {
      await sleep(30);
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

    expect(buttonByText('Add another authenticator')?.disabled).toBe(false);
    expect(
      document.querySelector<HTMLButtonElement>('button[aria-label="Remove Phone"]')?.disabled
    ).toBe(false);

    await act(async () => {
      resolveVerify({ data: {}, error: null });
      await sleep(30);
    });
  });

  /**
   * A newer attempt's verify lock must survive the older attempt settling. A
   * single shared `verifying` flag was cleared by whichever `verify()` finished
   * last, which re-enabled the newer dialog's button while its own request was
   * still in flight and allowed a duplicate challenge.
   */
  it('keeps a newer verification locked when the older attempt settles', async () => {
    let enrollCount = 0;
    enroll.mockImplementation(async () => {
      enrollCount += 1;
      return {
        data: { id: enrollCount === 1 ? 'factor-a' : 'factor-b', totp: {} },
        error: null,
      };
    });
    challenge.mockResolvedValue({ data: { id: 'challenge' }, error: null });
    const verifyResolvers: ((value: unknown) => void)[] = [];
    verify.mockImplementation(
      () =>
        new Promise((resolve) => {
          verifyResolvers.push(resolve);
        })
    );

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    await setCode('111111');
    click(buttonByText('Verify & Activate'));
    await act(async () => {
      await sleep(10);
    });

    const dialog = document.querySelector('[role="dialog"]');
    const close = [...(dialog?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('Close')
    );
    click(close);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    // Start a second attempt and put it into verify while the first is pending.
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    await setCode('222222');
    click(buttonByText('Verify & Activate'));
    await act(async () => {
      await sleep(10);
    });
    expect(verifyResolvers).toHaveLength(2);
    // While busy the label is "Verifying", so address the form's submit button.
    const submit = () =>
      document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]');
    expect(submit()?.disabled).toBe(true);

    await act(async () => {
      verifyResolvers[0]({ data: {}, error: null });
      await sleep(40);
    });

    // The second verify is still in flight; the first attempt's `finally` must
    // not clear its lock.
    expect(submit()?.disabled).toBe(true);

    await act(async () => {
      verifyResolvers[1]({ data: null, error: { message: 'That code is invalid.' } });
      await sleep(20);
    });

    // The newer attempt owns its own completion: its button re-enables and its
    // own error is the one shown, not the older attempt's.
    expect(submit()?.disabled).toBe(false);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      'That code is invalid.'
    );
  });

  /**
   * The first-factor verification generates recovery codes itself. That call
   * used to bypass `issueRecoveryCodes`' lock, so Generate was still live while
   * the automatic replacement was in flight and a click started a second one.
   */
  it('keeps Generate disabled while verification generates the first set', async () => {
    enroll.mockResolvedValue({ data: { id: 'factor-new', totp: {} }, error: null });
    challenge.mockResolvedValue({ data: { id: 'challenge-1' }, error: null });
    verify.mockResolvedValue({ data: {}, error: null });
    let resolveGenerate: (value: unknown) => void = () => {};
    generateMfaRecoveryCodesAction.mockReturnValue(
      new Promise((resolve) => {
        resolveGenerate = resolve;
      })
    );

    await renderPanel();
    click(buttonByText('Enable 2FA'));
    await act(async () => {
      await sleep(30);
    });
    await setCode('123456');
    // The panel refetches after the verify; the new factor must be in the list
    // for the recovery section to mount, as it is in the real flow.
    factors = [
      { id: 'factor-new', status: 'verified', factor_type: 'totp', friendly_name: 'Authenticator' },
    ];
    click(buttonByText('Verify & Activate'));
    await act(async () => {
      await sleep(40);
    });

    const generate = [...document.querySelectorAll('button')].find((button) =>
      /^(Generate recovery codes|Generating\.\.\.)$/.test(button.textContent?.trim() ?? '')
    );
    expect(generate?.disabled).toBe(true);
    expect(generateMfaRecoveryCodesAction).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveGenerate({ codes: ['AAAA-BBBB-CCCC-DDDD'] });
      await sleep(20);
    });
  });
});

/**
 * The role-aware policy: MFA is mandatory for administrators and optional for
 * every other account. This panel is where the distinction is explained; the
 * server action is where the administrator invariant is enforced.
 */
describe('MfaSettings policy', () => {
  it('presents enrollment as optional for an ordinary account', async () => {
    await renderPanel({ dataPoints: SEEDED_MFA_COPY });

    expect(document.body.textContent).toContain('Optional for your account');
    expect(document.body.textContent).toContain('Optional: add an extra layer of security');
    expect(buttonByText('Enable 2FA')).toBeDefined();
  });

  it('marks MFA as required for an administrator', async () => {
    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    expect(document.body.textContent).toContain('Required for administrators');
    expect(document.body.textContent).toContain('must keep two-factor authentication on');
  });

  it('renders the role policy over the seeded data-point values', async () => {
    // This is the regression the fallback-only test missed: with the seeded
    // `account.mfa.subtitle` mounted, a DataPoint-wrapped policy line would
    // render "Secure your account with TOTP" on both roles. The role sentence
    // must be outside those keys, and the seeded value must not appear.
    factors = [PHONE];

    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    const text = document.body.textContent ?? '';
    expect(text).toContain('Required for administrators');
    expect(text).not.toContain(SEEDED_MFA_COPY['account.mfa.subtitle']);
    expect(buttonByText('Remove Phone')).toBeUndefined();
  });

  it('starts enrollment automatically for an administrator with no factor', async () => {
    enroll.mockResolvedValue({
      data: { id: 'factor-new', totp: { uri: 'otpauth://totp/Test?secret=JBSWY3DPEHPK3PXP' } },
      error: null,
    });

    await renderPanel({ autoEnroll: true, required: true, dataPoints: SEEDED_MFA_COPY });

    expect(enroll).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("does not offer removal of an administrator's last authenticator", async () => {
    factors = [PHONE];

    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    // `buttonByText` matches text content, but this control renders "Remove"
    // and carries "Remove Phone" as its aria-label. Query the accessible name
    // directly so the assertion fails if the last-factor restriction goes away.
    expect(document.querySelector('button[aria-label="Remove Phone"]')).toBeNull();
    expect(document.body.textContent).toContain('Required for administrators');
  });

  it('shows a visible error and retry when the factor read fails', async () => {
    listFactors.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });

    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    expect(document.querySelector('[data-testid="mfa-settings-load-error"]')).not.toBeNull();
    expect(document.body.textContent).toContain('Could not load your two-factor settings');
    expect(buttonByText('Try again')).toBeDefined();
    // The old empty-list render showed this, so a failed read looked like a
    // working account with no factors. It must not appear on the error path.
    expect(buttonByText('Enable 2FA')).toBeUndefined();
  });
});

describe('MfaSettings email MFA', () => {
  it('shows email codes as an available second factor', async () => {
    await renderPanel();

    expect(document.body.textContent).toContain('Email codes');
    expect(buttonByText('Enable email codes')).toBeDefined();
  });

  it('sends a code, verifies it, and reflects the enabled state', async () => {
    getEmailMfaStatusAction
      .mockResolvedValueOnce({
        enabled: false,
        email: 'm***@example.com',
        stale: false,
        proofValid: false,
      })
      .mockResolvedValue({
        enabled: true,
        email: 'm***@example.com',
        stale: false,
        proofValid: true,
      });
    verifyEmailMfaCodeAction.mockResolvedValue({ success: true });

    await renderPanel();
    click(buttonByText('Enable email codes'));
    await act(async () => {
      await sleep(60);
    });

    expect(sendEmailMfaCodeAction).toHaveBeenCalledWith('enroll');
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    const input = document.querySelector<HTMLInputElement>('#email-mfa-code');
    if (!input) throw new Error('the email code input is not rendered');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
        input,
        '123456'
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const form = input.closest('form');
    if (!form) throw new Error('the email code form is not rendered');
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await sleep(80);
    });

    expect(verifyEmailMfaCodeAction).toHaveBeenCalledWith('123456');
    expect(document.body.textContent).toContain('Email codes enabled.');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('lets an administrator remove the last authenticator when email codes are on', async () => {
    factors = [PHONE];
    getEmailMfaStatusAction.mockResolvedValue({
      enabled: true,
      email: 'a***@example.com',
      stale: false,
      proofValid: true,
    });

    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    expect(document.querySelector('button[aria-label="Remove Phone"]')).not.toBeNull();
  });

  it('hides the turn-off control for an email-only administrator', async () => {
    factors = [];
    getEmailMfaStatusAction.mockResolvedValue({
      enabled: true,
      email: 'a***@example.com',
      stale: false,
      proofValid: true,
    });

    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    expect(buttonByText('Turn off email codes')).toBeUndefined();
    expect(document.body.textContent).toContain('add an authenticator app before turning this off');
    expect(disableEmailMfaAction).not.toHaveBeenCalled();
  });

  it('does not present an email-only administrator as having no factor', async () => {
    getEmailMfaStatusAction.mockResolvedValue({
      enabled: true,
      email: 'a***@example.com',
      stale: false,
      proofValid: true,
    });

    await renderPanel({ required: true, dataPoints: SEEDED_MFA_COPY });

    const text = document.body.textContent ?? '';
    expect(text).not.toContain('must use two-factor authentication');
    expect(buttonByText('Enable 2FA')).toBeUndefined();
    expect(text).toContain('Email codes are on. Add an authenticator app');
    expect(buttonByText('Add an authenticator app')).toBeDefined();
  });
});
