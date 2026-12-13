// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLinkGate } from '@/components/admin/editorial/useLinkGate';

/**
 * The shared gate's own contract.
 *
 * Every editor drives this hook, so its behaviour is pinned once here: a broken
 * link holds the write, the banner's override runs the held write exactly once,
 * a check that cannot run fails open, a second press during a check does not
 * start a second one, the surface is told when a write is waiting, and a result
 * that lands after a clear cannot arm the next document.
 */

const checkContentLinks = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock('@/lib/actions/content-links', () => ({ checkContentLinks }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BODY = '<p>Read <a href="/not-a-page">the plan</a>.</p>';
const BROKEN = { href: '/not-a-page', text: 'the plan', path: '/not-a-page' };

function Probe({
  write,
  onPendingChange,
}: {
  write: () => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const gate = useLinkGate({ body: BODY, slug: 'meeting-notes', onPendingChange });
  return (
    <div>
      <button type="button" onClick={() => void gate.request('publish', write)}>
        request
      </button>
      <button type="button" onClick={gate.confirm}>
        confirm
      </button>
      <span data-testid="pending">{String(gate.pending)}</span>
      <span data-testid="checking">{String(gate.checking)}</span>
      <span data-testid="intent">{gate.intent ?? 'none'}</span>
      {gate.broken.map((link) => (
        <span key={link.path} data-testid="link">
          {link.path} — {link.text}
        </span>
      ))}
    </div>
  );
}

describe('useLinkGate', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    checkContentLinks.mockReset();
    toast.error.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (write: () => void, onPendingChange?: (pending: boolean) => void) => {
    act(() => {
      root.render(<Probe write={write} onPendingChange={onPendingChange} />);
    });
  };

  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label
    ) as HTMLButtonElement;

  const read = (testId: string) => container.querySelector(`[data-testid="${testId}"]`);

  it('holds the write, names the link, and runs the write on confirm exactly once', async () => {
    const write = vi.fn();
    const pending = vi.fn();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [BROKEN], checked: 1 } });
    render(write, pending);

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, 'meeting-notes');
    expect(write).not.toHaveBeenCalled();
    expect(read('pending')?.textContent).toBe('true');
    expect(read('intent')?.textContent).toBe('publish');
    expect(read('link')?.textContent).toContain('/not-a-page');
    expect(read('link')?.textContent).toContain('the plan');
    expect(pending).toHaveBeenLastCalledWith(true);

    await act(async () => {
      button('confirm').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(write).toHaveBeenCalledTimes(1);
    expect(read('pending')?.textContent).toBe('false');
    expect(pending).toHaveBeenLastCalledWith(false);
    // A second confirm has nothing left to run.
    act(() => {
      button('confirm').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('writes at once when every link resolves', async () => {
    const write = vi.fn();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 2 } });
    render(write);

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(write).toHaveBeenCalledTimes(1);
    expect(read('pending')?.textContent).toBe('false');
  });

  it('fails open with a toast when the check cannot run', async () => {
    const write = vi.fn();
    checkContentLinks.mockResolvedValue({ success: false, error: 'Could not check links: boom' });
    render(write);

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(write).toHaveBeenCalledTimes(1);
    expect(String(toast.error.mock.calls[0]?.[0])).toContain('Writing without the link check');
  });

  it('runs one check and one write when the button is pressed twice', async () => {
    const write = vi.fn();
    let resolveCheck: (value: unknown) => void = () => {};
    checkContentLinks.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCheck = resolve;
        })
    );
    render(write);

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(read('checking')?.textContent).toBe('true');

    await act(async () => {
      resolveCheck({ success: true, data: { broken: [], checked: 1 } });
    });

    expect(write).toHaveBeenCalledTimes(1);
    expect(read('checking')?.textContent).toBe('false');
  });

  it('drops an in-flight result and lets the next document start its own check', async () => {
    const write = vi.fn();
    const resolvers: Array<(value: unknown) => void> = [];
    checkContentLinks.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        })
    );
    function ReopenProbe() {
      const gate = useLinkGate({ body: BODY, slug: 'meeting-notes' });
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              void gate.request('send', write);
            }}
          >
            request
          </button>
          <button type="button" onClick={gate.clear}>
            clear
          </button>
          <span data-testid="pending">{String(gate.pending)}</span>
          <span data-testid="intent">{gate.intent ?? 'none'}</span>
          <span data-testid="checking">{String(gate.checking)}</span>
        </div>
      );
    }
    act(() => {
      root.render(<ReopenProbe />);
    });

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(resolvers).toHaveLength(1);

    // The surface opens another document. The old check is still in flight.
    act(() => {
      button('clear').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(read('checking')?.textContent).toBe('false');

    // The new document can start a check at once; the old one must not block it.
    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(resolvers).toHaveLength(2);

    // The first result lands for a document that is no longer open.
    await act(async () => {
      resolvers[0]?.({ success: true, data: { broken: [BROKEN], checked: 1 } });
    });
    expect(read('pending')?.textContent).toBe('false');
    expect(read('intent')?.textContent).toBe('none');
    expect(read('checking')?.textContent).toBe('true');
    expect(write).not.toHaveBeenCalled();

    // The current document's clean result still runs its write.
    await act(async () => {
      resolvers[1]?.({ success: true, data: { broken: [], checked: 1 } });
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(read('checking')?.textContent).toBe('false');
  });

  it('drops a held write when the surface clears the banner', async () => {
    const write = vi.fn();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [BROKEN], checked: 1 } });
    function ClearingProbe() {
      const gate = useLinkGate({ body: BODY, slug: 'meeting-notes' });
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              void gate.request('save', write);
            }}
          >
            request
          </button>
          <button type="button" onClick={gate.clear}>
            clear
          </button>
          <span data-testid="pending">{String(gate.pending)}</span>
        </div>
      );
    }
    act(() => {
      root.render(<ClearingProbe />);
    });

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(read('pending')?.textContent).toBe('true');

    act(() => {
      button('clear').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(read('pending')?.textContent).toBe('false');
    expect(write).not.toHaveBeenCalled();
  });

  it('runs the override write only from the banner, never from a clean check', async () => {
    const write = vi.fn();
    const override = vi.fn();
    function OverrideProbe() {
      const gate = useLinkGate({ body: BODY, slug: 'meeting-notes' });
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              void gate.request('save', write, override);
            }}
          >
            request
          </button>
          <button type="button" onClick={gate.confirm}>
            confirm
          </button>
          <span data-testid="pending">{String(gate.pending)}</span>
        </div>
      );
    }
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [BROKEN], checked: 1 } });
    act(() => {
      root.render(<OverrideProbe />);
    });

    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(read('pending')?.textContent).toBe('true');

    await act(async () => {
      button('confirm').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(override).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();

    // A clean check runs the plain write; the override stays with the banner.
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 1 } });
    await act(async () => {
      button('request').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(override).toHaveBeenCalledTimes(1);
  });
});
