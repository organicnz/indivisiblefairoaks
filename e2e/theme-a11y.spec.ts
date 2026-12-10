import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { contrastRatio } from './helpers/contrast';
import { gotoRoute } from './helpers/navigation';

/**
 * Dark-mode accessibility gate — the counterpart to `a11y.spec.ts`.
 *
 * The light-mode gate runs against whatever palette the browser chooses, which
 * is light. The theme conversion gave every page a dark half, and the dark
 * half is the half a diff cannot show: a surface that flipped without its ink
 * keeps its exact class list and changes nothing a reviewer can see. This gate
 * pins the dark palette with `colorScheme` and runs the same axe tags, so a
 * missing `dark:` variant fails CI instead of shipping an unreadable page to
 * every reader whose operating system asks for dark.
 *
 * The two sets are deliberately separate rather than one loop over two schemes:
 * each has its own failure list, so a regression names the palette it broke.
 * The exclusions match `a11y.spec.ts` — embedded YouTube players carry axe
 * findings neither palette controls.
 */

const PAGES: { path: string; name?: string }[] = [
  { path: '/' },
  { path: '/about' },
  { path: '/faqs' },
  { path: '/partners' },
  { path: '/contact' },
  { path: '/gallery' },
  { path: '/news', name: 'News & Updates' },
  { path: '/newsletters', name: 'Newsletters & Bulletins' },
  { path: '/events', name: 'Events' },
  { path: '/voter-info', name: 'Voter Information' },
  { path: '/choir', name: 'Resistance Choir' },
];

test('a11y: all public pages pass axe in the dark palette', async ({ page }) => {
  // Eleven full-page axe scans are CPU-bound; the shared gate runs two
  // workers, and the default 60s budget is not enough when the a11y scan
  // shares the host. Slow mode triples it without weakening any assertion.
  test.slow();
  // Fold the OS preference into the palette the same way the bootstrap script
  // does, so this exercises the attribute path a dark-mode reader actually
  // gets rather than only the media query.
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });

  const failures: { page: string; violations: string[] }[] = [];

  for (const { path, name } of PAGES) {
    // `load` waits on every subresource; the rendered DOM is what axe scans.
    await gotoRoute(page, path);
    // The attribute is set before paint by the inline bootstrap script; a page
    // that never took the palette is the failure this gate exists for, and axe
    // would read it as a light page and pass. `color-scheme` is the browser's
    // native half of the same contract: asserting only the attribute would let
    // a stylesheet that never adopts the dark palette pass.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    await page.waitForTimeout(400);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('iframe[src*="youtube.com"], iframe[src*="youtube-nocookie.com"]')
      .analyze();

    const serious = results.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? '')
    );

    if (serious.length > 0) {
      failures.push({
        page: name ?? path,
        violations: serious.map(
          (v) =>
            `${v.id}: ${v.help} - targets: ${JSON.stringify(v.nodes?.map((n) => ({ target: n.target, summary: n.failureSummary })) || [])}`
        ),
      });
    }
  }

  expect(
    failures,
    `serious a11y violations in the dark palette:\n${failures
      .map((f) => `  ${f.page}: ${f.violations.join(', ')}`)
      .join('\n')}`
  ).toEqual([]);
});

/**
 * The bulletin reader's public plate and body rules.
 *
 * The editor preview renders the same `NewsletterIssueBody`; a regression here
 * is a regression in both surfaces. The injected body uses the serializer's
 * exact classes because the seeded bulletin predates the block editor and has
 * no body of its own. This measures real computed styles in the app's CSS, not
 * a class list: the previous preview failed this way while every unit test
 * passed.
 */
test('bulletin reader keeps its plate, quote rhythm and dark link contrast', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto('/newsletters/summer-action-bulletin-2026');

  const panel = page.getByTestId('newsletter-issue-body');

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 950 : 844 });
    await page.waitForTimeout(100);
    await expect(panel).toBeVisible();

    const plate = await panel.evaluate((element) => {
      const style = getComputedStyle(element);
      const label = element.querySelector('.civic-section-index');
      const sectionHeading = element.querySelector('h2');
      if (!label || !sectionHeading) throw new Error('bulletin reader label is missing');
      return {
        background: style.backgroundColor,
        radius: style.borderRadius,
        border: style.borderTopWidth,
        shadow: style.boxShadow,
        labelFontSize: getComputedStyle(label).fontSize,
        labelWeight: getComputedStyle(label).fontWeight,
        labelTransform: getComputedStyle(label).textTransform,
        sectionFamily: getComputedStyle(sectionHeading).fontFamily,
      };
    });

    expect(plate.background).toBe('rgb(251, 248, 240)');
    expect(plate.radius).toBe('2px');
    expect(plate.border).toBe('1px');
    expect(plate.shadow).toBe('none');
    expect(plate.labelFontSize).toBe('11px');
    expect(plate.labelWeight).toBe('700');
    expect(plate.labelTransform).toBe('uppercase');
    expect(plate.sectionFamily.toLowerCase()).toContain('fraunces');

    const dateLabel = page.locator('.civic-page .civic-section-index').first();
    const topic = page.getByText('Election Defense', { exact: true }).first();
    const dateMetrics = await dateLabel.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        textTransform: style.textTransform,
      };
    });
    const topicMetrics = await topic.evaluate((element) => {
      const style = getComputedStyle(element);
      return { fontSize: style.fontSize, fontWeight: style.fontWeight };
    });
    expect(dateMetrics).toEqual({
      fontSize: '11px',
      fontWeight: '700',
      textTransform: 'uppercase',
    });
    expect(topicMetrics).toEqual({ fontSize: '10px', fontWeight: '600' });
  }

  await page.setViewportSize({ width: 1440, height: 950 });

  // A fixed probe outside the React tree. Appending to the server-rendered
  // panel raced hydration: the client could replace the panel's children
  // between the injection and the measurement, and a detached paragraph
  // reports empty computed styles. The probe keeps the same
  // `.civic-page` > `.civic-panel` > `.site-copy` chain, so it measures the
  // real public CSS without competing with the client tree.
  await page.evaluate(() => {
    const shell = document.createElement('div');
    shell.id = 'light-reader-probe';
    shell.className = 'civic-page civic-panel';
    shell.style.cssText =
      'position:fixed;left:-10000px;top:0;z-index:-1;width:40rem;padding:1rem;' +
      'background:var(--surface-card);border:1px solid var(--border);';
    const reader = document.createElement('div');
    reader.className = 'cw site-copy';
    reader.innerHTML =
      '<h2>What we did</h2>' +
      '<blockquote class="cw-quote"><p>Democracy is a practice, not a spectator sport.</p></blockquote>' +
      '<blockquote id="light-bare-quote">A legacy quote without the block class.</blockquote>' +
      '<div class="cw-callout cw-callout--info"><p id="light-callout">Doors open at 6:30 pm.</p></div>' +
      '<div class="cw-callout cw-callout--action"><p id="light-callout-action">Bring a friend.</p></div>' +
      '<div class="cw-callout cw-callout--warning"><p id="light-callout-warning">Weather may change.</p></div>' +
      '<table class="cw-table"><tbody><tr><td><p>First row</p></td></tr>' +
      '<tr><td><p id="light-table-cell">Second row</p></td></tr></tbody></table>' +
      '<p>Read <a id="reader-contrast-link" href="/events">the next action</a>.</p>';
    shell.append(reader);
    document.body.append(shell);
  });

  const sectionFamily = await panel.evaluate(
    (element) => getComputedStyle(element.querySelector('h2') ?? element).fontFamily
  );
  const body = await page.locator('#light-reader-probe').evaluate((element) => {
    const readInk = (target: Element) => {
      const style = getComputedStyle(target);
      let node = target as HTMLElement | null;
      let background = 'rgba(0, 0, 0, 0)';
      while (node) {
        const value = getComputedStyle(node).backgroundColor;
        if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') {
          background = value;
          break;
        }
        node = node.parentElement;
      }
      return { color: style.color, background };
    };
    const quote = element.querySelector('blockquote.cw-quote');
    const quoteParagraph = quote?.querySelector('p');
    const bareQuote = element.querySelector('#light-bare-quote');
    const callout = element.querySelector('#light-callout');
    const calloutAction = element.querySelector('#light-callout-action');
    const calloutWarning = element.querySelector('#light-callout-warning');
    const tableCell = element.querySelector('#light-table-cell');
    const bodyHeading = element.querySelector('.site-copy h2');
    if (!quote || !quoteParagraph || !bareQuote || !callout || !tableCell) {
      throw new Error('injected reader body did not render');
    }
    if (!calloutAction || !calloutWarning) throw new Error('callout probe did not render');
    if (!bodyHeading) throw new Error('reader heading is missing');
    const quoteStyle = getComputedStyle(quote);
    const paragraphStyle = getComputedStyle(quoteParagraph);
    return {
      quoteColor: quoteStyle.color,
      paragraphColor: paragraphStyle.color,
      quoteLineHeight: quoteStyle.lineHeight,
      paragraphLineHeight: paragraphStyle.lineHeight,
      paragraphMarginBottom: paragraphStyle.marginBottom,
      quoteInk: readInk(quoteParagraph),
      bareQuoteInk: readInk(bareQuote),
      calloutInk: readInk(callout),
      calloutActionInk: readInk(calloutAction),
      calloutWarningInk: readInk(calloutWarning),
      tableInk: readInk(tableCell),
      bodyFamily: getComputedStyle(bodyHeading).fontFamily,
    };
  });

  // The generic `.site-copy p` rule must not flatten the quote's own colour or
  // line rhythm, and it must not add a stray bottom margin.
  expect(body.paragraphColor).toBe(body.quoteColor);
  expect(body.paragraphLineHeight).toBe(body.quoteLineHeight);
  expect(body.paragraphMarginBottom).toBe('0px');
  expect(body.bodyFamily).toBe(sectionFamily);
  expect(body.bodyFamily.toLowerCase()).toContain('fraunces');

  // The same adaptive ink must clear AA on paper for every reader path, not
  // only the block quote.
  for (const measured of [
    body.quoteInk,
    body.bareQuoteInk,
    body.calloutInk,
    body.calloutActionInk,
    body.calloutWarningInk,
    body.tableInk,
  ]) {
    expect(contrastRatio(measured.color, measured.background)).toBeGreaterThanOrEqual(4.5);
  }
  // One ink token, not two near-identical ones: the legacy blockquote and every
  // callout tone must resolve to the same adaptive colour as the quote.
  expect(body.bareQuoteInk.color).toBe(body.quoteInk.color);
  expect(body.calloutInk.color).toBe(body.quoteInk.color);
  expect(body.calloutActionInk.color).toBe(body.quoteInk.color);
  expect(body.calloutWarningInk.color).toBe(body.quoteInk.color);

  // A second page boots directly into the dark palette. Setting `data-theme`
  // after load is not enough: the theme store owns that attribute and writes it
  // back, so the previous version of this test measured the light colours and
  // passed. `colorScheme` is what the bootstrap script reads before paint.
  const darkPage = await page.context().newPage();
  await darkPage.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await darkPage.goto('/newsletters/summer-action-bulletin-2026');
  await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(darkPage.locator('html')).toHaveCSS('color-scheme', 'dark');

  // A fixed probe outside the React tree uses the reader's own
  // `.civic-page` > `.civic-panel` > `.site-copy` chain. It survives the client
  // re-render that follows hydration and keeps the measured background honest.
  await darkPage.evaluate(() => {
    const shell = document.createElement('div');
    shell.className = 'civic-page';
    shell.style.cssText =
      'position:fixed;left:1rem;bottom:1rem;z-index:9999;width:22rem;padding:1rem;' +
      'background:var(--surface-card);border:1px solid var(--border);';
    const reader = document.createElement('div');
    reader.className = 'cw site-copy civic-panel';
    reader.innerHTML =
      '<blockquote class="cw-quote"><p id="dark-quote">Democracy is a practice.</p></blockquote>' +
      '<blockquote id="dark-bare-quote">A legacy quote without the block class.</blockquote>' +
      '<div class="cw-callout cw-callout--info"><p id="dark-callout">Doors open at 6:30 pm.</p></div>' +
      '<div class="cw-callout cw-callout--action"><p id="dark-callout-action">Bring a friend.</p></div>' +
      '<div class="cw-callout cw-callout--warning"><p id="dark-callout-warning">Weather may change.</p></div>' +
      '<table class="cw-table"><tbody><tr><td><p>First row</p></td></tr>' +
      '<tr><td><p id="dark-table-cell">Second row</p></td></tr></tbody></table>' +
      '<p>Read <a id="reader-contrast-link" href="/events">the next action</a>.</p>';
    shell.append(reader);
    document.body.append(shell);
  });

  const darkLink = darkPage.locator('#reader-contrast-link');
  await expect(darkLink).toBeVisible();
  await darkLink.hover();

  const darkColors = await darkPage.evaluate(() => {
    const read = (element: Element) => {
      const style = getComputedStyle(element);
      let node = element as HTMLElement | null;
      let background = 'rgba(0, 0, 0, 0)';
      while (node) {
        const value = getComputedStyle(node).backgroundColor;
        if (value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') {
          background = value;
          break;
        }
        node = node.parentElement;
      }
      return { color: style.color, background, decoration: style.textDecorationThickness };
    };
    const quote = document.getElementById('dark-quote');
    const bareQuote = document.getElementById('dark-bare-quote');
    const callout = document.getElementById('dark-callout');
    const calloutAction = document.getElementById('dark-callout-action');
    const calloutWarning = document.getElementById('dark-callout-warning');
    const tableCell = document.getElementById('dark-table-cell');
    const link = document.getElementById('reader-contrast-link');
    if (!quote || !bareQuote || !callout || !tableCell || !link) {
      throw new Error('dark reader probe did not render');
    }
    if (!calloutAction || !calloutWarning) throw new Error('dark callout probe did not render');
    return {
      quote: read(quote),
      bareQuote: read(bareQuote),
      callout: read(callout),
      calloutAction: read(calloutAction),
      calloutWarning: read(calloutWarning),
      table: read(tableCell),
      link: read(link),
    };
  });

  expect(darkColors.link.decoration).toBe('2px');
  for (const measured of [
    darkColors.quote,
    darkColors.bareQuote,
    darkColors.callout,
    darkColors.calloutAction,
    darkColors.calloutWarning,
    darkColors.table,
    darkColors.link,
  ]) {
    expect(contrastRatio(measured.color, measured.background)).toBeGreaterThanOrEqual(4.5);
  }
  expect(darkColors.bareQuote.color).toBe(darkColors.quote.color);
  expect(darkColors.callout.color).toBe(darkColors.quote.color);
  expect(darkColors.calloutAction.color).toBe(darkColors.quote.color);
  expect(darkColors.calloutWarning.color).toBe(darkColors.quote.color);
  await darkPage.close();
});
