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
 * liability.
 *
 * | Setting | Asserted | Why |
 * |---|---|---|
 * | `secret_scanning` | yes | free on public repositories |
 * | `secret_scanning_push_protection` | yes | blocks a push containing a recognized credential |
 * | `dependabot_security_updates` | yes | opens a PR when an advisory lands |
 * | `secret_scanning_non_provider_patterns` | no | GitHub Secret Protection |
 * | `secret_scanning_validity_checks` | no | GitHub Secret Protection |
 *
 * The two unasserted settings are reported, not failed. On a free public
 * repository the API accepts the PATCH and leaves them `disabled`; failing on
 * them would make this permanently red for a plan limitation rather than a
 * defect, which is the "gate nobody can fix" failure this repository avoids.
 * They are recorded in `docs/secrets-and-config.md` so the next reader does not
 * mistake the state for a failed update.
 *
 * **Unreadable is UNKNOWN, never clean.** `GET /repos/{owner}/{repo}` returns
 * `security_and_analysis` only to a token that can read repository
 * administration, so `GH_AUDIT_TOKEN` needs **Administration: read** as well as
 * `Actions: Secrets: read`. A 403, a missing field or a transport failure is
 * reported as UNKNOWN and exits 2 — the caller decides whether that fails the
 * run, exactly as it does for the secret stores.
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

const token = Bun.env.GH_TOKEN ?? Bun.env.GITHUB_TOKEN ?? '';
const repo = Bun.env.GH_REPO ?? '';

function unknown(reason) {
  console.log(`⚠️   UNKNOWN — ${reason}`);
  console.log('   Repository security settings are UNKNOWN, not clean.');
  process.exit(2);
}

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
  unknown(`the repository API is unreachable (${error instanceof Error ? error.message : error})`);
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

const drifted = [];
for (const [key, label] of REQUIRED) {
  const status = settings[key]?.status ?? 'missing';
  if (status !== 'enabled') drifted.push({ key, label, status });
}

for (const [key, label] of INFORMATIONAL) {
  const status = settings[key]?.status ?? 'missing';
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
console.log('   Re-enable them in Settings → Code security, then re-run this probe.');
process.exit(1);
