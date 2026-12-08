// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountButton } from '@/components/layout/AccountButton';

const signOut = vi.hoisted(() => vi.fn());
const getSession = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({ toast: { error: toastError } }));

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({ dataPoints: {} }),
}));

vi.mock('@/lib/supabase-auth-cookie', () => ({
  hasSupabaseAuthCookie: () => true,
}));

vi.mock('@/lib/supabase', () => ({
  createClient: () => ({
    auth: {
      getSession,
      signOut,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  }),
}));

/**
 * The real dropdown needs pointer capture and a portal, neither of which jsdom
 * implements. The sign-out decision lives in the item's onClick, so these
 * passthrough stand-ins exercise the component logic without testing Radix.
 */
vi.mock('@radix-ui/react-dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({
    children,
    onClick,
    'aria-label': ariaLabel,
  }: {
    children?: ReactNode;
    onClick?: () => void;
    'aria-label'?: string;
  }) => (
    <button type="button" aria-label={ariaLabel} onClick={onClick}>
      {children}
    </button>
  ),
  DropdownMenuContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  signOut.mockReset();
  getSession.mockReset().mockResolvedValue({
    data: { session: { user: { email: 'volunteer@example.com' } } },
  });
  toastError.mockReset();

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

async function renderMenu() {
  await act(async () => {
    root.render(<AccountButton variant="block" />);
    await sleep(20);
  });
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-label^="User menu"]');
  if (!trigger) throw new Error('the signed-in menu trigger is not rendered');
  act(() => trigger.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

function clickSignOut() {
  const item = [...document.querySelectorAll('button')].find(
    (node) => node.textContent?.trim() === 'Sign Out'
  );
  if (!item) throw new Error('the Sign Out item is not rendered');
  act(() => item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
}

describe('AccountButton sign-out', () => {
  it('surfaces a failed sign-out instead of silently staying signed in', async () => {
    signOut
      .mockResolvedValueOnce({ error: { message: 'server down' } })
      .mockResolvedValueOnce({ error: { message: 'storage blocked' } });

    await renderMenu();
    clickSignOut();
    await act(async () => {
      await sleep(20);
    });

    expect(signOut).toHaveBeenNthCalledWith(1);
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
    expect(toastError).toHaveBeenCalledWith(
      'Could not sign out. Check your connection and try again.'
    );
    // The failure stays on the page; a redirect would claim success.
    expect(window.location.pathname).toBe('/');
  });
});
