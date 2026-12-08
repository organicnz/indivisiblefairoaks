// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LogoutButton } from '@/components/account/LogoutButton';

const signOut = vi.hoisted(() => vi.fn());
const reset = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({ dataPoints: {} }),
}));

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({ auth: { signOut } }),
}));

vi.mock('@/lib/store/settings', () => ({
  useSettingsStore: { getState: () => ({ reset }) },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  signOut.mockReset();
  reset.mockReset();
  push.mockReset();
  refresh.mockReset();
  signOut.mockResolvedValue({ error: null });

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

async function renderButton() {
  await act(async () => {
    root.render(<LogoutButton />);
  });
}

function clickSignOut() {
  const button = [...document.querySelectorAll('button')].find((node) =>
    node.textContent?.includes('Sign Out Now')
  );
  if (!button) throw new Error('sign-out button is not rendered');
  act(() => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

describe('LogoutButton', () => {
  it('clears the store and leaves for home only after the session ends', async () => {
    await renderButton();
    clickSignOut();
    await act(async () => {
      await sleep(20);
    });

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows the failure and stays on the page when both sign-outs fail', async () => {
    signOut
      .mockResolvedValueOnce({ error: { message: 'server down' } })
      .mockResolvedValueOnce({ error: { message: 'storage blocked' } });

    await renderButton();
    clickSignOut();
    await act(async () => {
      await sleep(20);
    });

    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
    expect(reset).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      'Could not sign out. Check your connection and try again.'
    );
    expect(document.body.textContent).not.toContain('storage blocked');
    expect(document.querySelector('button')?.disabled).toBe(false);
  });
});
