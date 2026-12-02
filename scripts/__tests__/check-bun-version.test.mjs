// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { findBunProblems } from '../check-bun-version.mjs';

const VALID_WORKFLOW = `name: CI
env:
  BUN_VERSION: "1.4.5"
jobs:
  test:
    steps:
      - uses: oven-sh/setup-bun@0123456789abcdef0123456789abcdef01234567 # v2
        with:
          bun-version: \${{ env.BUN_VERSION }}
`;

function inputs(overrides = {}) {
  return {
    packageJson: { engines: { bun: '1.4.5' } },
    mise: '[tools]\n"npm:bun" = "1.4.5"\n',
    containerfile: 'FROM docker.io/oven/bun:1.4.5 AS build\n',
    workflows: { 'ci.yml': VALID_WORKFLOW },
    ...overrides,
  };
}

describe('findBunProblems', () => {
  it('accepts a single release pin across every consumer', () => {
    expect(findBunProblems(inputs())).toEqual([]);
  });

  it('rejects a canary or a different setup-bun version', () => {
    const canary = VALID_WORKFLOW.replace('${{ env.BUN_VERSION }}', 'canary');
    expect(findBunProblems(inputs({ workflows: { 'ci.yml': canary } }))).toContain(
      'ci.yml installs Bun \'canary\', expected 1.4.5'
    );

    const different = VALID_WORKFLOW.replace('${{ env.BUN_VERSION }}', '1.4.4');
    expect(findBunProblems(inputs({ workflows: { 'ci.yml': different } }))).toContain(
      "ci.yml installs Bun '1.4.4', expected 1.4.5"
    );
  });

  it('rejects env.BUN_VERSION without a top-level declaration', () => {
    const noEnv = VALID_WORKFLOW.replace('  BUN_VERSION: "1.4.5"\n', '');
    expect(findBunProblems(inputs({ workflows: { 'ci.yml': noEnv } }))).toContain(
      'ci.yml uses env.BUN_VERSION without a top-level 1.4.5 declaration'
    );
  });

  it('does not borrow a later setup step’s version for a step that omits one', () => {
    const twoSteps = `${VALID_WORKFLOW}      - uses: oven-sh/setup-bun@0123456789abcdef0123456789abcdef01234567 # v2
        with:
          bun-version: 1.4.5
`;
    const firstOmits = twoSteps.replace(
      '        with:\n          bun-version: ${{ env.BUN_VERSION }}\n',
      ''
    );
    expect(findBunProblems(inputs({ workflows: { 'ci.yml': firstOmits } }))).toContain(
      "ci.yml installs Bun 'nothing', expected 1.4.5"
    );
  });

  it('rejects drift in mise, package engines and the Containerfile', () => {
    const problems = findBunProblems(
      inputs({
        packageJson: { engines: { bun: '>=1.4.4' } },
        mise: '[tools]\n"npm:bun" = "canary"\n',
        containerfile: 'FROM docker.io/oven/bun:1.4.4 AS build\n',
      })
    );
    expect(problems).toEqual(
      expect.arrayContaining([
        'package.json engines.bun (>=1.4.4) is not exactly 1.4.5',
        '.mise.toml does not pin "npm:bun" = "1.4.5"',
        'Containerfile uses oven/bun:1.4.4, expected 1.4.5',
      ])
    );
  });
});
