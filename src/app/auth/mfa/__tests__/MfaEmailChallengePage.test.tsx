// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaChallengePage } from '@/app/auth/mfa/page';

const replace = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const getAAL = vi.hoisted(() => vi.fn());
const listFactors = vi.hoisted(() => vi.fn());
const challenge = vi.hoisted(() => vi.fn());
const verify = vi.hoisted(() => vi.fn());
const signOut = vi.hoisted(() => vi.fn());
const getEmailMfaStatus = vi.hoisted(() => vi.fn());
const sendEmailMfaCode = vi.hoisted(() => vi.fn());
const verifyEmailMfaCode = vi.hoisted(() => vi.fn());
const searchParams = vi.hoisted(() => new URLSearchParams());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, refresh, push: vi.fn() }),
  useSearchParams: () => searchParams,
}));
vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    auth: {
      signOut,
      mfa: {
        getAuthenticatorAssuranceLevel: getAAL,
        listFactors,
        challenge,
        verify,
      },
    },
  }),
}));
vi.mock('@/lib/actions/mfa-recovery', () => ({
  redeemMfaRecoveryCodeAction: vi.fn(),
}));
vi.mock('@/lib/actions/email-mfa', () => ({
  getEmailMfaStatusAction: getEmailMfaStatus,
  sendEmailMfaCodeAction: sendEmailMfaCode,
  verifyEmailMfaCodeAction: verifyEmailMfaCode,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TOTP = { id: 'totp-1', status: 'verified', factor_type: 'totp', friendly_name: 'Phone' };
const stepUpNeeded = { data: { currentLevel: 'aal1', nextLevel: 'aal2' }, error: null };
const noNativeFactor = { data: { currentLevel: 'aal1', nextLevel: 'aal1' }, error: null };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  replace.mockClear();
  refresh.mockClear();
  getAAL.mockReset();
  listFactors.mockReset();
  challenge.mockReset();
  verify.mockReset();
  signOut.mockReset();
  getEmailMfaStatus.mockReset();
  sendEmailMfaCode.mockReset();
  verifyEmailMfaCode.mockReset();
  searchParams.delete('next');
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render() {
  await act(async () => {
    root.render(<MfaChallengePage />);
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

function buttonByText(text: string) {
  return [...document.querySelectorAll('button')].find((button) =>
    button.textContent?.trim().includes(text)
  );
}

async function clickButton(text: string) {
  const button = buttonByText(text);
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`button not rendered: ${text}`);
  }
  await act(async () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function submitEmailCode(code: string) {
  const form = document.querySelector('form');
  const input = document.querySelector('#email-mfa-code');
  if (!(form instanceof HTMLFormElement) || !(input instanceof HTMLInputElement)) {
    throw new Error('the email code form is not rendered');
  }
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(
      input,
      code
    );
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

describe('email MFA challenge', () => {
  it('renders an email challenge for an account whose only factor is email', async () => {
    getEmailMfaStatus.mockResolvedValue({
      enabled: true,
      email: 'm***@example.com',
      stale: false,
      proofValid: false,
    });
    getAAL.mockResolvedValue(noNativeFactor);
    listFactors.mockResolvedValue({ data: { all: [] }, error: null });

    await render();

    expect(document.body.textContent).toContain('Security Check');
    expect(document.body.textContent).toContain('Send code to email');
    expect(document.querySelector('#code')).toBeNull();
    expect(document.querySelector('#email-mfa-code')).toBeNull();
  });

  it('redirects without a challenge when this session already has an email proof', async () => {
    getEmailMfaStatus.mockResolvedValue({
      enabled: true,
      email: 'm***@example.com',
      stale: false,
      proofValid: true,
    });

    await render();

    expect(replace).toHaveBeenCalledWith('/account');
    expect(document.querySelector('#email-mfa-code')).toBeNull();
  });

  it('sends a code, verifies it, and returns to the destination', async () => {
    searchParams.set('next', '/admin');
    getEmailMfaStatus.mockResolvedValue({
      enabled: true,
      email: 'm***@example.com',
      stale: false,
      proofValid: false,
    });
    getAAL.mockResolvedValue(noNativeFactor);
    listFactors.mockResolvedValue({ data: { all: [] }, error: null });
    sendEmailMfaCode.mockResolvedValue({ sent: true, email: 'm***@example.com' });
    verifyEmailMfaCode.mockResolvedValue({ success: true });

    await render();
    await clickButton('Send code to email');

    expect(sendEmailMfaCode).toHaveBeenCalledWith('step_up');
    expect(document.querySelector('#email-mfa-code')).not.toBeNull();

    await submitEmailCode('123456');

    expect(verifyEmailMfaCode).toHaveBeenCalledWith('123456');
    expect(replace).toHaveBeenCalledWith('/admin');
    expect(refresh).toHaveBeenCalled();
  });

  it('offers both methods when the account has an authenticator and email codes', async () => {
    getEmailMfaStatus.mockResolvedValue({
      enabled: true,
      email: 'm***@example.com',
      stale: false,
      proofValid: false,
    });
    getAAL.mockResolvedValue(stepUpNeeded);
    listFactors.mockResolvedValue({ data: { all: [TOTP] }, error: null });

    await render();

    expect(document.querySelector('#code')).not.toBeNull();
    expect(buttonByText('Email code')).toBeInstanceOf(HTMLButtonElement);

    await clickButton('Email code');

    expect(document.querySelector('#code')).toBeNull();
    expect(buttonByText('Send code to email')).toBeInstanceOf(HTMLButtonElement);
  });

  it('shows a send failure inside the email challenge and does not navigate', async () => {
    getEmailMfaStatus.mockResolvedValue({
      enabled: true,
      email: 'm***@example.com',
      stale: false,
      proofValid: false,
    });
    getAAL.mockResolvedValue(noNativeFactor);
    listFactors.mockResolvedValue({ data: { all: [] }, error: null });
    sendEmailMfaCode.mockResolvedValue({ error: 'Could not send the code.' });

    await render();
    await clickButton('Send code to email');

    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not send the code.'
    );
    expect(replace).not.toHaveBeenCalled();
  });
});
