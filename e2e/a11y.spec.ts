import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { gotoRoute } from './helpers/navigation';

/**
 * Automated accessibility regression gate (WCAG 2.1 A/AA via axe-core).
 *
 * Runs against the production build served by the shared Playwright web
 * server. Covers the public surfaces customers actually traverse; auth-gated
 * routes (/account, /admin) are excluded — they require seeded credentials
 * and are exercised manually.
 *
 * Serious/critical violations fail CI. Moderate/minor findings are reported
 * but tolerated so the gate stays actionable instead of noisy.
 *
 * PERF: pages are scanned in one browser context per theme. Each new context
 * adds 2-3s of overhead on the swap-constrained host, so looping inside a
 * test is worth keeping.
 *
 * One test per theme, not one test for both. The gate used to scan both themes
 * inside a single case, which put 42 scans under one 180-second budget. On a
 * loaded host that budget ran out at the fourth page: run `46467956783`
 * (2026-11-30) failed the case at 3.2 min and its retry at 3.1 min, and the
 * error named `goto` on `/voter-info` instead of the budget that had already
 * been spent. Splitting by theme keeps the same scans and the same assertions,
 * gives each half its own timeout and retry, and names the theme that failed.
 */

const PAGES: { path: string; name?: string }[] = [
  { path: '/' },
  { path: '/about' },
  { path: '/events' },
  { path: '/voter-info', name: 'Voter Information' },
  { path: '/choir', name: 'Resistance Choir' },
  { path: '/news', name: 'News & Updates' },
  { path: '/newsletters', name: 'Newsletters & Bulletins' },
  { path: '/newsletters/summer-action-bulletin-2026', name: 'Newsletter issue' },
  { path: '/contact' },
  { path: '/gallery' },
  { path: '/links', name: 'Coalition Links' },
  { path: '/archive', name: 'Chapter Archive' },
  { path: '/donate' },
  { path: '/faqs' },
  { path: '/partners' },
  { path: '/privacy-policy', name: 'Privacy' },
  { path: '/terms-and-conditions', name: 'Terms' },
  // The empty state exercises the search page's shell (masthead, form, heading)
  // without coupling this CPU-bound accessibility gate to a request-time
  // Supabase full-text query. Query rendering is covered by search.spec.ts.
  { path: '/search', name: 'Search' },
  { path: '/login', name: 'Login' },
  { path: '/ice-alerts', name: 'ICE arrest heat map' },
  { path: '/this-page-does-not-exist', name: '404' },
];

const THEMES = ['light', 'dark'] as const;

test.describe('a11y', () => {
  for (const theme of THEMES) {
    test(`all public pages pass axe WCAG 2.1 A/AA in the ${theme} theme`, async ({ page }) => {
      test.slow();
      const failures: { page: string; violations: string[] }[] = [];

      for (const { path, name } of PAGES) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        // `load` waits on every subresource; the rendered DOM is what axe scans.
        // See helpers/navigation.ts for the failure that made that difference a
        // 360-second test timeout on `/choir`.
        await gotoRoute(page, path);
        await page.waitForTimeout(250);

        // The theme provider reacts to the emulated system scheme. Assert the
        // rendered surface actually switched before measuring contrast. The
        // native `color-scheme` must move with the attribute, or the browser
        // chrome and form controls can stay in the previous palette.
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveCSS('color-scheme', theme);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .exclude('iframe[src*="youtube.com"], iframe[src*="youtube-nocookie.com"]')
          .analyze();

        const serious = results.violations.filter((violation) =>
          ['serious', 'critical'].includes(violation.impact ?? '')
        );

        const summary = results.violations
          .map((v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodes)`)
          .join('\n');
        if (summary) {
          const detail = results.violations
            .filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''))
            .map((v) =>
              v.nodes
                .map((n) => `  ${v.id} → ${n.target.join(' ')} :: ${n.html.slice(0, 140)}`)
                .join('\n')
            )
            .join('\n');
          console.log(
            `\naxe findings on ${path} (${theme}):\n${summary}${detail ? `\n${detail}` : ''}`
          );
        }

        if (serious.length > 0) {
          failures.push({
            page: name ?? path,
            violations: serious.map((v) => `${v.id}: ${v.help}`),
          });
        }
      }

      expect(
        failures,
        `serious a11y violations (${theme}):\n${failures
          .map((f) => `  ${f.page}: ${f.violations.join(', ')}`)
          .join('\n')}`
      ).toEqual([]);
    });
  }
});
