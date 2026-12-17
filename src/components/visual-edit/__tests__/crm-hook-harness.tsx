import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

export interface CrmHookHarness<T> {
  readonly current: T;
  readonly container: HTMLDivElement | null;
  mount: () => Promise<void>;
  rerender: () => Promise<void>;
  flush: () => Promise<void>;
  unmount: () => void;
}

function HookProbe<T>({
  readHook,
  render,
  onValue,
}: {
  readHook: () => T;
  render?: (hook: T) => ReactNode;
  onValue: (hook: T) => void;
}) {
  const hook = readHook();
  onValue(hook);
  return render ? render(hook) : null;
}

/**
 * Shared React root harness for the CRM panel hook tests. It mounts the hook in
 * a jsdom root, flushes effects and microtasks, and exposes the latest render's
 * value without duplicating root lifecycle code in every test file.
 */
export function createCrmHookHarness<T>(
  useHook: () => T,
  render?: (hook: T) => ReactNode
): CrmHookHarness<T> {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let current!: T;

  async function flush() {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  async function mount() {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <HookProbe
          readHook={useHook}
          render={render}
          onValue={(hook) => {
            current = hook;
          }}
        />
      );
    });
    await flush();
  }

  async function rerender() {
    await act(async () => {
      root?.render(
        <HookProbe
          readHook={useHook}
          render={render}
          onValue={(hook) => {
            current = hook;
          }}
        />
      );
    });
    await flush();
  }

  function unmount() {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  }

  return {
    get current() {
      return current;
    },
    get container() {
      return container;
    },
    mount,
    rerender,
    flush,
    unmount,
  };
}
