#!/usr/bin/env bun
/**
 * Read-only preflight for a Vercel *target* project, used before cutting a
 * migration over to it.
 *
 *   VERCEL_TARGET_TOKEN=… \
 *   VERCEL_TARGET_PROJECT_ID=prj_… \
 *   VERCEL_TARGET_ORG_ID=team_… \
 *   bun scripts/vercel-target-preflight.mjs --domain=test.example.org
 *
 * Exit codes: 0 ready, 1 the target was read but is not ready, 2 credentials or
 * scope could not be read. See `docs/ops/vercel-account-migration.md`.
 *
 * ## Why the TARGET_ names
 *
 * `scripts/vercel-api.mjs` and the workflows already use `VERCEL_TOKEN`,
 * `VERCEL_PROJECT_ID` and `VERCEL_ORG_ID` for the *current* project, and Bun
 * loads `.env.local` automatically. Reusing those names would make "forgot to
 * export the target token" silently preflight the blocked project and pass.
 * The TARGET_ names cannot collide with a value already in `.env.local`, so a
 * missing target credential fails closed.
 *
 * ## Read-only
 *
 * Every call is a GET in `scripts/vercel-api.mjs`. This script sets nothing,
 * deploys nothing and prints no secret value: the env API redacts secret-typed
 * values, and the only plain value it reads is compared and reduced to a
 * hostname.
 */

import { resolve } from 'node:path';
import {
  getProject,
  getProjectEnv,
  listProjectDomains,
  VercelApiError,
} from './vercel-api.mjs';
import {
  classifyDomains,
  classifyEnvironment,
  classifyProject,
  formatReport,
} from './vercel-preflight-lib.mjs';

const argv = Bun.argv.slice(2);

function option(name, fallback = '') {
  const prefix = `--${name}=`;
  const inline = argv.find((a) => a.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = argv.indexOf(`--${name}`);
  if (index !== -1) return argv[index + 1] ?? '';
  return fallback;
}

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`Vercel target preflight (read-only)

  VERCEL_TARGET_TOKEN=… VERCEL_TARGET_PROJECT_ID=prj_… \\
  VERCEL_TARGET_ORG_ID=team_… bun scripts/vercel-target-preflight.mjs [options]

Options:
  --domain=<host>   host the cutover will serve (default: host of NEXT_PUBLIC_SITE_URL)
  --repo=<owner/name>  expected Git repository (default: organicnz/indivisiblefairoaks)
  --target=<name>   production | preview | development (default: production)
  --help            this text

Exit: 0 ready, 1 not ready, 2 credentials/scope could not be read.
Never prints a secret value.`);
  process.exit(0);
}

const token = (Bun.env.VERCEL_TARGET_TOKEN ?? '').trim();
const projectId = (Bun.env.VERCEL_TARGET_PROJECT_ID ?? '').trim();
const teamId = (Bun.env.VERCEL_TARGET_ORG_ID ?? '').trim();
const target = option('target', 'production');
const repo = option('repo', 'organicnz/indivisiblefairoaks');

function hostFromSiteUrl() {
  try {
    return new URL(Bun.env.NEXT_PUBLIC_SITE_URL ?? '').hostname;
  } catch {
    return '';
  }
}

const domain = option('domain', hostFromSiteUrl());

if (!token || !projectId) {
  console.error(`preflight: target credentials are not set.

Export them in the shell — never in .env.local, where they would be mistaken
for the current project's credentials:

  export VERCEL_TARGET_TOKEN=…
  export VERCEL_TARGET_PROJECT_ID=prj_…
  export VERCEL_TARGET_ORG_ID=team_…

Then re-run: bun scripts/vercel-target-preflight.mjs --domain=<host>`);
  process.exit(2);
}

if (!['production', 'preview', 'development'].includes(target)) {
  console.error(`preflight: --target must be production, preview or development, not ${target}`);
  process.exit(2);
}

let vercelConfig = {};
try {
  vercelConfig = await Bun.file(resolve(import.meta.dirname, '..', 'vercel.json')).json();
} catch {
  // The preflight still works without it; the build-command comparison is skipped.
}

let project;
let envs;
let domains;
try {
  const scope = teamId || undefined;
  [project, envs, domains] = await Promise.all([
    getProject(projectId, scope, token),
    getProjectEnv(projectId, scope, token),
    domain ? listProjectDomains(projectId, scope, token) : Promise.resolve([]),
  ]);
} catch (err) {
  const status = err instanceof VercelApiError ? err.status : null;
  const hint =
    status === 401 || status === 403
      ? 'the token was rejected, or it cannot see this project and team'
      : status === 404
        ? 'the project was not found in this scope; check VERCEL_TARGET_PROJECT_ID and VERCEL_TARGET_ORG_ID'
        : 'the target could not be read';
  console.error(
    `preflight: ${hint}${status ? ` (HTTP ${status})` : ''}`
  );
  if (!status) console.error(`preflight: ${err?.message ?? err}`);
  process.exit(2);
}

const projectCheck = classifyProject(project, {
  teamId,
  expectedRepo: repo,
  expectedBuildCommand: vercelConfig.buildCommand ?? '',
});
const environment = classifyEnvironment(envs, { target, expectedDomain: domain });
const domainCheck = classifyDomains(domains, { domain });

const report = formatReport({
  projectId,
  teamId,
  project: projectCheck,
  environment,
  domainCheck,
  repo,
  target,
});
console.log(report.text);

if (report.failures.length > 0) {
  process.exit(1);
}

console.log(`
Cutover (owner):
  1. gh variable set VERCEL_PROJECT_ID --body ${projectId}`);
let step = 2;
if (teamId) {
  console.log(`  ${step}. gh variable set VERCEL_ORG_ID --body ${teamId}`);
  step += 1;
}
console.log(`  ${step}. gh secret set VERCEL_TOKEN   # paste the target token at the prompt`);
step += 1;
console.log(
  `  ${step}. bun node_modules/vercel/dist/vc.js link --yes --project ${projectCheck.name || '<project>'}`
);
step += 1;
console.log(`  ${step}. dispatch deploy-vercel.yml for origin/main, then run the archive smoke`);
console.log(`
The target is read-only verified. This does not create an account, deploy, or
change DNS; those are owner actions in docs/ops/vercel-account-migration.md.`);
