#!/usr/bin/env bun
/**
 * Render the backend instance's environment from the local `.env.local`.
 *
 *   bun scripts/render-backend-env.mjs --site-url=https://test.indivisiblefairoaks.org \
 *     | ssh backend 'umask 077; cat > /home/organic/dev/indivisiblefairoaks/.env.local'
 *
 * ## Why this is not `sync-vercel-env.mjs`
 *
 * That script writes a Vercel project through the CLI. This one writes a file
 * on a host, so it emits `NAME=value` lines on stdout and nothing else. It
 * filters to the declared contract in `scripts/vercel-env.mjs`, which keeps
 * local-only values — the Vercel token, the OIDC token, the E2E admin
 * credentials — off the backend entirely.
 *
 * ## It can print secrets, so it refuses a terminal
 *
 * The output necessarily contains the values. Writing it to a TTY would put
 * them in scrollback and shell history. The script exits 2 when stdout is a
 * TTY, so the only way to use it is to pipe it into the destination. The
 * `--site-url` override is required: the local file points at localhost, and a
 * backend build must inline the origin it is actually served from.
 *
 * ## What it will not do
 *
 * It does not invent a missing value, does not add a name outside the contract,
 * and does not reorder or rewrite a value. It replaces `NEXT_PUBLIC_SITE_URL`
 * (which is build-time and must be the deployment's origin) and adds it if the
 * source file does not have it. The destination's permissions are the
 * caller's job: the documented pipeline uses `umask 077`.
 */

import { ALL_SECRETS, ALL_VARS } from './vercel-env.mjs';

const CONTRACT = new Set([...ALL_VARS, ...ALL_SECRETS]);

/**
 * Pure transform, exported for tests. `source` is the text of an env file;
 * the return value is the text to write on the backend.
 */
/**
 * Parse the contract lines once, with dotenv's last-occurrence precedence.
 * Rendering and validation both use this map, so a duplicate whose last value
 * is empty cannot pass validation and then render empty.
 */
export function parseBackendEnv(source, contract = CONTRACT) {
  const values = new Map();
  for (const line of source.split('\n')) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (!match) continue;
    const [, key, value] = match;
    if (contract.has(key)) values.set(key, value);
  }
  return values;
}

function hasValue(raw) {
  if (typeof raw !== 'string') return false;
  const value = raw
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  return value !== '';
}

export function renderBackendEnv(source, siteUrl, contract = CONTRACT) {
  if (!siteUrl) throw new Error('a site URL is required');
  const values = parseBackendEnv(source, contract);
  values.set('NEXT_PUBLIC_SITE_URL', siteUrl);
  return `${[...values].map(([key, value]) => `${key}=${value}`).join('\n')}\n`;
}

/**
 * How many contract keys have a non-empty final value, excluding the origin.
 * The origin is always injected, so an empty or wrong source would otherwise
 * render a syntactically valid file containing only `NEXT_PUBLIC_SITE_URL`.
 */
export function countSourceContractKeys(source, contract = CONTRACT) {
  let count = 0;
  for (const [key, raw] of parseBackendEnv(source, contract)) {
    if (key !== 'NEXT_PUBLIC_SITE_URL' && hasValue(raw)) count += 1;
  }
  return count;
}

/**
 * The keys a backend deployment cannot work without. Optional integrations
 * (Resend, Sentry, PostHog, VAPID) may be absent; the database and the cron
 * secret may not. `CRON_SECRET` is required because the scheduled crawl and
 * archive jobs authenticate with it.
 */
export const REQUIRED_BACKEND_KEYS = Object.freeze([
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY',
  'CRON_SECRET',
]);

/** Render, but refuse a partial source or one that only has an optional key. */
export function prepareBackendEnv(source, siteUrl, contract = CONTRACT) {
  const values = parseBackendEnv(source, contract);
  const missing = REQUIRED_BACKEND_KEYS.filter((key) => !hasValue(values.get(key)));
  if (missing.length > 0) {
    throw new Error(`the source is missing a non-empty value for ${missing.join(', ')}`);
  }
  return renderBackendEnv(source, siteUrl, contract);
}

function option(name, fallback = '') {
  const prefix = `--${name}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1) return process.argv[index + 1] ?? '';
  return fallback;
}

if (import.meta.main) {
  if (process.stdout.isTTY) {
    console.error(`render-backend-env: refusing to write secret values to a terminal.

Pipe the output to the destination instead:

  bun scripts/render-backend-env.mjs --site-url=https://… \\
    | ssh backend 'umask 077; cat > /home/organic/dev/indivisiblefairoaks/.env.local'`);
    process.exit(2);
  }

  const siteUrl = option('site-url');
  const from = option('from', '.env.local');

  let parsed;
  try {
    parsed = new URL(siteUrl);
  } catch {
    parsed = null;
  }
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) {
    console.error('render-backend-env: --site-url must be an absolute http(s) URL');
    process.exit(2);
  }

  let source;
  try {
    source = await Bun.file(from).text();
  } catch {
    console.error(`render-backend-env: ${from} not found`);
    process.exit(2);
  }

  let rendered;
  try {
    rendered = prepareBackendEnv(source, parsed.origin);
  } catch (err) {
    console.error(`render-backend-env: ${err.message}`);
    process.exit(1);
  }
  process.stdout.write(rendered);
}
