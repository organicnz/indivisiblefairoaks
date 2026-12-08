import { expect, test } from '@playwright/test';
import { gotoRoute } from './helpers/navigation';

const LOCATION_STAMP = 'Fair Oaks · Carmichael, CA';

test.describe('header content', () => {
  test('keeps the ICE Alert link in its own landmark without the duplicate hero stamp', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    // Commit + landmark, not `load`: a stalled third-party subresource is not
    // what this spec is about, and waiting on it cost 144 s in run 46467956783.
    await gotoRoute(page, '/');

    // The banner is the real client-rendered header; the Suspense fallback is a
    // plain aria-hidden div, so this also waits for hydration before checking
    // the absence of the old label.
    const banner = page.getByRole('banner');
    const alertNavigation = banner.getByRole('navigation', {
      name: 'ICE alerts',
      exact: true,
    });
    const iceAlert = alertNavigation.getByRole('link', {
      name: 'ICE Alert',
      exact: true,
    });

    await expect(alertNavigation).toBeVisible();
    await expect(iceAlert).toBeVisible();
    await expect(iceAlert).toHaveAttribute('href', '/ice-alerts');
    await expect(
      banner
        .getByRole('navigation', { name: 'Primary', exact: true })
        .getByRole('link', { name: 'ICE Alert', exact: true })
    ).toHaveCount(0);
    await expect(banner).not.toContainText(LOCATION_STAMP);
    await expect(banner.locator('[data-data-point="header.logo.subtitle"]:visible')).toHaveText(
      'Fair Oaks & Carmichael'
    );

    // #183 removed the duplicate hero stamp; the header is the only location
    // label, so the main content must not bring the old copy back.
    await expect(
      page.locator('#main-content').locator('[data-data-point="home.hero.location_stamp"]')
    ).toHaveCount(0);
    await expect(page.locator('#main-content')).not.toContainText(LOCATION_STAMP);

    // The alert landmark must keep exposing the active-page semantics on its
    // own route, not just exist on the homepage.
    await gotoRoute(page, '/ice-alerts');
    await expect(iceAlert).toHaveAttribute('aria-current', 'page');
  });
});
