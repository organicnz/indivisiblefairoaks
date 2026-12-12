#!/usr/bin/env bun
/**
 * dangerouslySetInnerHTML without a sanitizer guard.
 *
 * A use must call `sanitizeWPContent(` for block HTML or
 * `inlineHtmlFromStored(` for one inline run, on the same or the two preceding
 * lines. A `biome-ignore` suppression is the explicit exemption for a value
 * sanitized elsewhere (CopyRegion). Comments do not count: the guard reads the
 * code with comments removed, so prose cannot stand in for a call.
 */

const files = process.argv.slice(2);
const violations = [];

for (const file of files) {
  let content;
  try {
    content = await Bun.file(file).text();
  } catch {
    continue;
  }

  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('dangerouslySetInnerHTML')) continue;

    const start = Math.max(0, i - 2);
    const end = Math.min(lines.length, i + 3);
    const context = lines.slice(start, end).join('\n');

    // JSON-LD and inline theme bootstrap are not CMS content: JSON-LD is
    // escaped via serializeJsonLd, and theme bootstrap is emitted from the
    // pure themeBootstrapScript() with no user interpolation.
    if (context.includes('application/ld+json')) continue;
    if (context.includes('themeBootstrapScript') || context.includes('theme-bootstrap')) continue;

    const code = context.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const callsSanitizer = /\b(?:sanitizeWPContent|inlineHtmlFromStored)\s*\(/.test(code);
    const explicitExemption = context.includes(
      'biome-ignore lint/security/noDangerouslySetInnerHtml'
    );
    if (!callsSanitizer && !explicitExemption) {
      violations.push(`  ${file}:${i + 1}`);
    }
  }
}

if (violations.length > 0) {
  console.log('');
  console.log('✖  dangerouslySetInnerHTML without a nearby sanitizer call:');
  for (const v of violations) console.log(v);
  console.log('');
  console.log('   Wrap with: sanitizeWPContent(yourContent), or');
  console.log('   inlineHtmlFromStored(yourCell) for one inline run.');
  console.log('   (JSON-LD <script type="application/ld+json"> is exempt — it is');
  console.log('    escaped by serializeJsonLd, not CMS content.)');
  console.log('');
  process.exit(1);
}
