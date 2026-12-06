// @vitest-environment node

import { describe, expect, it } from 'vitest';

import {
  ageInHours,
  closeIssue,
  openIssue,
  parseArgs,
  run,
  UsageError,
} from '../ice-ops-issue.mjs';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const REPO = 'organicnz/indivisiblefairoaks';

function options(overrides = {}) {
  return {
    command: 'open',
    title: 'ICE pipeline unhealthy',
    body: 'the captured output',
    comment: '',
    repo: REPO,
    throttleHours: 6,
    dryRun: false,
    ...overrides,
  };
}

function harness(responses = {}) {
  const calls = [];
  const logs = [];
  const exec = (args) => {
    calls.push(args);
    const key = args.slice(0, 2).join(' ');
    const response = responses[key];
    if (typeof response === 'function') return response(args);
    return response ?? { status: 0, stdout: '' };
  };
  return {
    calls,
    logs,
    io: {
      exec,
      log: (message) => logs.push(message),
      warn: (message) => logs.push(message),
      now: () => NOW,
    },
  };
}

const openIssueList = (number) => ({
  status: 0,
  stdout: JSON.stringify(number === null ? [] : [{ number }]),
});
const updatedAt = (iso) => ({ status: 0, stdout: JSON.stringify({ updatedAt: iso }) });

describe('parseArgs', () => {
  it('defaults the repo and throttle to the workflow contract', () => {
    const parsed = parseArgs(
      ['open', '--title', 'T', '--body', 'B'],
      { GITHUB_REPOSITORY: REPO }
    );

    expect(parsed).toEqual({
      command: 'open',
      title: 'T',
      body: 'B',
      comment: '',
      repo: REPO,
      throttleHours: 6,
      dryRun: false,
    });
  });

  it('rejects bad usage before any gh call', () => {
    expect(() => parseArgs([], { GITHUB_REPOSITORY: REPO })).toThrow(UsageError);
    expect(() => parseArgs(['open', '--title', 'T'], { GITHUB_REPOSITORY: REPO })).toThrow(
      /--body is required/
    );
    expect(() =>
      parseArgs(['close', '--title', 'T', '--comment'], { GITHUB_REPOSITORY: REPO })
    ).toThrow(/needs a value/);
    expect(() =>
      parseArgs(['open', '--title', 'T', '--body', 'B', '--throttle-hours', '0'], {
        GITHUB_REPOSITORY: REPO,
      })
    ).toThrow(/positive/);
    expect(() =>
      parseArgs(['open', '--title', 'T', '--body', 'B'], {})
    ).toThrow(/GITHUB_REPOSITORY/);
  });
});

describe('ageInHours', () => {
  it('measures hours and refuses an unparseable timestamp', () => {
    expect(ageInHours('2026-12-06T09:00:00Z', NOW)).toBe(3);
    expect(ageInHours('not a date', NOW)).toBeNull();
    expect(ageInHours(undefined, NOW)).toBeNull();
  });
});

describe('openIssue', () => {
  it('creates the issue when none is open', () => {
    const { calls, io, logs } = harness({ 'issue list': openIssueList(null) });

    const result = openIssue(options(), io);

    expect(result.action).toBe('created');
    expect(calls).toContainEqual([
      'issue',
      'create',
      '--repo',
      REPO,
      '--title',
      'ICE pipeline unhealthy',
      '--body',
      'the captured output',
    ]);
    // No updatedAt read when there is nothing to update.
    expect(calls.some((args) => args[1] === 'view')).toBe(false);
    expect(logs.join('\n')).toContain('Opened');
  });

  it('comments on an issue older than the throttle window', () => {
    const { calls, io } = harness({
      'issue list': openIssueList(7),
      'issue view': updatedAt('2026-12-05T00:00:00Z'),
    });

    const result = openIssue(options(), io);

    expect(result).toEqual({ action: 'commented', number: 7 });
    expect(calls).toContainEqual([
      'issue',
      'comment',
      '7',
      '--repo',
      REPO,
      '--body',
      'the captured output',
    ]);
  });

  it('stays quiet inside the throttle window and floors the reported age', () => {
    const { calls, io, logs } = harness({
      'issue list': openIssueList(7),
      // 5.9 hours: inside the window, and rounding to 6h would contradict the
      // "not commenting" line.
      'issue view': updatedAt('2026-12-06T06:06:00Z'),
    });

    const result = openIssue(options(), io);

    expect(result).toEqual({ action: 'throttled', number: 7 });
    expect(calls.some((args) => args[1] === 'comment')).toBe(false);
    expect(logs.join('\n')).toContain('updated 5h ago');
    expect(logs.join('\n')).not.toContain('updated 6h ago');
  });

  it('does not comment on an unreadable updatedAt', () => {
    const { calls, io, logs } = harness({
      'issue list': openIssueList(7),
      'issue view': updatedAt('yesterday-ish'),
    });

    const result = openIssue(options(), io);

    expect(result).toEqual({ action: 'skipped', number: 7 });
    expect(calls.some((args) => args[1] === 'comment')).toBe(false);
    expect(logs.join('\n')).toContain('::warning::');
  });

  it('prints writes instead of executing them in dry-run', () => {
    const { calls, io, logs } = harness({ 'issue list': openIssueList(null) });

    const result = openIssue(options({ dryRun: true }), io);

    expect(result.action).toBe('created');
    expect(calls.some((args) => args[1] === 'create')).toBe(false);
    expect(logs.join('\n')).toContain('[dry-run] gh issue create');
    // The dry run must not claim it did the write.
    expect(logs.join('\n')).toContain('Would open');
    expect(logs.join('\n')).not.toContain('Opened');
  });

  it('surfaces a gh failure instead of reporting success', () => {
    const { io } = harness({
      'issue list': { status: 1, stderr: 'HTTP 401: Bad credentials\n' },
    });

    expect(() => openIssue(options(), io)).toThrow(/Bad credentials/);
  });
});

describe('closeIssue', () => {
  it('closes the open issue with a reason', () => {
    const { calls, io } = harness({ 'issue list': openIssueList(9) });

    const result = closeIssue(
      options({ command: 'close', comment: 'No owner action at 2026-12-06T12:00:00Z.' }),
      io
    );

    expect(result).toEqual({ action: 'closed', number: 9 });
    expect(calls).toContainEqual([
      'issue',
      'close',
      '9',
      '--repo',
      REPO,
      '--comment',
      'No owner action at 2026-12-06T12:00:00Z.',
    ]);
  });

  it('is a no-op when nothing is open', () => {
    const { calls, io } = harness({ 'issue list': openIssueList(null) });

    expect(closeIssue(options({ command: 'close', comment: 'clear' }), io)).toEqual({
      action: 'absent',
    });
    expect(calls.some((args) => args[1] === 'close')).toBe(false);
  });
});

describe('run', () => {
  it('routes both subcommands through the same parsed options', () => {
    const opened = harness({ 'issue list': openIssueList(null) });
    expect(
      run(['open', '--title', 'T', '--body', 'B', '--repo', REPO], {
        ...opened.io,
        env: {},
      }).action
    ).toBe('created');

    const closed = harness({ 'issue list': openIssueList(4) });
    expect(
      run(['close', '--title', 'T', '--comment', 'C', '--repo', REPO], {
        ...closed.io,
        env: {},
      }).action
    ).toBe('closed');
  });
});
