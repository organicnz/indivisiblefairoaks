#!/usr/bin/env bun
/**
 * Measure the React Compiler on a real production build.
 *
 * The surface is the historical ICE map at `/ice-alerts?view=history`. One
 * cycle selects Conroe in the city list and then clears it. That is a real
 * client interaction: it updates the selected-city panel, the long sidebar,
 * the map view, and the city brief, without a route change.
 *
 * For every batch this records two kinds of evidence:
 *
 *   1. In-page click-to-settled latency, measured with `performance.now()`
 *      around a real DOM click and a requestAnimationFrame wait.
 *   2. Chrome DevTools Protocol `Performance` counters for script, task and
 *      layout time. `ScriptDuration` is the number the compiler should move
 *      if it is doing useful memoization; wall-clock latency can be dominated
 *      by paint, IPC and the map animation.
 *
 * The benchmark blocks every non-loopback request and fulfills `/api/ice-case`
 * with a fixture, so a run does not depend on tile servers, analytics or an
 * AI response. The page's server-rendered heat-map snapshot is still the
 * application's own data, read through the same production server.
 *
 * Usage:
 *   bun benchmarks/react-compiler/measure.mjs --url http://127.0.0.1:3311 \
 *     --label compiler-on --runs 5 --cycles 20
 *
 * `--out` writes the JSON summary to a file. `--compiler on|off`, `--build-id`
 * and `--commit` label the build in that summary. `--headed` opens the browser.
 * The full method and the recorded numbers are in README.md beside this file.
 */
import { chromium } from '@playwright/test';

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const baseUrl = argument('--url', 'http://127.0.0.1:3311').replace(/\/+$/, '');
const label = argument('--label', 'unlabelled');
const runs = Number(argument('--runs', '5'));
const cycles = Number(argument('--cycles', '20'));
const outputPath = argument('--out', '');
const compilerState = argument('--compiler', 'unknown');
const buildId = argument('--build-id', 'unknown');
const commit = argument('--commit', 'unknown');
const headed = process.argv.includes('--headed');

if (!Number.isInteger(runs) || runs < 1 || !Number.isInteger(cycles) || cycles < 1) {
  throw new Error('--runs and --cycles must be positive integers');
}
new URL(baseUrl);

const CITY_BRIEF = {
  headline: 'Conroe city total, in context',
  brief:
    'This is a deterministic fixture for the benchmark. It keeps the city brief in its ready state so the measured interaction is the map selection, not an AI response.',
  caveats: ['Benchmark fixture, not a real context brief.'],
  generatedAt: '2026-12-01T00:00:00.000Z',
  generatedBy: 'dataset',
  image: null,
  imageNotice: 'Benchmark fixture; no image.',
  city: {
    city: 'Conroe',
    state: 'Texas',
    stateCode: 'TX',
    count: 1,
    rank: 1,
    sharePercent: 0,
  },
  source: {
    name: 'Benchmark fixture',
    url: 'https://example.com/source',
    release: '2026 fixture',
    citation: 'Benchmark fixture',
    periodStart: '2026-01-01',
    periodEnd: '2026-12-01',
  },
};

function quantile(values, q) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const fraction = position - base;
  const next = sorted[base + 1];
  return next === undefined ? sorted[base] : sorted[base] + (next - sorted[base]) * fraction;
}

function median(values) {
  return quantile(values, 0.5);
}

function round(value) {
  return value === null ? null : Math.round(value * 1000) / 1000;
}

function cityButton(page) {
  return page.locator('button[aria-pressed]').filter({ hasText: 'Conroe' }).first();
}

/**
 * The measured loop runs inside the page. That removes Playwright's
 * per-click IPC from the latency, and it lets one CDP metrics window cover
 * exactly `cycles` complete select/clear pairs. The clicks are real DOM
 * clicks through React's delegated event system, not direct state mutations.
 */
async function measureCycles(page, count) {
  return page.evaluate(async (cycleCount) => {
    const findCity = () => {
      const button = [...document.querySelectorAll('button[aria-pressed]')].find((candidate) =>
        candidate.textContent?.includes('Conroe')
      );
      if (!button) throw new Error('Conroe button not found');
      return button;
    };

    const waitFor = (predicate, description) =>
      new Promise((resolve, reject) => {
        const startedAt = performance.now();
        const tick = () => {
          if (predicate()) {
            resolve(performance.now());
            return;
          }
          if (performance.now() - startedAt > 15_000) {
            reject(new Error(`Timed out waiting for ${description}`));
            return;
          }
          requestAnimationFrame(tick);
        };
        tick();
      });

    const selectLatencies = [];
    const clearLatencies = [];

    for (let index = 0; index < cycleCount; index += 1) {
      const city = findCity();
      const selectStartedAt = performance.now();
      city.click();
      await waitFor(
        () =>
          city.getAttribute('aria-pressed') === 'true' &&
          document.querySelector('#ice-selected-city-title')?.textContent?.includes('Conroe'),
        'the selected city'
      );
      await waitFor(() => {
        const brief = document.querySelector('#ice-ai-brief-title')?.closest('section');
        return (
          brief?.getAttribute('aria-busy') === 'false' &&
          brief.textContent?.includes('Snapshot note')
        );
      }, 'the city brief');
      selectLatencies.push(performance.now() - selectStartedAt);

      const clear = document.querySelector('button[aria-label="Clear selected city"]');
      if (!clear) throw new Error('Clear selected city button not found');
      const clearStartedAt = performance.now();
      clear.click();
      await waitFor(() => !document.querySelector('#ice-selected-city-title'), 'the cleared city');
      clearLatencies.push(performance.now() - clearStartedAt);

      // Let effects from the clear settle before the next pair. The wait is
      // outside both measured intervals.
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }

    return { selectLatencies, clearLatencies };
  }, count);
}

const browser = await chromium.launch({ headless: !headed });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });

  // Keep the measured browser path offline and deterministic. The app's own
  // loopback server, its chunks and its API routes stay available; tile servers,
  // Supabase storage and analytics do not. The server still reads its heat-map
  // snapshot through the application's normal data path.
  await context.route('**/*', async (route) => {
    const host = new URL(route.request().url()).hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      await route.continue();
      return;
    }
    await route.abort();
  });
  await context.route('**/api/ice-case', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(CITY_BRIEF),
    })
  );

  const page = await context.newPage();
  const response = await page.goto(`${baseUrl}/ice-alerts?view=history`, {
    waitUntil: 'domcontentloaded',
    timeout: 120_000,
  });
  if (!response || response.status() >= 400) {
    throw new Error(`The map page returned HTTP ${response?.status() ?? 'no response'}`);
  }

  await page.locator('#ice-map-panel[data-map-status="ready"]').waitFor({ timeout: 60_000 });
  await cityButton(page).waitFor({ timeout: 30_000 });

  // Warm up module loading, the snapshot, the brief cache and the map's first
  // fly-to through the same interaction path as the measured batches. Two cycles
  // leave the map centered on Conroe, so the measured fly-to is stable rather
  // than a two-second animation that would swamp React work.
  await measureCycles(page, 2);
  await page.waitForTimeout(1500);

  const client = await context.newCDPSession(page);
  await client.send('Performance.enable');

  async function performanceMetrics() {
    const { metrics } = await client.send('Performance.getMetrics');
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  }

  const batches = [];
  for (let index = 0; index < runs; index += 1) {
    const before = await performanceMetrics();
    const measured = await measureCycles(page, cycles);
    const after = await performanceMetrics();

    const scriptMs = ((after.ScriptDuration ?? 0) - (before.ScriptDuration ?? 0)) * 1000;
    const taskMs = ((after.TaskDuration ?? 0) - (before.TaskDuration ?? 0)) * 1000;
    const layoutMs = ((after.LayoutDuration ?? 0) - (before.LayoutDuration ?? 0)) * 1000;

    batches.push({
      selectMedianMs: median(measured.selectLatencies),
      selectP95Ms: quantile(measured.selectLatencies, 0.95),
      clearMedianMs: median(measured.clearLatencies),
      clearP95Ms: quantile(measured.clearLatencies, 0.95),
      scriptMsPerCycle: scriptMs / cycles,
      taskMsPerCycle: taskMs / cycles,
      layoutMsPerCycle: layoutMs / cycles,
      selectLatencies: measured.selectLatencies,
      clearLatencies: measured.clearLatencies,
    });

    await page.waitForTimeout(100);
  }

  const allSelect = batches.flatMap((batch) => batch.selectLatencies);
  const allClear = batches.flatMap((batch) => batch.clearLatencies);
  const summary = {
    label,
    surface: '/ice-alerts?view=history',
    interaction: 'select Conroe in the city list, then clear the selected city',
    compiler: compilerState,
    buildId,
    commit,
    baseUrl,
    measuredAt: new Date().toISOString(),
    runs,
    cyclesPerRun: cycles,
    batches: batches.map(({ selectLatencies, clearLatencies, ...batch }) => ({
      ...batch,
      selectMedianMs: round(batch.selectMedianMs),
      selectP95Ms: round(batch.selectP95Ms),
      clearMedianMs: round(batch.clearMedianMs),
      clearP95Ms: round(batch.clearP95Ms),
      scriptMsPerCycle: round(batch.scriptMsPerCycle),
      taskMsPerCycle: round(batch.taskMsPerCycle),
      layoutMsPerCycle: round(batch.layoutMsPerCycle),
    })),
    aggregate: {
      selectMedianMs: round(median(allSelect)),
      selectP95Ms: round(quantile(allSelect, 0.95)),
      clearMedianMs: round(median(allClear)),
      clearP95Ms: round(quantile(allClear, 0.95)),
      scriptMsPerCycle: round(median(batches.map((batch) => batch.scriptMsPerCycle))),
      taskMsPerCycle: round(median(batches.map((batch) => batch.taskMsPerCycle))),
      layoutMsPerCycle: round(median(batches.map((batch) => batch.layoutMsPerCycle))),
    },
  };

  console.log(JSON.stringify(summary, null, 2));
  if (outputPath) await Bun.write(outputPath, `${JSON.stringify(summary, null, 2)}\n`);
} finally {
  await browser.close();
}
