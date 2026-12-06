#!/usr/bin/env bun
/**
 * One owner for the watchdog's GitHub issue lifecycle.
 *
 * The pipeline-outage and provider-quota issues used to be created, throttled,
 * commented on and closed by two near-identical blocks of shell in
 * `ice-scan-watchdog.yml`. The two copies had already drifted in wording, and
 * neither could be tested without a workflow run. This module owns the shape
 * both share:
 *
 *   - one open issue per title, found by a title search;
 *   - a new issue when none is open;
 *   - a comment at most once per throttle window, never on an unreadable
 *     `updatedAt` (an unparseable timestamp is not "very old", or every tick
 *     would comment);
 *   - a close with a reason, only when an issue is actually open.
 *
 * The workflow keeps the parts that are genuinely different: the title and the
 * body. Everything that decides *how* an issue is maintained lives here, so a
 * fix to the throttle or the search cannot land in one channel and miss the
 * other.
 *
 * Usage:
 *   bun scripts/ice-ops-issue.mjs open --title "..." --body "..." [--throttle-hours 6]
 *   bun scripts/ice-ops-issue.mjs close --title "..." --comment "..."
 *   ... --repo owner/name  (defaults to GITHUB_REPOSITORY)
 *   ... --dry-run          (reads still run; writes are printed, not executed)
 *
 * Requires `gh` and GH_TOKEN, exactly like the workflow step it replaces.
 * Exit 0 = handled or nothing to do; exit 1 = gh failed; exit 2 = bad usage.
 */
import { run as runCommand } from './bun-exec.mjs';

const DEFAULT_THROTTLE_HOURS = 6;
const HOUR_MS = 3_600_000;

export class UsageError extends Error {
  name = 'UsageError';
}

/**
 * Parse the two subcommands. Kept separate from the writes because a typo in a
 * fail-safe automation should fail before it touches an issue, and because the
 * defaults are part of the contract the workflow relies on.
 */
export function parseArgs(argv, env = process.env) {
  const [command, ...rest] = argv;
  if (command !== 'open' && command !== 'close') {
    throw new UsageError('usage: ice-ops-issue.mjs <open|close> --title <title> ...');
  }

  const options = {
    command,
    title: '',
    body: '',
    comment: '',
    repo: env.GITHUB_REPOSITORY ?? '',
    throttleHours: DEFAULT_THROTTLE_HOURS,
    dryRun: false,
  };

  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    const value = () => {
      const next = rest[index + 1];
      if (next === undefined) throw new UsageError(`${flag} needs a value`);
      index += 1;
      return next;
    };

    switch (flag) {
      case '--title':
        options.title = value();
        break;
      case '--body':
        options.body = value();
        break;
      case '--comment':
        options.comment = value();
        break;
      case '--repo':
        options.repo = value();
        break;
      case '--throttle-hours': {
        const hours = Number(value());
        if (!Number.isFinite(hours) || hours <= 0) {
          throw new UsageError('--throttle-hours must be a positive number');
        }
        options.throttleHours = hours;
        break;
      }
      case '--dry-run':
        options.dryRun = true;
        break;
      default:
        throw new UsageError(`unknown option ${flag}`);
    }
  }

  if (!options.title) throw new UsageError('--title is required');
  if (command === 'open' && !options.body) throw new UsageError('--body is required for open');
  if (command === 'close' && !options.comment) {
    throw new UsageError('--comment is required for close');
  }
  if (!options.repo) throw new UsageError('--repo or GITHUB_REPOSITORY is required');

  return options;
}

/** Wrap the injectable process runner so every gh failure carries its output. */
function makeGh(exec) {
  return (args) => {
    const result = exec(args);
    if (result.status !== 0) {
      const detail = (result.stderr || result.stdout || '').trim();
      throw new Error(`gh ${args.slice(0, 2).join(' ')} failed${detail ? `: ${detail}` : ''}`);
    }
    return (result.stdout ?? '').trim();
  };
}

function findOpenIssue(gh, repo, title) {
  const raw = gh([
    'issue',
    'list',
    '--repo',
    repo,
    '--state',
    'open',
    '--search',
    `${title} in:title`,
    '--json',
    'number',
  ]);
  let parsed;
  try {
    parsed = JSON.parse(raw || '[]');
  } catch {
    throw new Error(`gh issue list returned non-JSON: ${raw.slice(0, 200)}`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`gh issue list returned ${typeof parsed}, not an array`);
  }
  const number = parsed[0]?.number;
  return Number.isInteger(number) && number > 0 ? number : null;
}

function readUpdatedAt(gh, repo, number) {
  const raw = gh(['issue', 'view', String(number), '--repo', repo, '--json', 'updatedAt']);
  let parsed;
  try {
    parsed = JSON.parse(raw || '{}');
  } catch {
    throw new Error(`gh issue view returned non-JSON: ${raw.slice(0, 200)}`);
  }
  return typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
}

/** Hours since an ISO timestamp, or null when it cannot be parsed. */
export function ageInHours(updatedAt, nowMs) {
  const parsed = Date.parse(updatedAt ?? '');
  return Number.isFinite(parsed) ? (nowMs - parsed) / HOUR_MS : null;
}

function write(gh, io, args, dryRun) {
  if (dryRun) {
    io.log(`[dry-run] gh ${args.join(' ')}`);
    return '';
  }
  return gh(args);
}

export function openIssue(options, io) {
  const gh = makeGh(io.exec);
  const existing = findOpenIssue(gh, options.repo, options.title);

  if (existing === null) {
    const url = write(
      gh,
      io,
      ['issue', 'create', '--repo', options.repo, '--title', options.title, '--body', options.body],
      options.dryRun
    );
    io.log(
      options.dryRun
        ? `Would open "${options.title}".`
        : `Opened "${options.title}"${url ? `: ${url}` : ''}.`
    );
    return { action: 'created' };
  }

  const updatedAt = readUpdatedAt(gh, options.repo, existing);
  const age = ageInHours(updatedAt, io.now());
  if (age === null) {
    // Never turn an unreadable timestamp into "very old": that would comment on
    // every tick instead of throttling. Staying silent keeps the issue open.
    io.warn(
      `::warning::Could not parse issue #${existing} updatedAt '${updatedAt ?? ''}'; skipping the repeat comment.`
    );
    return { action: 'skipped', number: existing };
  }
  if (age < options.throttleHours) {
    io.log(`Issue #${existing} was updated ${Math.floor(age)}h ago; not commenting again yet.`);
    return { action: 'throttled', number: existing };
  }

  const url = write(
    gh,
    io,
    ['issue', 'comment', String(existing), '--repo', options.repo, '--body', options.body],
    options.dryRun
  );
  io.log(
    options.dryRun
      ? `Would comment on issue #${existing} (last updated ${Math.floor(age)}h ago).`
      : `Commented on issue #${existing} (last updated ${Math.floor(age)}h ago)${url ? `: ${url}` : ''}.`
  );
  return { action: 'commented', number: existing };
}

export function closeIssue(options, io) {
  const gh = makeGh(io.exec);
  const existing = findOpenIssue(gh, options.repo, options.title);
  if (existing === null) {
    io.log(`No open "${options.title}".`);
    return { action: 'absent' };
  }

  write(
    gh,
    io,
    ['issue', 'close', String(existing), '--repo', options.repo, '--comment', options.comment],
    options.dryRun
  );
  io.log(options.dryRun ? `Would close issue #${existing}.` : `Closed issue #${existing}.`);
  return { action: 'closed', number: existing };
}

export function run(argv, io) {
  const options = parseArgs(argv, io.env ?? process.env);
  return options.command === 'open' ? openIssue(options, io) : closeIssue(options, io);
}

function defaultIo() {
  return {
    env: process.env,
    // Bun.spawnSync, not node:child_process: this repository's scripts run on
    // Bun, and the pre-commit no-node-runtime gate rejects the Node builtin.
    exec: (args) => {
      const result = runCommand(['gh', ...args]);
      return { status: result.exitCode, stdout: result.stdout, stderr: result.stderr };
    },
    log: (message) => console.log(message),
    warn: (message) => console.warn(message),
    now: () => Date.now(),
  };
}

if (import.meta.main) {
  try {
    run(process.argv.slice(2), defaultIo());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = error instanceof UsageError ? 2 : 1;
  }
}
