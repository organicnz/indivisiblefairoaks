#!/usr/bin/env bun
/**
 * Repository security settings, asserted instead of remembered.
 *
 * Secret scanning, push protection and Dependabot security updates are GitHub
 * *settings*. They live in no file in this repository, so no diff, lint or
 * pre-commit hook can see them — and they were all off until 2026-12-01, on a
 * public repository that holds a Supabase service-role key and a Vercel token.
 * Nothing in the tree said so, and nothing would have noticed if one were
 * switched off again. That is the shape of every unasserted control this
 * repository has removed.
 *
 * This probe reads `security_and_analysis` from the repository API and fails
 * when a required setting is not `enabled`. It is **read-only**: there is no
 * mutation path, because a checker that can turn a security control off is a
 * liability. The desired state, and the one command that restores it, are in
 * `docs/secrets-and-config.md`.
 *
 * The two GitHub Secret Protection fields are reported, never failed: a free
 * public repository accepts the PATCH and leaves them `disabled`, so failing on
 * them would be a permanently red gate for a plan limitation rather than a
 * defect. Recording them is what stops the next reader mistaking the state for
 * a half-applied update.
 *
 * **Unreadable is UNKNOWN, never clean.** The field is returned only to a token
 * that can read repository administration, so `GH_AUDIT_TOKEN` needs
 * **Administration: read** for this probe. The same token serves the store
 * reconcilers, which is where its `Actions: Secrets: read` comes from; this
 * probe reads only the repository object. A 401/403/404, a missing field or a
 * transport failure exits 2; the caller decides whether that fails the run,
 * exactly as it does for the secret stores.
 *
 * Exit codes:
 *   0  every asserted setting is enabled
 *   1  drift — at least one asserted setting is not enabled
 *   2  UNKNOWN — the settings could not be read
 *
 * Usage:
 *   GH_TOKEN=… GH_REPO=owner/name bun scripts/check-github-security.mjs
 */
const API_VERSION = '2022-11-28';
const TIMEOUT_MS = 20_000;

/** Settings this probe fails on. */
const REQUIRED = [
  ['secret_scanning', 'secret scanning'],
  ['secret_scanning_push_protection', 'push protection'],
  ['dependabot_security_updates', 'Dependabot security updates'],
];

/** Settings reported for context but owned by a plan, not by this repository. */
const INFORMATIONAL = [
  ['secret_scanning_non_provider_patterns', 'non-provider patterns'],
  ['secret_scanning_validity_checks', 'validity checks'],
];

const statusOf = (settings, key) => settings?.[key]?.status ?? 'missing';

/**
 * Pure classifier, exported so the drift path can be tested without a token or
 * a repository whose settings are wrong.
 *
 * A missing setting is drift, not silence: `security_and_analysis` omitting a
 * key means the control is not there, which is exactly the state worth failing.
 *
 * @param {Record<string, { status?: string } | undefined> | undefined} settings
 * @returns {{ drifted: { key: string, label: string, status: string }[], reported: { key: string, label: string, status: string }[] }}
 */
export function classifySecuritySettings(settings) {
  const drifted = REQUIRED.filter(([key]) => statusOf(settings, key) !== 'enabled').map(
    ([key, label]) => ({ key, label, status: statusOf(settings, key) })
  );
  const reported = INFORMATIONAL.map(([key, label]) => ({
    key,
    label,
    status: statusOf(settings, key),
  }));
  return { drifted, reported };
}

function unknown(reason) {
  console.log(`⚠️   UNKNOWN — ${reason}`);
  console.log('   Repository security settings are UNKNOWN, not clean.');
  process.exit(2);
}

async function main() {
  const token = Bun.env.GH_TOKEN ?? Bun.env.GITHUB_TOKEN ?? '';
  const repo = Bun.env.GH_REPO ?? '';

  if (!token) unknown('GH_TOKEN (or GITHUB_TOKEN) is not set');
  if (!repo) unknown('GH_REPO is not set (expected owner/name)');

  let response;
  try {
    response = await fetch(`https://api.github.com/repos/${repo}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': API_VERSION,
        'User-Agent': 'indivisiblefairoaks-security-probe',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    unknown(
      `the repository API is unreachable (${error instanceof Error ? error.message : error})`
    );
  }

  if (response.status === 401 || response.status === 403 || response.status === 404) {
    unknown(
      `HTTP ${response.status} reading ${repo}. The token needs Administration: read ` +
        'to see security_and_analysis.'
    );
  }
  if (!response.ok) unknown(`HTTP ${response.status} reading ${repo}`);

  let repository;
  try {
    repository = await response.json();
  } catch {
    unknown('the repository API did not return JSON');
  }

  const settings = repository?.security_and_analysis;
  if (!settings || typeof settings !== 'object') {
    unknown(
      'the response carried no security_and_analysis; only a token with repository ' +
        'administration can read it'
    );
  }

  const { drifted, reported } = classifySecuritySettings(settings);
  for (const { label, status } of reported) {
    console.log(`   ${label}: ${status} (not asserted — GitHub Secret Protection)`);
  }

  if (drifted.length === 0) {
    console.log(
      `✔  Repository security: ${REQUIRED.map(([, label]) => label).join(', ')} are enabled on ${repo}.`
    );
    process.exit(0);
  }

  console.log('');
  console.log(`✖  Repository security settings have drifted on ${repo}:`);
  for (const { key, label, status } of drifted) {
    console.log(`   ${label} (${key}): ${status}, expected enabled`);
  }
  console.log('');
  console.log(
    '   Re-enable them with the PATCH recorded in docs/secrets-and-config.md, then re-run.'
  );
  process.exit(1);
}

if (import.meta.main) await main();
