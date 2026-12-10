// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION = readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261210120000_email_mfa.sql'),
  'utf8'
);
const AUDIT_MIGRATION = readFileSync(
  path.join(process.cwd(), 'supabase/migrations/20261210121000_admin_audit_email_mfa_level.sql'),
  'utf8'
);

describe('email MFA migration', () => {
  it('keeps challenge hashes service-role-only', () => {
    expect(MIGRATION).toMatch(
      /revoke all on table public\.email_mfa_challenges from anon, authenticated;/
    );
    expect(MIGRATION).toMatch(/grant all on table public\.email_mfa_challenges to service_role;/);
  });

  it('permits only the owning session to read a proof', () => {
    expect(MIGRATION).toMatch(/grant select on table public\.email_mfa_proofs to authenticated;/);
    expect(MIGRATION).toMatch(/user_id = \(select auth\.uid\(\)\)/);
    expect(MIGRATION).toMatch(/session_id = \(select auth\.jwt\(\) ->> 'session_id'\)/);
    expect(MIGRATION).toMatch(/expires_at > now\(\)/);
  });

  it('allows at most one active challenge per user', () => {
    expect(MIGRATION).toMatch(
      /create unique index if not exists email_mfa_challenges_one_active_idx[\s\S]*?\(user_id\)[\s\S]*?where consumed_at is null;/
    );
  });

  it('consumes a challenge atomically and counts five wrong attempts', () => {
    expect(MIGRATION).toMatch(/create or replace function public\.consume_email_mfa_challenge/);
    expect(MIGRATION).toMatch(/security definer/);
    expect(MIGRATION).toMatch(/for update;/);
    expect(MIGRATION).toMatch(/attempts >= 5/);
    expect(MIGRATION).toMatch(/code_hash is distinct from p_code_hash/);
    expect(MIGRATION).toMatch(/set consumed_at = now\(\)/);
  });

  it('extends the admin audit check with the app-owned email level', () => {
    expect(AUDIT_MIGRATION).toMatch(
      /check \(mfa_level in \('aal1', 'aal2', 'email', 'unknown'\)\)/
    );
  });
});
