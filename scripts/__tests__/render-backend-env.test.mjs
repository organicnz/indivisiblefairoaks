// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  countSourceContractKeys,
  prepareBackendEnv,
  renderBackendEnv,
} from '../render-backend-env.mjs';

const SOURCE = `# local development
NEXT_PUBLIC_SITE_URL=http://localhost:3031
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_quoted"
SUPABASE_SECRET_KEY=sb_secret_value
CRON_SECRET=0123456789abcdef
LOCAL_ONLY_TOKEN=must-not-leak
EDITOR_SESSION_TOKEN=must-not-leak
E2E_ADMIN_PASSWORD=must-not-leak
NOT_IN_THE_CONTRACT=also-not
`;

describe('renderBackendEnv', () => {
  it('keeps the contract keys and drops local-only credentials', () => {
    const out = renderBackendEnv(SOURCE, 'https://backend.tailnet-7aa4.ts.net');

    expect(out).toContain('NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co');
    expect(out).toContain('SUPABASE_SECRET_KEY=sb_secret_value');
    expect(out).toContain('CRON_SECRET=0123456789abcdef');
    expect(out).not.toContain('LOCAL_ONLY_TOKEN');
    expect(out).not.toContain('EDITOR_SESSION_TOKEN');
    expect(out).not.toContain('E2E_ADMIN_PASSWORD');
    expect(out).not.toContain('NOT_IN_THE_CONTRACT');
  });

  it('replaces the local site URL with the deployment origin', () => {
    const out = renderBackendEnv(SOURCE, 'https://backend.tailnet-7aa4.ts.net');

    expect(out).toContain('NEXT_PUBLIC_SITE_URL=https://backend.tailnet-7aa4.ts.net');
    expect(out).not.toContain('localhost:3031');
  });

  it('adds the site URL when the source does not have one', () => {
    const out = renderBackendEnv('SUPABASE_SECRET_KEY=value\n', 'https://test.example.org');

    expect(out).toContain('NEXT_PUBLIC_SITE_URL=https://test.example.org');
  });

  it('preserves quoted values and the order of the first occurrence', () => {
    const out = renderBackendEnv(SOURCE, 'https://test.example.org');
    const keys = out
      .trim()
      .split('\n')
      .map((line) => line.slice(0, line.indexOf('=')));

    expect(out).toContain('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_quoted"');
    expect(keys.slice(0, 3)).toEqual([
      'NEXT_PUBLIC_SITE_URL',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    ]);
  });

  it('uses the last duplicate, matching dotenv precedence', () => {
    const out = renderBackendEnv(
      'CRON_SECRET=first\nCRON_SECRET=second\n',
      'https://test.example.org'
    );

    expect(out).toContain('CRON_SECRET=second');
    expect(out).not.toContain('CRON_SECRET=first');
  });

  it('requires a site URL', () => {
    expect(() => renderBackendEnv(SOURCE, '')).toThrow(/site URL/);
  });

  it('counts source keys and ignores the injected origin', () => {
    expect(countSourceContractKeys(SOURCE)).toBe(4);
    expect(countSourceContractKeys('NEXT_PUBLIC_SITE_URL=http://localhost:3031\n')).toBe(0);
  });

  it('refuses an empty or origin-only source', () => {
    expect(() => prepareBackendEnv('', 'https://test.example.org')).toThrow(
      /missing a non-empty value/
    );
    expect(() =>
      prepareBackendEnv('NEXT_PUBLIC_SITE_URL=http://localhost:3031\n', 'https://test.example.org')
    ).toThrow(/missing a non-empty value/);
  });

  it('does not count empty or whitespace-only values as configuration', () => {
    const empty = 'NEXT_PUBLIC_SUPABASE_URL=\nSUPABASE_SECRET_KEY=   \n';

    expect(countSourceContractKeys(empty)).toBe(0);
    expect(() => prepareBackendEnv(empty, 'https://test.example.org')).toThrow(
      /missing a non-empty value/
    );
  });

  it('does not count quoted-empty values as configuration', () => {
    expect(countSourceContractKeys('SUPABASE_SECRET_KEY=""\nCRON_SECRET=\'\'  \n')).toBe(0);
  });

  it('rejects a duplicate whose last value is empty', () => {
    const source = `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=pk
SUPABASE_SECRET_KEY=sk
CRON_SECRET=0123456789abcdef
`;

    expect(countSourceContractKeys(source)).toBe(3);
    expect(() => prepareBackendEnv(source, 'https://test.example.org')).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/
    );
  });

  it('rejects a source that only has an optional contract key', () => {
    expect(() =>
      prepareBackendEnv('RESEND_FROM_EMAIL=ops@example.org\n', 'https://test.example.org')
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it('prepares a usable source', () => {
    const out = prepareBackendEnv(SOURCE, 'https://test.example.org');

    expect(out).toContain('SUPABASE_SECRET_KEY=sb_secret_value');
    expect(out).toContain('NEXT_PUBLIC_SITE_URL=https://test.example.org');
  });
});
