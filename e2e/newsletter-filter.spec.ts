import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
  test,
} from '@playwright/test';
import {
  E2E_NEWS_FIXTURE_GRID_POST,
  E2E_NEWS_FIXTURE_LEAD_POST,
} from '../src/lib/e2e-news-fixture';
import { gotoHydrated, gotoRoute } from './helpers/navigation';

type FilterLayout = {
  searchWidth: number;
  searchTop: number;
  searchToPanelRatio: number;
  groupTop: number;
  groupSlack: number;
  panelHeight: number;
};

/**
 * Read the boxes that define the archive filter's row contract.
 *
 * `groupSlack` is the unused width inside the topic column. A healthy desktop
 * layout sizes that column to its chips; a forced flex-basis leaves a large
 * empty tail and squeezes the search field.
 */
async function readFilterLayout(page: Page): Promise<FilterLayout> {
  return page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('[data-testid="newsletter-search"]');
    const panel = document.querySelector<HTMLElement>('[data-testid="newsletter-filter-panel"]');
    const group = panel?.querySelector<HTMLElement>(
      '[role="group"][aria-label="Filter bulletins by topic"]'
    );

    if (!input || !panel || !group) {
      throw new Error(
        'The newsletter filter bar did not render its search, panel, and topic group.'
      );
    }

    const search = input.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    const groupBox = group.getBoundingClientRect();
    const chips = [...group.querySelectorAll<HTMLElement>('button')].filter(
      (chip) => chip.getClientRects().length > 0
    );
    const contentRight = chips.length
      ? Math.max(...chips.map((chip) => chip.getBoundingClientRect().right))
      : groupBox.left;

    return {
      searchWidth: search.width,
      searchTop: search.top,
      searchToPanelRatio: search.width / panelBox.width,
      groupTop: groupBox.top,
      groupSlack: groupBox.width - (contentRight - groupBox.left),
      panelHeight: panelBox.height,
    };
  });
}

async function installClipboardShareFallback(
  page: Page,
  context: BrowserContext,
  browserName: string
): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
  });
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  }
}

async function readCanonical(page: Page): Promise<string> {
  const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
  if (!canonical) throw new Error('The page did not render a canonical link.');
  return canonical;
}

async function expectShareCopy(
  page: Page,
  share: Locator,
  expectedUrl: string,
  browserName: string
): Promise<void> {
  await share.focus();
  await share.click();

  await expect(share).toContainText('Link copied');
  await expect(share).toHaveAccessibleName(/^Link copied /i);
  await expect(share).toBeFocused();
  await expect(share.locator('..').getByTestId('share-link-status')).toHaveText(
    'Link copied to clipboard'
  );

  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expectedUrl);
  }
}

async function expectArchiveCardShare({
  page,
  browserName,
  cardText,
  shareName,
  expectedUrl,
}: {
  page: Page;
  browserName: string;
  cardText: string | RegExp;
  shareName: string | RegExp;
  expectedUrl: string;
}): Promise<void> {
  const card = page.locator('article').filter({ hasText: cardText }).first();
  const share = card.getByTestId('share-link-button');
  await expect(share).toBeVisible();
  await expect(share).toHaveAccessibleName(shareName);
  await expectShareCopy(page, share, expectedUrl, browserName);
}

test.describe('/newsletters filter layout', () => {
  test('desktop keeps the search field wide when the topic list is short', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/newsletters');

    await expect(page.getByTestId('newsletter-search')).toBeVisible();
    const group = page.getByRole('group', { name: 'Filter bulletins by topic' });
    await expect(group).toBeVisible();

    /*
     * The seeded archive has enough topics to fill the old forced 2fr column,
     * which is why the regression was not obvious. Reduce it to the All Topics
     * chip — the state a new or short archive has — so the desktop invariant is
     * tested against the condition that exposed it.
     */
    await group.evaluate((element) => {
      for (const button of [...element.querySelectorAll('button')].slice(1)) {
        button.remove();
      }
    });

    const layout = await readFilterLayout(page);
    expect(layout.searchWidth).toBeGreaterThanOrEqual(480);
    expect(layout.searchToPanelRatio).toBeGreaterThanOrEqual(0.5);
    expect(layout.groupSlack).toBeLessThanOrEqual(40);
    expect(layout.panelHeight).toBeLessThanOrEqual(160);
  });

  test('mobile stacks the search field above the topic chips at full width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/newsletters');

    await expect(page.getByTestId('newsletter-search')).toBeVisible();
    const layout = await readFilterLayout(page);

    expect(layout.searchWidth).toBeGreaterThanOrEqual(280);
    expect(layout.searchToPanelRatio).toBeGreaterThanOrEqual(0.8);
    expect(layout.searchTop).toBeLessThan(layout.groupTop);
  });
});

function actionAlertsRateLimitIp(testInfo: TestInfo): string {
  const projects = ['chromium', 'webkit-mobile', 'chromium-android'];
  const slot = Math.max(0, projects.indexOf(testInfo.project.name));
  return `203.0.113.${10 + slot * 4 + testInfo.retry}`;
}

async function submitActionAlertsForm(
  page: Page,
  path: string,
  email: string,
  rateLimitIp: string
): Promise<void> {
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': rateLimitIp });
  await gotoHydrated(page, path);

  const section = page.getByRole('region', { name: 'Subscribe to Action Alerts' });
  await expect(section).toBeVisible();
  await section.getByLabel('First Name (optional)').fill('E2E Subscriber');
  await section.getByLabel('Email Address').fill(email);
  await section.getByRole('button', { name: 'Subscribe', exact: true }).click();

  const status = section.getByRole('status');
  await expect(status).toContainText('Check your inbox to confirm');
  await expect(status).toContainText(
    'Check your inbox and click the confirmation link to finish subscribing.'
  );
  await expect(section).not.toContainText("You're subscribed to Action Alerts");
}

test.describe('Action Alerts server action wiring', () => {
  test('submits the shared form on /news through the E2E short-circuit', async ({
    page,
  }, testInfo) => {
    await submitActionAlertsForm(
      page,
      '/news',
      'news-alerts-e2e@indivisiblefairoaks.org',
      actionAlertsRateLimitIp(testInfo)
    );
  });

  test('submits the shared form on /newsletters through the E2E short-circuit', async ({
    page,
  }, testInfo) => {
    await submitActionAlertsForm(
      page,
      '/newsletters',
      'newsletters-alerts-e2e@indivisiblefairoaks.org',
      actionAlertsRateLimitIp(testInfo)
    );
  });
});

test.describe('reader share actions', () => {
  test('copies and announces the canonical issue URL when native sharing is unavailable', async ({
    page,
    context,
    browserName,
  }) => {
    await installClipboardShareFallback(page, context, browserName);
    await gotoRoute(page, '/newsletters/summer-action-bulletin-2026');
    const canonical = await readCanonical(page);
    expect(canonical).toContain('/newsletters/summer-action-bulletin-2026');

    const share = page.getByTestId('share-link-button');
    await expect(share).toBeVisible();
    await expect(share).toHaveAccessibleName(/^Share .*Summer Action Bulletin/i);
    await expectShareCopy(page, share, canonical, browserName);
  });

  test('copies the canonical URL from a bulletin archive card on /newsletters', async ({
    page,
    context,
    browserName,
  }) => {
    await installClipboardShareFallback(page, context, browserName);
    await gotoRoute(page, '/newsletters');
    const archiveCanonical = await readCanonical(page);
    expect(archiveCanonical).toContain('/newsletters');

    const expectedUrl = `${archiveCanonical.replace(/\/$/, '')}/summer-action-bulletin-2026`;
    await expectArchiveCardShare({
      page,
      browserName,
      cardText: 'Summer Action Bulletin',
      shareName: /^Share .*Summer Action Bulletin/i,
      expectedUrl,
    });
  });

  test('copies canonical URLs from the lead and grid archive cards on /news', async ({
    page,
    context,
    browserName,
  }) => {
    await installClipboardShareFallback(page, context, browserName);
    await gotoRoute(page, '/news');
    const archiveCanonical = await readCanonical(page);
    expect(archiveCanonical).toContain('/news');

    await expectArchiveCardShare({
      page,
      browserName,
      cardText: E2E_NEWS_FIXTURE_LEAD_POST.title,
      shareName: `Share ${E2E_NEWS_FIXTURE_LEAD_POST.title}`,
      expectedUrl: new URL(`/${E2E_NEWS_FIXTURE_LEAD_POST.slug}`, archiveCanonical).toString(),
    });
    await expectArchiveCardShare({
      page,
      browserName,
      cardText: E2E_NEWS_FIXTURE_GRID_POST.title,
      shareName: `Share ${E2E_NEWS_FIXTURE_GRID_POST.title}`,
      expectedUrl: new URL(`/${E2E_NEWS_FIXTURE_GRID_POST.slug}`, archiveCanonical).toString(),
    });
  });
});
