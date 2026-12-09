/**
 * The seeded member fixture.
 *
 * `scripts/seed-e2e-users.mjs` creates this account with no MFA factor. It is
 * separate from the admin fixture because the account panel shows different
 * policy for each role, and the member needs no TOTP challenge. Both values are
 * optional; the account-load spec skips its member case when they are absent.
 */
export const MEMBER_EMAIL = Bun.env.E2E_MEMBER_EMAIL;
export const MEMBER_PASSWORD = Bun.env.E2E_MEMBER_PASSWORD;
