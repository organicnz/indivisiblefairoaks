# React Compiler measurement

This is the evidence behind the React Compiler section in `AGENTS.md`. It is a
matched production-build comparison on a real client surface, not a claim
derived from the compiler flag.

## Result

On the historical ICE map, the compiler cut **script work per interaction by
about 70%** and did **not** improve the user-visible click-to-settled latency,
which is frame-bound on this surface. The compiler also costs **7.0% more raw
client JavaScript**.

| Metric (per select/clear cycle) | Compiler off | Compiler on |     Change |
| ------------------------------- | -----------: | ----------: | ---------: |
| CDP `ScriptDuration`            |      7.04 ms |     2.00 ms | **−71.6%** |
| CDP `TaskDuration`              |     17.21 ms |    11.11 ms |     −35.4% |
| CDP `LayoutDuration`            |      0.44 ms |     0.40 ms |   −0.04 ms |
| Select click-to-settled, median |     16.50 ms |    16.60 ms |   +0.10 ms |
| Clear click-to-settled, median  |     16.70 ms |    16.60 ms |   −0.10 ms |
| Select p95                      |     17.91 ms |    17.90 ms |   −0.01 ms |
| Clear p95                       |     18.50 ms |    17.81 ms |   −0.69 ms |

The select and clear medians are one animation frame apart or less, and the
sign flips between them: this run does not show a user-visible speedup. The
honest claim is **less JavaScript work, not a faster interaction**.

A second session reversed the build order (compiler off first, then on) and
used 100 cycles per variant. It reproduced the result:

| Metric (per select/clear cycle) | Compiler off | Compiler on |     Change |
| ------------------------------- | -----------: | ----------: | ---------: |
| CDP `ScriptDuration`            |      7.09 ms |     2.16 ms | **−69.5%** |
| CDP `TaskDuration`              |     17.53 ms |    12.12 ms |     −30.9% |
| CDP `LayoutDuration`            |      0.44 ms |     0.45 ms |   +0.01 ms |
| Select click-to-settled, median |     16.40 ms |    16.60 ms |   +0.20 ms |
| Clear click-to-settled, median  |     16.70 ms |    16.60 ms |   −0.10 ms |
| Select p95                      |     18.11 ms |    17.90 ms |   −0.21 ms |
| Clear p95                       |     18.40 ms |    18.21 ms |   −0.19 ms |

The script and task reductions are far outside the batch-to-batch spread; the
wall-clock differences are not.

## Bundle cost

Measured from the same two builds (`find .next/static/chunks -name '*.js'`):

|                                               |                 Compiler off |           Compiler on |
| --------------------------------------------- | ---------------------------: | --------------------: |
| Raw client JS                                 |        5,740,698 B (5.74 MB) | 6,142,102 B (6.14 MB) |
| JS files                                      |                          101 |                   106 |
| Chunks containing `react.memo_cache_sentinel` | 1 (the React runtime string) |                    64 |

The client JavaScript cost is **+401,404 B raw, +7.0%**. The build-time
comparison is not a win and is not claimed as one: the compile phase was 8.1 s
with the compiler and 7.6 s without it, one run each with a warm dependency
cache. Treat that as indicative only.

## What was measured

- **App:** a real production build (`bun run build`), served by
  `bun --bun next start`. Not `next dev`, not a component harness.
- **Surface:** `/ice-alerts?view=history` at 1440×1000 in headless Chromium
  (Playwright 1.65.1, Chromium 159.0.8154.6).
- **Interaction:** click **Conroe** in the city list, wait for the selected-city
  heading and the city brief to settle, click **Clear selected city**, wait for
  the selected panel to be removed. One cycle is one select plus one clear.
  This updates the selected-city panel, the long sidebar, the map controls and
  the map view without a route change.
- **Warm-up:** two cycles through the same measured interaction path, then
  1.5 s of settling. The map is centered on Conroe before measurement, so the
  measured `flyTo` is stable rather than a two-second animation that would
  dominate the result.
- **Batches:** 10 batches × 20 cycles (200 cycles per variant) in the first
  session, then 5 × 20 (100 per variant) in the reverse-order recheck.
- **Metrics:** in-page `performance.now()` around each click and its
  `requestAnimationFrame` wait, plus Chrome DevTools Protocol
  `Performance.getMetrics` deltas for `ScriptDuration`, `TaskDuration` and
  `LayoutDuration`. The script is `measure.mjs` beside this file.
- **Isolation:** every non-loopback browser request is aborted. `/api/ice-case`
  is fulfilled with a deterministic fixture so the city brief is in its ready
  state; the server-rendered heat-map snapshot still comes from the
  application's own Supabase data path, so “offline” describes the measured
  browser path, not the server. No tile, analytics, Sentry or AI request is on
  the measured path.
- **Builds:** both were built from the same commit and environment. The only
  difference was `reactCompiler` and `turbopackRustReactCompiler` in
  `next.config.ts`. Compiler-on build ID `iPysHFB22sl_Mcguy2gW4`; compiler-off
  build ID `mRUk5Oz-PtPMbb2iJ-LEk`. Analytics DSNs were empty for both so the
  measured browser path had no third-party traffic.
- **Host:** macOS 27.2.1, Apple M5 Ultra (arm64), Bun 1.4.4, Playwright 1.65.1.
  The absolute numbers are machine-specific; the direction and the script-time
  separation are the reproducible part.

## Raw results

Each file is the exact JSON emitted by `measure.mjs`; `runs`, `cyclesPerRun`,
`measuredAt` and the per-batch values are retained.

- [`results/compiler-off-200.json`](./results/compiler-off-200.json)
- [`results/compiler-on-200.json`](./results/compiler-on-200.json)
- [`results/compiler-off-recheck-100.json`](./results/compiler-off-recheck-100.json)
- [`results/compiler-on-recheck-100.json`](./results/compiler-on-recheck-100.json)

## Reproduce

Use a scratch checkout so the production config is not left modified.

```bash
# 1. Build the compiler-on variant.
NEXT_PUBLIC_SENTRY_DSN= NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN= bun run build
rm -rf /tmp/rc-next-on && cp -R .next /tmp/rc-next-on

# 2. In the scratch checkout, disable both compiler switches, then build again.
#    reactCompiler: false
#    turbopackRustReactCompiler: false
rm -rf .next
NEXT_PUBLIC_SENTRY_DSN= NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN= bun run build
rm -rf /tmp/rc-next-off && cp -R .next /tmp/rc-next-off

# 3. Serve one build at a time and measure it.
rm -rf .next && cp -R /tmp/rc-next-off .next
bun --bun next start -p 3313
bun benchmarks/react-compiler/measure.mjs \
  --url http://127.0.0.1:3313 --label compiler-off \
  --compiler off --build-id "$(cat .next/BUILD_ID)" \
  --commit "$(git rev-parse HEAD)" \
  --runs 10 --cycles 20 --out /tmp/rc-off.json
```

Repeat step 3 with `/tmp/rc-next-on` and port 3312 for the compiler-on
variant. Restore `next.config.ts` before committing.

## Limits

- This measures **one** interaction on **one** public surface. It does not
  prove a compiler benefit on the editor or CRM; those admin surfaces are
  credential-gated and remain outside the browser suite.
- `ScriptDuration` is total page script time, not a per-component render count.
  It includes React, the map library and the benchmark's own loop. The delta is
  the compiler's effect on this interaction, not an attribution to a component.
- The interaction is frame-quantized. A compiler that saves 4 ms of script time
  inside a 16.7 ms frame will not move the click-to-settled median, and this
  measurement says exactly that.
- The bundle delta is raw bytes before compression; it is a cost, not a
  runtime claim.
