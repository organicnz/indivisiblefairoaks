// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePasswordUpdate } from '@/components/account/use-password-update';

const getSession = vi.hoisted(() => vi.fn());
const getAuthenticatorAssuranceLevel = vi.hoisted(() => vi.fn());
const listFactors = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push, refresh }),
}));

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({ dataPoints: {} }),
}));

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    auth: {
      getSession,
      mfa: { getAuthenticatorAssuranceLevel, listFactors },
    },
  }),
}));

vi.mock('@/app/account/update-password/actions', () => ({
  updatePasswordAction: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SESSION = { data: { session: { access_token: 'token' } } };
const TOTP = { id: 'factor-1', status: 'verified', factor_type: 'totp' };

function Harness() {
  const update = usePasswordUpdate();
  return (
    <div>
      <output data-testid="ready">{String(update.sessionReady)}</output>
      <output data-testid="needs-step-up">{String(update.needsStepUp)}</output>
      <output data-testid="status">{update.status}</output>
      <output data-testid="message">{update.message}</output>
    </div>
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let container: HTMLDivElement;
let root: Root;

function text(testId: string) {
  return document.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';
}

beforeEach(() => {
  getSession.mockReset().mockResolvedValue(SESSION);
  getAuthenticatorAssuranceLevel
    .mockReset()
    .mockResolvedValue({ data: { currentLevel: 'aal2', nextLevel: 'aal2' }, error: null });
  listFactors.mockReset().mockResolvedValue({ data: { all: [TOTP] }, error: null });
  replace.mockReset();
  push.mockReset();
  refresh.mockReset();

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

async function render() {
  await act(async () => {
    root.render(<Harness />);
    await sleep(30);
  });
}

describe('usePasswordUpdate checks', () => {
  it('sends an expired or used link to the sign-in explanation', async () => {
    getSession.mockResolvedValue({ data: { session: null } });

    await render();

    expect(replace).toHaveBeenCalledWith('/login?error=reset_link_expired');
    expect(text('ready')).toBe('false');
  });

  it('treats a refresh failure as a retryable fault, not an expired link', async () => {
    getSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'refresh failed' },
    });

    await render();

    expect(replace).not.toHaveBeenCalled();
    expect(text('ready')).toBe('true');
    expect(text('needs-step-up')).toBe('false');
    expect(text('message')).toContain('We could not check your reset link');
    expect(getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });

  it('stops waiting after ten seconds when the session read never settles', async () => {
    vi.useFakeTimers();
    try {
      getSession.mockReturnValue(new Promise(() => {}));

      await act(async () => {
        root.render(<Harness />);
        await Promise.resolve();
      });
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });

      expect(text('ready')).toBe('true');
      expect(text('needs-step-up')).toBe('false');
      expect(text('message')).toContain('We could not check your reset link');
      expect(getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the spinner and explains a rejected session read', async () => {
    getSession.mockRejectedValue(new Error('offline'));

    await render();

    expect(text('ready')).toBe('true');
    expect(text('needs-step-up')).toBe('false');
    expect(text('status')).toBe('error');
    expect(text('message')).toContain('We could not check your reset link');
    expect(replace).not.toHaveBeenCalled();
    // The form is already the fallback; a later MFA answer must not swap it out
    // and discard what the volunteer has typed. The server action still gates.
    expect(getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });

  it('leaves the spinner when the assurance-level read rejects', async () => {
    getAuthenticatorAssuranceLevel.mockRejectedValue(new Error('offline'));

    await render();

    expect(text('ready')).toBe('true');
    expect(text('needs-step-up')).toBe('false');
    expect(text('message')).toContain('We could not check your security settings');
  });

  it('treats an error result from the assurance read as a fault, not a pass', async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: null,
      error: { message: 'blip' },
    });

    await render();

    expect(text('needs-step-up')).toBe('false');
    expect(text('message')).toContain('We could not check your security settings');
  });

  it('treats an error result from the factor read as a fault', async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: 'aal1', nextLevel: 'aal2' },
      error: null,
    });
    listFactors.mockResolvedValue({ data: null, error: { message: 'blip' } });

    await render();

    expect(text('needs-step-up')).toBe('false');
    expect(text('message')).toContain('We could not check your security settings');
  });

  it('stops waiting after ten seconds when the assurance read never settles', async () => {
    vi.useFakeTimers();
    try {
      getAuthenticatorAssuranceLevel.mockReturnValue(new Promise(() => {}));

      await act(async () => {
        root.render(<Harness />);
        await Promise.resolve();
      });
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });

      expect(text('ready')).toBe('true');
      expect(text('needs-step-up')).toBe('false');
      expect(text('message')).toContain('We could not check your security settings');
    } finally {
      vi.useRealTimers();
    }
  });

  it('requires the challenge for an enrolled AAL1 session', async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: 'aal1', nextLevel: 'aal2' },
      error: null,
    });

    await render();

    expect(text('needs-step-up')).toBe('true');
    expect(listFactors).toHaveBeenCalledTimes(1);
  });

  it('does not challenge an account with no verified TOTP factor', async () => {
    getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: 'aal1', nextLevel: 'aal2' },
      error: null,
    });
    listFactors.mockResolvedValue({ data: { all: [] }, error: null });

    await render();

    expect(text('needs-step-up')).toBe('false');
  });

  it('does not read factors when the session is already AAL2', async () => {
    await render();

    expect(text('needs-step-up')).toBe('false');
    expect(listFactors).not.toHaveBeenCalled();
  });
});
