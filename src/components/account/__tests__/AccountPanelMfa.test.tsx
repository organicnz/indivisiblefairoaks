// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AccountPanel } from '@/components/account/AccountPanel';

/**
 * The account page renders the MFA section on the server.
 *
 * This is the regression that matters for the production blank section: the
 * old `dynamic(..., { ssr: false })` boundary emitted only an `aria-hidden`
 * skeleton, so a chunk that never loaded left no heading and no error. The
 * static render below asserts the heading, role policy and visible loading
 * state are in the first HTML response.
 *
 * `UserSettings` and the logout control are unrelated client islands, and the
 * interactive MFA panel is replaced by a marker; the server pass deliberately
 * renders `MfaPanelLoading`, not the browser-only panel.
 */
vi.mock('@/components/account/UserSettings', () => ({ UserSettings: () => null }));
vi.mock('@/components/account/LogoutButton', () => ({ LogoutButton: () => null }));
vi.mock('@/components/account/MfaSettings', () => ({
  MfaSettings: () => <div>interactive mfa panel</div>,
}));

const BASE_PROPS = {
  email: 'admin@example.com',
  returnTo: '/account?tab=settings',
  dataPoints: {},
};

describe('AccountPanel MFA section', () => {
  it('server-renders the administrator heading, policy and visible loading fallback', () => {
    const html = renderToStaticMarkup(<AccountPanel {...BASE_PROPS} autoEnroll isAdmin={true} />);

    expect(html).toContain('Two-Factor Authentication');
    expect(html).toContain('Required for administrators');
    expect(html).toContain('Administrator accounts must keep two-factor authentication on');
    expect(html).toContain('data-testid="mfa-settings-loading"');
    expect(html).toContain('Loading two-factor settings');
    expect(html).not.toContain('data-testid="mfa-settings-error"');
    expect(html).not.toContain('interactive mfa panel');
  });

  it('server-renders the member heading and optional policy', () => {
    const html = renderToStaticMarkup(
      <AccountPanel {...BASE_PROPS} email="member@example.com" autoEnroll={false} isAdmin={false} />
    );

    expect(html).toContain('Two-Factor Authentication');
    expect(html).toContain('Optional for your account');
    expect(html).not.toContain('Required for administrators');
    expect(html).toContain('data-testid="mfa-settings-loading"');
  });

  it('does not let the production seed subtitle replace the role policy', () => {
    const html = renderToStaticMarkup(
      <AccountPanel
        {...BASE_PROPS}
        dataPoints={{ 'account.mfa.subtitle': 'Secure your account with TOTP' }}
        autoEnroll
        isAdmin={true}
      />
    );

    expect(html).toContain('Required for administrators');
    expect(html).not.toContain('Secure your account with TOTP');
  });
});
