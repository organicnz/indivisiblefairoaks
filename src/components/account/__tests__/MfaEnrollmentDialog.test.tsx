// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaEnrollmentDialog } from '@/components/account/MfaEnrollmentDialog';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The enrollment dialog's own contract.
 *
 * `MfaSettings` hands this component `error`, `verifyCode` and `onVerify`, and
 * before this suite nothing exercised any of them. The defects this pins were
 * therefore invisible to the unit suite and invisible in jsdom-only tests of the
 * panel: the error was rendered by the panel *behind* the Radix overlay, the
 * verify control was a bare `onClick` button, and the text field passed its raw
 * value through.
 */

const TOTP_URI = 'otpauth://totp/Indivisible:organizer@example.org?secret=ABCDEFGHIJKLMNOP';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

type Props = Parameters<typeof MfaEnrollmentDialog>[0];

function render(overrides: Partial<Props> = {}) {
  const props: Props = {
    open: true,
    totpUri: TOTP_URI,
    totpSecret: 'ABCDEFGHIJKLMNOP',
    showManualEntry: false,
    copyState: 'idle',
    verifyCode: '',
    verifying: false,
    error: '',
    canVerify: true,
    onClose: vi.fn(),
    onToggleManualEntry: vi.fn(),
    onCopySecret: vi.fn(),
    onVerifyCodeChange: vi.fn(),
    onVerify: vi.fn(),
    ...overrides,
  };
  act(() => root.render(<MfaEnrollmentDialog {...props} />));
  return props;
}

function dialog() {
  return document.body.querySelector<HTMLElement>('[role="dialog"]');
}

function codeInput() {
  return document.body.querySelector<HTMLInputElement>('#mfa-code');
}

async function typeCode(value: string) {
  const input = codeInput();
  if (!input) throw new Error('the enrollment code input is not rendered');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      value
    );
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/**
 * Submit the way a browser does for Enter in a text field: an implicit
 * submission of the owning form, not a click on one particular button.
 */
async function pressEnter() {
  const form = dialog()?.querySelector('form');
  if (!(form instanceof HTMLFormElement)) throw new Error('no enrollment form is rendered');
  await act(async () => {
    form.requestSubmit();
  });
}

describe('MfaEnrollmentDialog', () => {
  /**
   * The visible half of the bug: the sentence existed in the document (so a
   * `document.body.textContent` assertion passed) but sat in the panel behind
   * the overlay. Asserting it is *inside* `[role="dialog"]` is what makes the
   * test describe what a person sees.
   */
  it('renders a rejected code inside the dialog and describes the input with it', async () => {
    render({ error: 'Invalid TOTP code' });

    const panel = dialog();
    expect(panel).not.toBeNull();
    expect(panel?.textContent).toContain('Invalid TOTP code');

    const alert = panel?.querySelector('#mfa-enroll-error');
    expect(alert).not.toBeNull();
    expect(alert?.getAttribute('role')).toBe('alert');
    expect(codeInput()?.getAttribute('aria-describedby')).toBe('mfa-enroll-error');
    expect(codeInput()?.getAttribute('aria-invalid')).toBe('true');
  });

  it('does not mark the input invalid or describe it when there is no error', async () => {
    render({ error: '' });

    expect(dialog()?.querySelector('#mfa-enroll-error')).toBeNull();
    expect(codeInput()?.hasAttribute('aria-invalid')).toBe(false);
    expect(codeInput()?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('verifies on Enter through the form rather than only on a click', async () => {
    const props = render({ verifyCode: '123456' });

    await pressEnter();

    expect(props.onVerify).toHaveBeenCalledTimes(1);
  });

  it('ignores a second submit while verification is in flight', async () => {
    const props = render({ verifyCode: '123456', verifying: true });

    await pressEnter();

    expect(props.onVerify).not.toHaveBeenCalled();
  });

  /**
   * The dialog opens as soon as `enroll()` is requested, before the response
   * carries a factor id. A browser or password manager that autofills a code in
   * that window used to submit `challenge({ factorId: '' })` and surface the
   * SDK's error for a factor that did not exist yet. The button was disabled;
   * implicit submission is what the guard is for.
   */
  it('does not verify before the factor id exists', async () => {
    const props = render({ verifyCode: '123456', canVerify: false });

    await pressEnter();

    expect(props.onVerify).not.toHaveBeenCalled();
  });

  it('strips everything but digits before handing a pasted code to the parent', async () => {
    const props = render();

    await typeCode('12 34a56');

    expect(props.onVerifyCodeChange).toHaveBeenCalledWith('123456');
  });
});
