// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { classifySecuritySettings } from '../../../scripts/check-github-security.mjs';

/**
 * The probe's live paths are a 200 with everything enabled and a 4xx without
 * administration scope. The one that matters most — a control that has been
 * switched off — cannot be produced against this repository without turning a
 * control off, so it is asserted against the pure classifier instead.
 */

const ENABLED = {
  secret_scanning: { status: 'enabled' },
  secret_scanning_push_protection: { status: 'enabled' },
  dependabot_security_updates: { status: 'enabled' },
  secret_scanning_non_provider_patterns: { status: 'disabled' },
  secret_scanning_validity_checks: { status: 'disabled' },
};

describe('repository security settings', () => {
  it('passes when every asserted control is enabled', () => {
    expect(classifySecuritySettings(ENABLED).drifted).toEqual([]);
  });

  it('fails a control that has been switched off', () => {
    const settings = {
      ...ENABLED,
      secret_scanning_push_protection: { status: 'disabled' },
    };
    expect(classifySecuritySettings(settings).drifted).toEqual([
      { key: 'secret_scanning_push_protection', label: 'push protection', status: 'disabled' },
    ]);
  });

  it('treats a missing setting as drift rather than silence', () => {
    const settings = { ...ENABLED, dependabot_security_updates: undefined };
    expect(classifySecuritySettings(settings).drifted).toEqual([
      {
        key: 'dependabot_security_updates',
        label: 'Dependabot security updates',
        status: 'missing',
      },
    ]);
  });

  it('reports the plan-limited controls without failing on them', () => {
    const result = classifySecuritySettings(ENABLED);
    expect(result.drifted).toEqual([]);
    expect(result.reported.map((entry) => entry.status)).toEqual(['disabled', 'disabled']);
  });
});
