#!/usr/bin/env bun
/**
 * The read-only Vercel REST call the secrets audit still needs.
 *
 * Vercel no longer builds or serves this app: production is the self-hosted
 * Podman host ([docs/ops/self-hosted-backend.md](../docs/ops/self-hosted-backend.md)),
 * and the deployment client, deploy checker, preflight and CLI workflows were
 * removed on 2026-12-07. One thing is still useful — reading the project's
 * environment *names* so `secrets-audit.mjs` can compare the declared contract
 * against the store that predates the move.
 *
 * The CLI is not an option on a runner: it requires `vercel link` state that
 * must not exist there. This is the REST path that already worked.
 *
 * Read-only, by construction: the only request is a GET, and the env endpoint
 * redacts secret-typed values, so this cannot leak a credential even in
 * principle.
 *
 * `VERCEL_TOKEN` is the secret; `VERCEL_PROJECT_ID` / `VERCEL_ORG_ID` are
 * *public* identifiers and belong in the repository **variables** store, never
 * in secrets. They are declared in `scripts/ci-env.mjs` and injected by the
 * workflows.
 */

const API_BASE = 'https://api.vercel.com';

export class VercelApiError extends Error {
  // Plain property access, not a destructuring default: `status = null` with no
  // annotation infers the literal type `null`, so a caller passing
  // `{ status: 502 }` is type-errored.
  constructor(message, options = {}) {
    super(message);
    this.name = 'VercelApiError';
    this.status = options.status ?? null;
    if (options.cause) this.cause = options.cause;
  }
}

/**
 * Read the project's environment variable *names* and types.
 *
 * Returns `{ plain, secret, unknown }`. The endpoint redacts secret-typed
 * values, so this cannot leak a credential.
 */
export async function probeEnv(projectId, teamId, token) {
  const params = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
  const res = await fetch(
    `${API_BASE}/v9/projects/${encodeURIComponent(projectId)}/env${params}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new VercelApiError(`vercel env API ${res.status}`, { status: res.status });
  const body = await res.json();
  const out = { plain: [], secret: [], unknown: [] };
  for (const e of body.envs ?? []) {
    const t = String(e.type ?? '').toLowerCase();
    if (t === 'secret' || t === 'encrypted' || t === 'sensitive') out.secret.push(e.key);
    else if (t === 'plain') out.plain.push(e.key);
    else out.unknown.push(e.key);
  }
  return out;
}
