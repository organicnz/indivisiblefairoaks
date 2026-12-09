// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaSettingsErrorBoundary } from '@/components/account/MfaSettingsErrorBoundary';

const reportBoundaryError = vi.hoisted(() => vi.fn());

vi.mock('@/lib/report-boundary-error', () => ({ reportBoundaryError }));

// The header renders a DataPoint, whose hook would otherwise start a live
// group fetch in this crash-only test.
vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({ dataPoints: {}, get: () => '' }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Boom(): never {
  throw new Error('panel exploded');
}

describe('MfaSettingsErrorBoundary', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    reportBoundaryError.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders the panel when the panel does not throw', async () => {
    await act(async () => {
      root.render(
        <MfaSettingsErrorBoundary>
          <p>Panel content</p>
        </MfaSettingsErrorBoundary>
      );
    });

    expect(container.textContent).toContain('Panel content');
  });

  it('replaces a crashed panel with a visible, recoverable error state', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await act(async () => {
      root.render(
        <MfaSettingsErrorBoundary required>
          <Boom />
        </MfaSettingsErrorBoundary>
      );
    });

    expect(container.querySelector('[data-testid="mfa-settings-error"]')).not.toBeNull();
    expect(container.textContent).toContain('Two-Factor Authentication');
    expect(container.textContent).toContain('Required for administrators');
    expect(container.textContent).toContain('Could not load your two-factor settings');
    expect(container.textContent).toContain('Your authenticators were not changed');
    expect(container.textContent).toContain('Reload settings');
    expect(reportBoundaryError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'panel exploded' }),
      expect.objectContaining({ componentStack: expect.any(String) })
    );

    consoleError.mockRestore();
  });
});
