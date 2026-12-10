import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, devices, type ReporterDescription } from '@playwright/test';
import * as ports from './e2e/helpers/ports';
import {
  ADMIN_SESSION_SPECS,
  assertAdminSessionSpecs,
  assertCostModel,
  assertPartitionCovers,
  needsAdminSession,
  SHARD_COUNT,
  specFilesForShard,
} from './e2e/shards';

/**
 * Load `.env.local`, without a dotenv dependency; CI injects real env instead.
 *
 * **This is not redundant with Bun's own `.env` loading, and it is not dead
 * code.** Bun reads `.env`, `.env.local` and `.env.{NODE_ENV}` — but it does
 * so *at startup*, and it decides which files to read from the `NODE_ENV` that
 * is in the environment **at that moment**:
 *
 *   - `NODE_ENV` unset, `development`, `production`, `staging` → `.env.local`
 *     is read.
 *   - `NODE_ENV=test` → `.env.local` is **not** read; `.env.test` is read
 *     instead, and if there is no `.env.test` then neither is present.
 *
 * Playwright sets `NODE_ENV=test` inside its own code, which is too late to
 * change what Bun already loaded — so the usual local run does get
 * `.env.local` from Bun. But a shell that exports `NODE_ENV=test` sets it
 * *before* Bun starts, and then Bun reads neither, and this block is the only
 * thing standing between that developer and a suite that cannot reach
 * Supabase.
 *
 * `node:fs` rather than `Bun.file` on purpose: this has to be read
 * **synchronously**, before the config object is evaluated, and `Bun.file`
 * is asynchronous. `readFileSync` blocking for four kilobytes once, at
 * config load, is the right trade.
 *
 * That is also why this block does not call `scripts/load-env-local.mjs`:
 * that loader is asynchronous, and this one cannot be. The parsing rules are
 * the same — the shell's environment wins, and a quoted value means the value
 * *without* the quotes — and the loader's header says so.
 */
try {
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    // The shell's environment wins.
    if (process.env[match[1]]) continue;
    let value = match[2].trim();
    // A quoted value means the value without the quotes — the same rule
    // Bun's own `.env` parser applies, and the same one
    // `scripts/load-env-local.mjs` applies. Two of this repository's
    // `.env.local` values are quoted, and both are API credentials, so a
    // parser that kept the quotes would hand the next reader a token with
    // quote characters on the end.
    if (/^["'].*["']$/.test(value)) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
} catch {
  // No local env file — rely on ambient environment (CI).
}

// The port the suite drives, and the port the mock server listens on.
//
// Both come from `e2e/helpers/ports.ts`, which is the single source of
// truth: the config, `e2e/contact.spec.ts` and `e2e/instant.spec.ts` all
// need these numbers, and three hard-coded copies of a port is three places
// to keep in step.
//
// The helper chooses a free adjacent pair unless `E2E_PORT` is set, and the
// e2e build records its choice for this process. The suite therefore does not
// need a custom port to avoid the collision this repository actually hit:
// another application on this machine held 3100, Playwright reused it, and
// the suite drove the wrong product. It also no longer reuses a server at all
// (see `webServer` below), so a collision cannot silently become the target.
const { E2E_PORT: PORT, MOCK_PORT } = ports;

// A fresh checkout has no `.env.local`, and the e2e server runs `next start`
// without the placeholder values the build used (they are inlined for the
// client, not inherited by this process). Fill only the public values that are
// genuinely absent: a real `.env.local` or CI injection always wins. The
// loopback Supabase URL makes an unconfigured checkout fail fast instead of
// waiting on DNS, and the explicit marker lets live-only specs skip rather
// than treating a placeholder as a real deployment.
const placeholderEnv =
  !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const e2eDefaults: Record<string, string> = {
  NEXT_E2E_BUILD: 'true',
  NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT}`,
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'placeholder',
};
for (const [key, value] of Object.entries(e2eDefaults)) {
  if (!process.env[key]) process.env[key] = value;
}
if (placeholderEnv) process.env.E2E_PLACEHOLDER_ENV = '1';

// Measured shard partition — see `e2e/shards.ts` for the runtimes behind it.
//
// CI sets `E2E_SHARD`; a local run leaves it unset and runs the whole suite
// (the smoke path relies on that). Absent or empty means the whole suite;
// anything else has to name a group. `Number('4x')` is NaN and `Number('')` is
// 0, so coercing first would quietly treat a typo as "no shard" and run all 162
// tests inside a job named 1/4 while reporting green — the exact failure this
// partition exists to prevent.
const rawShard = (process.env.E2E_SHARD ?? '').trim();
if (rawShard && !/^[1-9]\d*$/.test(rawShard)) {
  throw new Error(
    `E2E_SHARD must be an integer 1..${SHARD_COUNT}; received ${JSON.stringify(process.env.E2E_SHARD)}.`
  );
}
const shardSpecs = rawShard ? specFilesForShard(Number(rawShard)) : null;
const needsAdminSetup = needsAdminSession(shardSpecs);
const storageSpecGlobs = ADMIN_SESSION_SPECS.map((file) => `**/${file}`);

// A new spec file that is missing from the partition would run in no shard and
// the gate would still be green. Refuse to start instead.
const specFilesOnDisk = readdirSync('e2e', { recursive: true, encoding: 'utf8' }).filter((entry) =>
  entry.endsWith('.spec.ts')
);
const specBasename = (entry: string) => entry.split(/[\\/]/).pop() ?? entry;
assertPartitionCovers(specFilesOnDisk.map(specBasename));

// The same argument for the admin session, one level in: `needsAdminSession()`
// decides a shard's setup project from `ADMIN_SESSION_SPECS`, not from the
// specs. An undeclared consumer would run in a shard with no setup project and
// fail with a storage-state ENOENT that names neither file.
assertAdminSessionSpecs(
  new Map(
    specFilesOnDisk.map((entry) => [specBasename(entry), readFileSync(`e2e/${entry}`, 'utf8')])
  )
);

// Coverage is not balance: a spec file can be assigned and still put 4× the
// work on one shard. The weights are measured runner seconds, and the check is
// arithmetic over that table, so it cannot flake.
assertCostModel();

const includeOptionalMobileBrowsers = Bun.env.PW_MOBILE_BROWSERS === '1';

// `list` flushes a line per test, so a killed job still leaves a transcript;
// `github` is the annotation channel; `html` is the uploaded artifact. The JSON
// report is written when the workflow asks for it or when a local run names a
// path: it is the input to the next rebalance of `e2e/shards.ts`, so the weights
// are an artifact of the run rather than a scrape of the log. The local branch
// matters — gating the JSON reporter on `CI` made
// `PLAYWRIGHT_JSON_OUTPUT_NAME=... bun ... test` silently produce no file.
const jsonReportFile = Bun.env.PLAYWRIGHT_JSON_OUTPUT_NAME;
const ciReporters: ReporterDescription[] = [['list'], ['github'], ['html', { open: 'never' }]];
if (jsonReportFile) {
  ciReporters.push(['json', { outputFile: jsonReportFile }]);
}
const reporters: ReporterDescription[] | 'list' = Bun.env.CI
  ? ciReporters
  : jsonReportFile
    ? [['list'], ['json', { outputFile: jsonReportFile }]]
    : 'list';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  // 1 retry on both CI and local: with consolidated tests generating fewer
  // browser contexts and less swap pressure, a single retry catches genuine
  // race conditions. A third attempt (retries: 2) wasted up to 120s per flaky
  // test with no diagnostic value on the 887 MiB host.
  retries: Bun.env.CI ? 1 : 1,
  // One worker on every host, not only CI.
  //
  // A successful MFA verify revokes *every other session* of that user. Two
  // workers that share the seeded admin therefore race two verifies, and the
  // later one gets 403 `session_not_found` — `Auth session missing!` on the
  // page. The reproduction is in docs/mfa.md. The admin-session project below
  // also runs the storage-state specs before every verifier; the single worker
  // keeps the remaining admin specs from verifying at the same time.
  workers: 1,
  // `github` is an annotation channel: it writes nothing for a test that
  // passes. A job cancelled mid-suite therefore left an empty step log **and**
  // no HTML report, so the run could not be diagnosed at all. `list` writes a
  // line per test as it settles, and it is already flushed when the step is
  // killed; `html` remains for the uploaded artifact.
  reporter: reporters,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  // Prove the server under test is *this repository's* build before any spec
  // runs.
  //
  // A local run starts the server from the build in `.next` on a port the
  // helper verified is free; it never reuses whatever happens to be listening.
  // That removes the convenience that once let the suite drive a different
  // application, without requiring the caller to know a custom port.
  //
  // The check reads the build id out of `.next/BUILD_ID` and looks for it in
  // the served HTML, where Next writes it as `"b":"<id>"`. One marker answers
  // both questions that matter: *which* application is answering, and *which*
  // build of it.
  globalSetup: './e2e/global-setup.ts',
  projects: [
    // Writes e2e/.auth/admin.json for the storage-state specs. Included only
    // when the selected shard consumes that state: the other shards have no
    // use for the session and used to repeat the sign-in/TOTP flow, which is
    // where the only observed setup flake lived. A setup project rather than a
    // beforeAll hook: a hook that writes the file its own describe consumes via
    // test.use cannot bootstrap itself (see e2e/auth.setup.ts).
    ...(needsAdminSetup ? [{ name: 'setup', testMatch: /.*\.setup\.ts/ }] : []),
    // The specs that read the setup session run here, before any spec that can
    // verify an MFA challenge. A verify revokes every other session of the
    // user, so running a storage consumer after a verifier would turn the
    // seeded session into the 403 this split exists to prevent. The chromium
    // project below excludes these files and depends on this project.
    ...(needsAdminSetup
      ? [
          {
            name: 'admin-session',
            testMatch: storageSpecGlobs,
            use: { ...devices['Desktop Chrome'] },
            dependencies: ['setup'],
          },
        ]
      : []),
    {
      name: 'chromium',
      testMatch: shardSpecs ?? /\.spec\.ts$/,
      testIgnore: needsAdminSetup ? storageSpecGlobs : [],
      use: { ...devices['Desktop Chrome'] },
      dependencies: needsAdminSetup ? ['admin-session'] : [],
    },
    ...(includeOptionalMobileBrowsers
      ? [
          {
            name: 'webkit-mobile',
            testMatch: shardSpecs ?? /\.spec\.ts$/,
            testIgnore: needsAdminSetup ? storageSpecGlobs : [],
            use: { ...devices['iPhone 13'] },
            dependencies: needsAdminSetup ? ['admin-session'] : [],
          },
          {
            name: 'chromium-android',
            testMatch: shardSpecs ?? /\.spec\.ts$/,
            testIgnore: needsAdminSetup ? storageSpecGlobs : [],
            use: { ...devices['Pixel 7'] },
            dependencies: needsAdminSetup ? ['admin-session'] : [],
          },
        ]
      : []),
  ],
  webServer: [
    {
      command: `bun --bun next start -p ${PORT}`,
      url: `http://localhost:${PORT}/robots.txt`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        // Route contact notifications at the controllable mock so e2e can
        // assert real delivery-status UI without sending actual email.
        CONTACT_FUNCTION_URL: `http://127.0.0.1:${MOCK_PORT}/notify-contact`,
        CONTACT_SUBMISSION_TEST_MODE: '1',
        NEXT_E2E_BUILD: 'true',
        // Pass the defaults into the server explicitly. `next start` is a
        // child process; relying on a parent-process mutation is an unnecessary
        // assumption when the values are already in hand.
        NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL ?? '',
        NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
        // Admin pages perform server-side reads with the service key. It is
        // server-only; the client bundle never sees it. Without it `/admin/crm`
        // renders the error boundary before the MFA challenge.
        SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY ?? '',
        E2E_PLACEHOLDER_ENV: process.env.E2E_PLACEHOLDER_ENV ?? '',
        // The suite submits the form many times from one IP; keep prod's 3/10min out of the way.
        CONTACT_RATE_LIMIT_MAX: '1000',
      },
    },
    {
      // Bun, not Node: the project has no Node runtime, and the mock server
      // is a Bun script. `node` here was a latent failure — the e2e gate
      // would spawn a missing binary and the webServer would never come up.
      command: `bun scripts/mock-notify-contact.mjs ${MOCK_PORT}`,
      url: `http://127.0.0.1:${MOCK_PORT}/__health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
