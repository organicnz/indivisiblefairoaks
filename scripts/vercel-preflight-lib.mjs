/**
 * Pure classification for `scripts/vercel-target-preflight.mjs`.
 *
 * Kept out of the CLI so the rules can be tested without a token, a network
 * call or a live Vercel project. The CLI does the reads; this file decides what
 * they mean.
 *
 * Nothing here receives a secret value. The Vercel env API redacts
 * secret-typed values and the preflight never asks for decryption. Plain values
 * are read for `NEXT_PUBLIC_SITE_URL` only, and only its hostname is reported.
 */

import { CI_ONLY, SECRETS, VARS } from './vercel-env.mjs';

export const ALL_TARGETS = ['production', 'preview', 'development'];

/** Vercel's three spellings for a protected value, and everything else. */
export function normalizeEnvType(type) {
  const t = String(type ?? '').toLowerCase();
  if (t === 'secret' || t === 'encrypted' || t === 'sensitive') return 'secret';
  if (t === 'plain') return 'plain';
  return 'unknown';
}

/**
 * The entries that apply to one target, keyed by variable name.
 *
 * A key can have a separate entry per target, so a name that exists only for
 * preview must not satisfy a production cutover. `system` entries are injected
 * by Vercel and are not project configuration, so they are skipped rather than
 * reported as undeclared.
 */
export function envEntriesForTarget(envs, target = 'production') {
  const entries = new Map();
  for (const raw of envs ?? []) {
    if (!raw || typeof raw.key !== 'string' || raw.key === '') continue;
    if (String(raw.type ?? '').toLowerCase() === 'system') continue;
    const targets = Array.isArray(raw.target)
      ? raw.target
      : raw.target
        ? [raw.target]
        : ALL_TARGETS;
    if (!targets.includes(target)) continue;
    const entry = entries.get(raw.key) ?? { key: raw.key, types: new Set(), value: undefined };
    entry.types.add(normalizeEnvType(raw.type));
    if (typeof raw.value === 'string' && raw.value !== '') entry.value = raw.value;
    entries.set(raw.key, entry);
  }
  return entries;
}

/**
 * Compare the target's environment with `scripts/vercel-env.mjs`.
 *
 * Failures are conditions that would break production or expose a credential:
 * a missing required name, a public value stored as a secret, a secret stored
 * plain, a CI-only name present, or `NEXT_PUBLIC_SITE_URL` pointing somewhere
 * other than the host being cut over. Warnings are drift that a human should
 * see but that does not block the cutover.
 */
export function classifyEnvironment(envs, options = {}) {
  const {
    target = 'production',
    vars = VARS,
    secrets = SECRETS,
    ciOnly = CI_ONLY,
    expectedDomain = '',
  } = options;
  const entries = envEntriesForTarget(envs, target);
  const failures = [];
  const warnings = [];
  const secretsToRepaste = [];
  const fail = (code, key, message) => failures.push({ code, key, message });
  const warn = (code, key, message) => warnings.push({ code, key, message });

  if (entries.size === 0) {
    fail('no-env', '', `no environment variables are set for the ${target} target`);
  }

  for (const [key, def] of Object.entries(vars)) {
    const entry = entries.get(key);
    if (!entry) {
      if (def.required) {
        fail('missing-required', key, `${key} is required for ${target} and is not set`);
      }
      continue;
    }
    if (entry.types.has('secret')) {
      fail(
        'public-as-secret',
        key,
        `${key} is stored as a secret; it is public configuration and must be a plain variable`
      );
    }
    if (entry.types.has('unknown')) {
      warn('unknown-type', key, `${key} has a type this check does not recognise; verify it in the dashboard`);
    }
    if (key === 'NEXT_PUBLIC_SITE_URL' && expectedDomain && entry.value) {
      let host = '';
      try {
        host = new URL(entry.value).hostname;
      } catch {
        host = '';
      }
      if (!host) {
        warn('site-url-unparseable', key, 'NEXT_PUBLIC_SITE_URL is not a parseable absolute URL');
      } else if (host !== expectedDomain) {
        fail(
          'site-url-mismatch',
          key,
          `NEXT_PUBLIC_SITE_URL points at ${host}, not the expected ${expectedDomain}`
        );
      }
    }
  }

  for (const [key, def] of Object.entries(secrets)) {
    const entry = entries.get(key);
    if (!entry) {
      if (def.required) {
        fail('missing-required', key, `${key} is required for ${target} and is not set`);
      }
      continue;
    }
    if (entry.types.has('plain')) {
      fail(
        'secret-as-plain',
        key,
        `${key} is stored as a plain variable; its value is readable in the dashboard and must be sensitive`
      );
    }
    if (entry.types.has('unknown')) {
      warn('unknown-type', key, `${key} has a type this check does not recognise; verify it in the dashboard`);
    }
    if (entry.types.has('secret')) secretsToRepaste.push(key);
  }

  for (const key of Object.keys(ciOnly)) {
    if (entries.has(key)) {
      fail('ci-only-present', key, `${key} is CI-only and must never be set in Vercel`);
    }
  }

  const known = new Set([...Object.keys(vars), ...Object.keys(secrets), ...Object.keys(ciOnly)]);
  for (const key of entries.keys()) {
    if (!known.has(key)) {
      warn('unexpected-var', key, `${key} is set but not declared in scripts/vercel-env.mjs`);
    }
  }

  return {
    target,
    count: entries.size,
    failures,
    warnings,
    secretsToRepaste: secretsToRepaste.sort(),
  };
}

/**
 * Check that the project is the one the cutover means: the right owning team,
 * the right repository, and no settings that silently override the repository's
 * build. A project-level build or install command wins over `vercel.json`, so
 * an override is the difference between building this app and building
 * something else.
 */
export function classifyProject(project, options = {}) {
  const { teamId = '', expectedRepo = '', expectedBuildCommand = '' } = options;
  const failures = [];
  const warnings = [];

  if (!project || typeof project !== 'object' || Array.isArray(project)) {
    failures.push({ code: 'no-project', message: 'the Vercel API returned no project' });
    return { name: '', accountId: '', framework: '', repo: '', failures, warnings };
  }

  if (teamId) {
    if (!project.accountId) {
      warnings.push({
        code: 'account-unknown',
        message: 'the project reports no owning account; verify the team in the dashboard',
      });
    } else if (project.accountId !== teamId) {
      failures.push({
        code: 'wrong-team',
        message: `the project belongs to ${project.accountId}, not ${teamId}`,
      });
    }
  }

  const link = project.link && typeof project.link === 'object' ? project.link : null;
  const repo = link?.org && link?.repo ? `${link.org}/${link.repo}` : '';
  if (expectedRepo) {
    if (!repo) {
      failures.push({
        code: 'no-git-link',
        message: 'the project is not connected to a Git repository; the normal deploy path is git integration',
      });
    } else if (repo.toLowerCase() !== expectedRepo.toLowerCase()) {
      failures.push({ code: 'wrong-repo', message: `the project is connected to ${repo}, not ${expectedRepo}` });
    }
  }

  const root = typeof project.rootDirectory === 'string' ? project.rootDirectory.trim() : '';
  if (root && root !== '.' && root !== './') {
    failures.push({
      code: 'wrong-root',
      message: `the project root directory is ${root}; this repository builds from the repository root`,
    });
  }

  if (expectedBuildCommand && project.buildCommand && project.buildCommand !== expectedBuildCommand) {
    warnings.push({
      code: 'build-command-override',
      message: `the project build command overrides vercel.json: ${project.buildCommand}`,
    });
  }
  if (project.installCommand) {
    warnings.push({
      code: 'install-command-override',
      message: `the project install command overrides the repository default: ${project.installCommand}`,
    });
  }
  if (project.framework && project.framework !== 'nextjs') {
    warnings.push({ code: 'framework', message: `the framework is ${project.framework}, not nextjs` });
  }

  return {
    name: project.name ?? '',
    accountId: project.accountId ?? '',
    framework: project.framework ?? '',
    repo,
    failures,
    warnings,
  };
}

/** A domain must be attached to the target project and verified. */
export function classifyDomains(domains, options = {}) {
  const { domain = '' } = options;
  const failures = [];
  const warnings = [];
  if (!domain) return { domain: '', found: null, failures, warnings };

  const list = Array.isArray(domains) ? domains : [];
  const found = list.find((d) => d && d.name === domain) ?? null;
  if (!found) {
    failures.push({
      code: 'domain-missing',
      message: `${domain} is not attached to this project; remove it from the old project and add it here`,
    });
  } else if (found.verified === false) {
    failures.push({ code: 'domain-unverified', message: `${domain} is attached but not verified` });
  }
  return { domain, found, failures, warnings };
}

/**
 * Render the human report. Returns the text and the combined findings so the
 * CLI can choose an exit code from the same data the operator sees.
 */
export function formatReport({
  projectId,
  teamId = '',
  project,
  environment,
  domainCheck,
  repo = '',
  target = 'production',
}) {
  const lines = [];
  lines.push(`Vercel target preflight — ${target}`);
  lines.push('');
  lines.push(`project  ${projectId}${project.name ? ` (${project.name})` : ''}`);
  if (teamId) {
    lines.push(
      `team     ${teamId}${project.accountId && project.accountId !== teamId ? `  [project reports ${project.accountId}]` : ''}`
    );
  }
  if (repo) lines.push(`repo     ${project.repo || 'not connected'}`);
  lines.push(`host     ${domainCheck.domain || 'not checked (pass --domain=…)'}`);
  lines.push('');

  lines.push('Project');
  const projectFindings = [
    ...project.failures.map((f) => ({ ...f, level: 'FAIL' })),
    ...project.warnings.map((f) => ({ ...f, level: 'warn' })),
  ];
  if (projectFindings.length === 0) {
    lines.push('  ok    team, repository, root and build settings match');
  } else {
    for (const finding of projectFindings) lines.push(`  ${finding.level.padEnd(5)} ${finding.message}`);
  }
  lines.push('');

  lines.push(`Environment (${environment.count} names in ${target})`);
  const findings = [
    ...environment.failures.map((f) => ({ ...f, level: 'FAIL' })),
    ...environment.warnings.map((f) => ({ ...f, level: 'warn' })),
  ];
  if (findings.length === 0) {
    lines.push('  ok    every required name is present and typed correctly');
  } else {
    for (const finding of findings) lines.push(`  ${finding.level.padEnd(5)} ${finding.message}`);
  }
  if (environment.secretsToRepaste.length > 0) {
    lines.push(
      `  note  ${environment.secretsToRepaste.length} sensitive value(s) cannot be read back; write them from .env.local (dry-run first): bun run vercel:env:sync --apply`
    );
  }
  lines.push('');

  lines.push('Domain');
  if (!domainCheck.domain) {
    lines.push('  note  no host given; pass --domain=<host> to check the cutover host');
  } else if (domainCheck.failures.length > 0) {
    for (const failure of domainCheck.failures) lines.push(`  FAIL  ${failure.message}`);
  } else if (domainCheck.found) {
    lines.push(`  ok    ${domainCheck.domain} is attached and verified`);
  } else {
    lines.push('  note  no domain was read');
  }
  lines.push('');

  const failures = [...project.failures, ...environment.failures, ...domainCheck.failures];
  const warnings = [...project.warnings, ...environment.warnings, ...domainCheck.warnings];
  lines.push(
    failures.length > 0
      ? `Result: FAIL (${failures.length} blocking, ${warnings.length} warning(s))`
      : `Result: PASS (${warnings.length} warning(s))`
  );

  return { text: lines.join('\n'), failures, warnings };
}
