// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ALL_SECRETS, ALL_VARS } from '../vercel-env.mjs';
import {
  classifyDomains,
  classifyEnvironment,
  classifyProject,
  envEntriesForTarget,
  formatReport,
  normalizeEnvType,
} from '../vercel-preflight-lib.mjs';

const HOST = 'test.indivisiblefairoaks.org';

/** A project whose environment satisfies every declared contract entry. */
function completeEnv() {
  return [
    ...ALL_VARS.map((key) => ({
      key,
      type: 'plain',
      target: ['production'],
      ...(key === 'NEXT_PUBLIC_SITE_URL' ? { value: `https://${HOST}` } : {}),
    })),
    ...ALL_SECRETS.map((key) => ({ key, type: 'sensitive', target: ['production'] })),
  ];
}

function codes(result) {
  return result.failures.map((finding) => finding.code);
}

const PROJECT = {
  name: 'indivisiblefairoaks',
  accountId: 'team_target',
  framework: 'nextjs',
  rootDirectory: null,
  buildCommand: 'rm -rf .next/cache && bun run build',
  link: { org: 'organicnz', repo: 'indivisiblefairoaks' },
};

describe('normalizeEnvType', () => {
  it('treats every protected spelling as a secret', () => {
    expect(normalizeEnvType('secret')).toBe('secret');
    expect(normalizeEnvType('encrypted')).toBe('secret');
    expect(normalizeEnvType('sensitive')).toBe('secret');
  });

  it('separates plain configuration from an unknown type', () => {
    expect(normalizeEnvType('plain')).toBe('plain');
    expect(normalizeEnvType('something-new')).toBe('unknown');
    expect(normalizeEnvType(undefined)).toBe('unknown');
  });
});

describe('envEntriesForTarget', () => {
  it('keeps only the requested target and skips Vercel system entries', () => {
    const entries = envEntriesForTarget(
      [
        { key: 'PRODUCTION_ONLY', type: 'plain', target: ['production'] },
        { key: 'PREVIEW_ONLY', type: 'plain', target: ['preview'] },
        { key: 'VERCEL_URL', type: 'system', target: ['production'] },
        { key: 'PROTECTED', type: 'sensitive', target: 'production' },
      ],
      'production'
    );

    expect([...entries.keys()]).toEqual(['PRODUCTION_ONLY', 'PROTECTED']);
    expect(entries.get('PROTECTED').types.has('secret')).toBe(true);
  });
});

describe('classifyEnvironment', () => {
  it('passes a complete target', () => {
    const result = classifyEnvironment(completeEnv(), { target: 'production', expectedDomain: HOST });

    expect(result.failures).toEqual([]);
    expect(result.count).toBe(ALL_VARS.length + ALL_SECRETS.length);
    expect(result.secretsToRepaste).toEqual([...ALL_SECRETS].sort());
  });

  it('fails a missing required variable and names it', () => {
    const envs = completeEnv().filter((entry) => entry.key !== 'NEXT_PUBLIC_SUPABASE_URL');
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(codes(result)).toContain('missing-required');
    expect(result.failures.find((f) => f.key === 'NEXT_PUBLIC_SUPABASE_URL')).toBeTruthy();
  });

  it('does not require an optional variable', () => {
    const envs = completeEnv().filter((entry) => entry.key !== 'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN');
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(codes(result)).not.toContain('missing-required');
  });

  it('counts a preview-only value as missing for production', () => {
    const envs = completeEnv().map((entry) =>
      entry.key === 'RESEND_API_KEY' ? { ...entry, target: ['preview'] } : entry
    );
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(codes(result)).toContain('missing-required');
  });

  it('fails a public value stored as a secret', () => {
    const envs = completeEnv().map((entry) =>
      entry.key === 'NEXT_PUBLIC_SITE_URL' ? { key: entry.key, type: 'sensitive', target: ['production'] } : entry
    );
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(codes(result)).toContain('public-as-secret');
  });

  it('fails a required secret stored as a plain variable', () => {
    const envs = completeEnv().map((entry) =>
      entry.key === 'SUPABASE_SECRET_KEY' ? { key: entry.key, type: 'plain', target: ['production'] } : entry
    );
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(codes(result)).toContain('secret-as-plain');
  });

  it('fails a CI-only name set in Vercel', () => {
    const envs = [...completeEnv(), { key: 'NEXT_E2E_BUILD', type: 'plain', target: ['production'] }];
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(codes(result)).toContain('ci-only-present');
  });

  it('warns about an undeclared variable instead of failing', () => {
    const envs = [...completeEnv(), { key: 'LEGACY_FLAG', type: 'plain', target: ['production'] }];
    const result = classifyEnvironment(envs, { target: 'production' });

    expect(result.failures).toEqual([]);
    expect(result.warnings.map((finding) => finding.code)).toContain('unexpected-var');
  });

  it('fails when NEXT_PUBLIC_SITE_URL names a different host, without printing the value', () => {
    const envs = completeEnv().map((entry) =>
      entry.key === 'NEXT_PUBLIC_SITE_URL'
        ? { ...entry, value: 'https://old.example.org/secret-looking-path' }
        : entry
    );
    const result = classifyEnvironment(envs, { target: 'production', expectedDomain: HOST });

    expect(codes(result)).toContain('site-url-mismatch');
    expect(JSON.stringify(result)).not.toContain('secret-looking-path');
  });

  it('fails when the target has no environment at all', () => {
    const result = classifyEnvironment([], { target: 'production' });

    expect(codes(result)).toContain('no-env');
  });
});

describe('classifyProject', () => {
  it('accepts the expected team, repository, root and build command', () => {
    const result = classifyProject(PROJECT, {
      teamId: 'team_target',
      expectedRepo: 'organicnz/indivisiblefairoaks',
      expectedBuildCommand: 'rm -rf .next/cache && bun run build',
    });

    expect(result.failures).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.repo).toBe('organicnz/indivisiblefairoaks');
  });

  it('fails when the project belongs to another team', () => {
    const result = classifyProject(PROJECT, { teamId: 'team_blocked' });

    expect(codes(result)).toContain('wrong-team');
  });

  it('fails when the project is not connected to Git', () => {
    const result = classifyProject({ ...PROJECT, link: null }, {
      expectedRepo: 'organicnz/indivisiblefairoaks',
    });

    expect(codes(result)).toContain('no-git-link');
  });

  it('fails when the project is connected to another repository', () => {
    const result = classifyProject(
      { ...PROJECT, link: { org: 'someone', repo: 'else' } },
      { expectedRepo: 'organicnz/indivisiblefairoaks' }
    );

    expect(codes(result)).toContain('wrong-repo');
  });

  it('fails a project rooted in a subdirectory', () => {
    const result = classifyProject({ ...PROJECT, rootDirectory: 'apps/web' });

    expect(codes(result)).toContain('wrong-root');
  });

  it('warns when the project overrides the build command from vercel.json', () => {
    const result = classifyProject(
      { ...PROJECT, buildCommand: 'next build' },
      { expectedBuildCommand: 'rm -rf .next/cache && bun run build' }
    );

    expect(result.failures).toEqual([]);
    expect(result.warnings.map((finding) => finding.code)).toContain('build-command-override');
  });

  it('warns when the framework is not Next.js', () => {
    const result = classifyProject({ ...PROJECT, framework: 'hugo' });

    expect(result.warnings.map((finding) => finding.code)).toContain('framework');
  });
});

describe('classifyDomains', () => {
  it('accepts an attached verified domain', () => {
    const result = classifyDomains([{ name: HOST, verified: true }], { domain: HOST });

    expect(result.failures).toEqual([]);
    expect(result.found).toBeTruthy();
  });

  it('fails an attached but unverified domain', () => {
    const result = classifyDomains([{ name: HOST, verified: false }], { domain: HOST });

    expect(codes(result)).toContain('domain-unverified');
  });

  it('fails a domain that is still on the old project', () => {
    const result = classifyDomains([{ name: 'other.example.org', verified: true }], { domain: HOST });

    expect(codes(result)).toContain('domain-missing');
  });

  it('skips the check when no domain is requested', () => {
    const result = classifyDomains([], {});

    expect(result.failures).toEqual([]);
    expect(result.found).toBeNull();
  });
});

describe('formatReport', () => {
  function reportFor(envs) {
    const project = classifyProject(PROJECT, {
      teamId: 'team_target',
      expectedRepo: 'organicnz/indivisiblefairoaks',
    });
    return formatReport({
      projectId: 'prj_target',
      teamId: 'team_target',
      project,
      environment: classifyEnvironment(envs, { target: 'production', expectedDomain: HOST }),
      domainCheck: classifyDomains([{ name: HOST, verified: true }], { domain: HOST }),
      repo: 'organicnz/indivisiblefairoaks',
      target: 'production',
    });
  }

  it('prints a pass and the projects it checked', () => {
    const report = reportFor(completeEnv());

    expect(report.failures).toEqual([]);
    expect(report.text).toContain('Result: PASS');
    expect(report.text).toContain('prj_target');
    expect(report.text).toContain(HOST);
  });

  it('prints the blocking reason instead of only the count', () => {
    const envs = completeEnv().filter((entry) => entry.key !== 'RESEND_API_KEY');
    const report = reportFor(envs);

    expect(report.failures.length).toBeGreaterThan(0);
    expect(report.text).toContain('Result: FAIL');
    expect(report.text).toContain('RESEND_API_KEY is required');
  });
});
