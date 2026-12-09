// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MfaSettingsPanel } from '@/components/account/MfaSettingsPanel';

// The interactive panel is replaced by a marker; this test owns the mount
// gate, not the factor query that MfaSettings.test.tsx already covers.
vi.mock('@/components/account/MfaSettings', () => ({
  MfaSettings: () => <div data-testid="mfa-settings-ready">interactive panel</div>,
}));

// MfaPanelLoading renders the shared header, whose DataPoint would otherwise
// start a live group fetch in this mount-only test.
vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({ dataPoints: {}, get: () => '' }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('MfaSettingsPanel', () => {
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
  });

  it('serves the visible fallback and then swaps in the real panel after mount', async () => {
    const html = renderToStaticMarkup(<MfaSettingsPanel required />);
    expect(html).toContain('data-testid="mfa-settings-loading"');
    expect(html).toContain('Two-Factor Authentication');
    expect(html).toContain('Required for administrators');
    expect(html).toContain('Loading two-factor settings');
    expect(html).not.toContain('mfa-settings-ready');

    await act(async () => {
      root.render(<MfaSettingsPanel required />);
    });

    expect(container.querySelector('[data-testid="mfa-settings-ready"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mfa-settings-loading"]')).toBeNull();
    expect(container.textContent).toContain('interactive panel');
  });
});
