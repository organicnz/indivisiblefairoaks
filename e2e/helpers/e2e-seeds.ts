import path from 'node:path';

/**
 * Freshness flag for the seeded admin grant, shared between the setup project
 * and its consumers without importing a test file (importing auth.setup.ts
 * would register its tests a second time).
 *
 * Written by e2e/auth.setup.ts when e2e-admin signs in but is not an admin,
 * removed when the seed verifies. The consuming suite checks it in a
 * beforeEach — not at load time, because workers load spec files before the
 * setup project finishes, so a load-time read would race the writer.
 */
export const GRANT_MARKER = path.join(import.meta.dirname, '..', '.auth', 'no-admin-grant');

/**
 * Written when e2e-admin signs in but the fixture cannot answer its TOTP gate:
 * a verified factor is absent, or the factor exists and
 * E2E_ADMIN_TOTP_SECRET is unset. The setup reports that as an incomplete
 * fixture and skips the browser admin suite rather than weakening the gate.
 * Removed when the setup reaches the rendered admin surfaces.
 */
export const MFA_ENROLLMENT_MARKER = path.join(import.meta.dirname, '..', '.auth', 'no-admin-mfa');
