import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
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

/** Parse the `rgb()`/`rgba()` string a browser returns for a painted colour. */
function parseRgb(value: string): [number, number, number] {
  const [r = 0, g = 0, b = 0] = (value.match(/\d+(?:\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  return [r, g, b];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(parseRgb(foreground));
  const second = relativeLuminance(parseRgb(background));
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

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

  await panel.evaluate((element) => {
    const reader = document.createElement('div');
    reader.className = 'cw site-copy';
    reader.innerHTML =
      '<h2>What we did</h2>' +
      '<blockquote class="cw-quote"><p>Democracy is a practice, not a spectator sport.</p></blockquote>' +
      '<p>Read <a id="reader-contrast-link" href="/events">the next action</a>.</p>';
    element.append(reader);
  });

  const body = await panel.evaluate((element) => {
    const quote = element.querySelector('blockquote.cw-quote');
    const quoteParagraph = quote?.querySelector('p');
    const bodyHeading = element.querySelector('.site-copy h2');
    const sectionHeading = element.querySelector('h2');
    if (!quote || !quoteParagraph || !bodyHeading || !sectionHeading) {
      throw new Error('injected reader body did not render');
    }
    const quoteStyle = getComputedStyle(quote);
    const paragraphStyle = getComputedStyle(quoteParagraph);
    return {
      quoteColor: quoteStyle.color,
      paragraphColor: paragraphStyle.color,
      quoteLineHeight: quoteStyle.lineHeight,
      paragraphLineHeight: paragraphStyle.lineHeight,
      paragraphMarginBottom: paragraphStyle.marginBottom,
      bodyFamily: getComputedStyle(bodyHeading).fontFamily,
      sectionFamily: getComputedStyle(sectionHeading).fontFamily,
    };
  });

  // The generic `.site-copy p` rule must not flatten the quote's own colour or
  // line rhythm, and it must not add a stray bottom margin.
  expect(body.paragraphColor).toBe(body.quoteColor);
  expect(body.paragraphLineHeight).toBe(body.quoteLineHeight);
  expect(body.paragraphMarginBottom).toBe('0px');
  expect(body.bodyFamily).toBe(body.sectionFamily);
  expect(body.bodyFamily.toLowerCase()).toContain('fraunces');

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
    const link = document.getElementById('reader-contrast-link');
    if (!quote || !bareQuote || !link) throw new Error('dark reader probe did not render');
    return { quote: read(quote), bareQuote: read(bareQuote), link: read(link) };
  });

  expect(darkColors.link.decoration).toBe('2px');
  for (const measured of [darkColors.quote, darkColors.bareQuote, darkColors.link]) {
    expect(contrastRatio(measured.color, measured.background)).toBeGreaterThanOrEqual(4.5);
  }
  await darkPage.close();
});
