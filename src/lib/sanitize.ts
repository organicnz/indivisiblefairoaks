/**
 * Shared sanitization utilities for WordPress-migrated and user-generated content.
 * All functions are fail-safe: they never throw and return '' on error.
 */
import sanitizeHtml, { type IOptions } from 'sanitize-html';
import { truncateGraphemes } from '@/lib/editor/graphemes';
import { getStorageUrl } from './supabase';

export const SPAM_KEYWORDS = [
  'casino',
  'slot',
  'betting',
  'gambling',
  'poker',
  'bingo',
  'bonus',
  'rtp',
  'vavada',
  '1xbet',
  'mostbet',
  'pin-up',
  'vulcan',
  'mahjong',
  'sweet bonanza',
  'judi',
  'genset',
  'daftar',
  'situs',
  'gacor',
  'olympus',
  'sbobet',
  'spaceman',
  'pragmatic',
  'xanax',
  'steroid',
  'kasyno',
  'betsala',
  'jeetcity',
  'wazamba',
  'moonwin',
  'winspirit',
  'loto',
  'apuesta',
  'hellspincassino',
  'candyspinz',
  'wildsino',
  'f12bet',
  'mangsatoto',
  '1winrussia',
  'φρουτακια',
  'лото клуб',
  'vavada.az',
  'stake casino',
  'jeet city',
  '1xbet uz',
  'apuesta-360',
] as const;

import { isTrustedHost, TRUSTED_DOMAINS } from '@/lib/trusted-links';

// Re-exported: this list has always been reachable from here, and moving it
// behind a shared module should not move the public name with it.
export { TRUSTED_DOMAINS };

/**
 * Class/id fragments identifying Google Sites page furniture. The CMS was
 * imported from a Google Site whose navigation was baked into every page body, so
 * each migrated page repeats "Search this site", "Skip to main content" and the
 * full sidebar nav several times over. Left in place it corrupts the page copy and,
 * worse, the meta description — which is derived from the first 150 characters of
 * the body, so SERP snippets began "IndivisibleFairOaks.org - Links Search this
 * site Embedded Files Skip to main content…".
 */
/**
 * Container tags whose contents are page furniture, never copy.
 *
 * Removed with their subtree by the pre-pass in `sanitizeWPContent`, because that
 * is the only mechanism in this file that drops a container's children — see the
 * note there on why `nonTextTags` and `exclusiveFilter` cannot.
 *
 * The CMS was migrated from Google Sites, so this list is the difference between
 * a page's furniture being dropped and being rendered in the middle of its copy —
 * and, because `htmlToExcerpt` runs this same sanitizer, between that appearing
 * in the SERP meta description as well.
 *
 * `form` is the one worth arguing for. Measured, not assumed: a `<form>` does
 * **not** leave a working control behind — `input` is not in `allowedTags` and is
 * always stripped. What it leaves is its children's *text* rendered as body copy
 * (a migrated search box contributes a bare "Go"), which is the same furniture
 * leak as `nav` rather than a fake control. It belongs here for that reason and
 * not a stronger one.
 *
 * Unreachable from the block editor, whose schema drops these at parse, and
 * entirely reachable from pasted or imported raw body HTML — which is exactly how
 * the migration arrived.
 */
const MIGRATED_PAGE_FURNITURE: readonly string[] = [
  'nav',
  'aside',
  'header',
  'footer',
  'template',
  'noscript',
  'details',
  'marquee',
  'listing',
  'form',
  'xmp',
  'plaintext',
  'object',
  'select',
];

const GOOGLE_SITES_CHROME = [
  'gs-',
  'gc-',
  'sites-',
  'googlesites',
  'skip to main',
  'skip to navigation',
  'embedded files',
  'search this site',
  'page-links',
  'globalnav',
  'globalfooter',
] as const;

/** Boilerplate phrases that survive as bare text once the wrappers are removed. */
const GOOGLE_SITES_PHRASES = [
  /\bSearch this site\b/gi,
  /\bSkip to main content\b/gi,
  /\bSkip to navigation\b/gi,
  /\bEmbedded Files\b/gi,
] as const;

/**
 * Whole-line chrome from the Google Sites text export.
 *
 * The CMS bodies are not HTML at all — the export stripped every tag and left
 * newline-separated text, so the page furniture is a run of literal lines at the
 * top ("Search this site", "Skip to main content", …) and another at the bottom
 * ("Report abuse", "Page details", "Page updated"). Tag-based stripping cannot
 * see any of it.
 */
const GOOGLE_SITES_CHROME_LINES: readonly RegExp[] = [
  /^search this site$/i,
  /^embedded files$/i,
  /^skip to main content$/i,
  /^skip to navigation$/i,
  /^report abuse$/i,
  /^page details$/i,
  /^page updated$/i,
  /^more$/i,
  /^indivisiblefairoaks\.org$/i,
  /^indivisiblefairoaks\.org\s*[-–—]\s*/i,
  /^indivisible fair Oaks/i,
  /^last edited by .*$/i,
] as const;

/**
 * Detects the Google Sites text-export format. Every cleanup below is gated on
 * this so it can never touch hand-authored or WordPress content.
 */
function looksLikeGoogleSitesExport(text: string): boolean {
  return /search this site/i.test(text) && /(skip to main content|embedded files)/i.test(text);
}

/**
 * Collapses a block of consecutive lines that is repeated verbatim.
 *
 * The exported pages carry the same sidebar navigation three or four times —
 * once per Google Sites layout region — which is why shipped meta descriptions
 * began "IndivisibleFairOaks.org - Links Search this site Embedded Files Skip to
 * main content…". Removing the duplicate copies keeps the first, which is the
 * one adjacent to real content.
 *
 * Scans longest block first so the maximal repeated run is collapsed in one
 * pass. Only blocks of three or more lines are considered: shorter repeats are
 * far more likely to be ordinary prose that happens to coincide.
 */
function collapseRepeatedBlocks(lines: string[], minBlockSize = 3): string[] {
  let working = lines;
  let removedSomething = true;

  while (removedSomething) {
    removedSomething = false;

    search: for (let size = working.length; size >= minBlockSize; size--) {
      for (let start = 0; start + size <= working.length; start++) {
        const block = working.slice(start, start + size);
        const key = block.join('\n');
        // Only collapse a block that repeats later in the document, and never
        // more than once per pass so overlapping copies cannot loop.
        for (let other = start + size; other + size <= working.length; other++) {
          const candidate = working.slice(other, other + size);
          if (candidate.join('\n') === key) {
            working = [...working.slice(0, other), ...working.slice(other + size)];
            removedSomething = true;
            break search;
          }
        }
      }
    }
  }

  return working;
}

/**
 * A line shaped like a Google Sites navigation label: title-cased, short, and
 * without sentence punctuation. Used only to find the end of a leading nav run.
 */
const NAV_LABEL_SHAPE = /^[\p{Lu}][\p{L}\p{N}&'’\- ]{0,40}$/u;

/**
 * Strips the leading sidebar-navigation run from an exported body.
 *
 * After the duplicate copies are collapsed, one copy survives at the top. The
 * export always puts it first (the "Home" logo link) and always lists the
 * current page among its own items — so the real page heading is the first line
 * that *repeats* something already in the run. That gives a general stop
 * condition with no hardcoded navigation vocabulary.
 *
 * Falls back to the label shape when nothing repeats, so a page whose title is
 * not itself a nav item still gets its chrome removed.
 */
function stripLeadingNavRun(lines: string[]): string[] {
  if (lines.length === 0 || lines[0].trim().toLowerCase() !== 'home') return lines;

  const seen = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    const key = lines[i].trim().toLowerCase();
    if (seen.has(key)) return lines.slice(i);
    seen.add(key);
    if (!NAV_LABEL_SHAPE.test(lines[i].trim())) return lines.slice(i);
  }

  // Every line looked like a label and nothing repeated — the whole document is
  // navigation, so there is no content left to keep.
  return [];
}

/**
 * Removes Google Sites page furniture from an exported plain-text body.
 * Returns the input unchanged for anything that is not an export.
 */
export function stripMigratedSiteChrome(text: string): string {
  if (!looksLikeGoogleSitesExport(text)) return text;

  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => !GOOGLE_SITES_CHROME_LINES.some((pattern) => pattern.test(line)));

  return stripLeadingNavRun(collapseRepeatedBlocks(lines)).join('\n');
}

const HTML_SANITIZE_OPTIONS: IOptions = {
  allowedTags: [
    'a',
    'abbr',
    'b',
    'blockquote',
    'br',
    'code',
    'del',
    'div',
    'em',
    'figcaption',
    'figure',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'hr',
    'i',
    'img',
    'li',
    'ol',
    'p',
    'pre',
    's',
    'span',
    'strong',
    'sub',
    'sup',
    'table',
    'tbody',
    'td',
    'th',
    'thead',
    'tr',
    'u',
    'ul',
  ],
  allowedAttributes: {
    '*': [
      'class',
      'id',
      'title',
      'aria-label',
      'aria-describedby',
      'role',
      'data-data-point',
      'data-copy-region',
      'data-theme',
      'data-theme-mode',
      'style',
    ],
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  // `discard` strips a tag but keeps its children, which is right for inline
  // markup and wrong for a container. Only ever applied to CMS `content.body`
  // strings — never to our own layout.
  //
  // These four are the raw-text elements, and this is genuinely all
  // `nonTextTags` is for: it sets sanitize-html's `skipText`, which suppresses
  // the *text* directly inside a disallowed tag. The containers are handled by
  // the pre-pass in `stripGoogleSitesFurniture` instead, which is the only
  // mechanism in this file that drops a subtree — see the note on
  // `exclusiveFilter` for why the obvious-looking option cannot do it.
  nonTextTags: ['script', 'style', 'textarea', 'option'],

  // Google Sites wraps its chrome in class/id markers that survive the class-name
  // filter, so those are matched here and the whole element dropped rather than
  // leaking "Search this site" and "Skip to main content" into page copy and
  // meta descriptions.
  //
  // This is the *only* correct use of `exclusiveFilter` in this file, and the
  // limit is worth stating because it is not obvious. For a tag that is already
  // disallowed, sanitize-html returns from its close handler before it ever
  // consults `exclusiveFilter` (`disallowedTagsMode: 'discard'` takes that
  // branch), so returning true here for `form` or `marquee` would do nothing at
  // all. Container removal is done in the pre-pass instead.
  exclusiveFilter: (frame) => {
    const marker = `${frame.attribs?.class ?? ''} ${frame.attribs?.id ?? ''}`.toLowerCase();
    return GOOGLE_SITES_CHROME.some((needle) => marker.includes(needle));
  },
  transformTags: {
    a: (_tagName, attribs) => ({
      tagName: 'a',
      attribs: attribs.target === '_blank' ? { ...attribs, rel: 'noopener noreferrer' } : attribs,
    }),
    // Inline styles and WordPress class names are rewritten here, on the
    // parsed attribute map, rather than by regexes over the source document.
    // The source-level passes this replaces matched attribute-shaped *prose*:
    // a paragraph ending `style=` lost its closing tag and published as
    // `style&gt;`, `class="wp-block"` written in a sentence was deleted along
    // with the words around it, and a class value could even span sibling
    // elements. A text node cannot carry an attribute, so the parser is the
    // only place this work is safe. It also catches unquoted `class=wp-x`,
    // which the source regexes never did.
    '*': sanitizeElementAttributes,
  },
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Utility to check if a given string contains spam keywords or non-latin characters.
 * Used for aggressively filtering out malicious injections or spam pages.
 */

/**');

/**
 * One keyword matcher for every call site: word boundaries plus an optional
 * inflection, so "casino" and "casinos" are caught while an ordinary word that
 * merely contains a keyword is not.
 *
 * The substring match this replaces deleted whole paragraphs, blocks and
 * buttons over English words. `SPAM_KEYWORDS` contains "bonus", "slot" and
 * "judi" — so a section about a sign-up bonus, a parking slot, or a judicial
 * review vanished on publish, and a contact message mentioning any of them was
 * rejected as spam. `sanitizeText` already matched on word boundaries; the two
 * HTML paths and the contact form did not, which is why a title survived
 * something its own body did not.
 *
 * The inflection allowance is load-bearing: "slots" and "casinos" are spam,
 * and `isSpamContent('hot slots action')` is pinned by a test.
 *
 * No `g` flag — these are reused with `test()`, and a sticky lastIndex would
 * make the answer depend on call order.
 */
const SPAM_PATTERNS = SPAM_KEYWORDS.map(
  (keyword) => new RegExp(`\\b${escapeRegex(keyword)}(?:s|es|ed|ing)?\\b`, 'i')
);

/** True when `text` contains a spam keyword as a word. */
export function containsSpamKeyword(text: string): boolean {
  return SPAM_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Utility to check if a given string contains spam keywords or non-latin characters.
 * Used for aggressively filtering out malicious injections or spam pages.
 */
export function isSpamContent(text: string): boolean {
  if (!text) return false;
  const lowerText = text.toLowerCase();

  // Check for spam keywords
  const hasSpamKeyword = containsSpamKeyword(lowerText);

  // Check for non-ASCII characters (spam payloads often use homoglyph alphabets).
  // \p{ASCII} covers U+0000–U+007F, identical to the old [^\x00-\x7F] range
  // but written without control escapes so linters stay quiet.
  const hasNonLatin = /[^\p{ASCII}]/u.test(text) && !lowerText.includes('indivisible');

  return hasSpamKeyword || hasNonLatin;
}

const INVALID_URL_ENTITY = '__invalid_url_entity__';

function decodeUrlEntities(value: string): string {
  const namedEntities: Record<string, string> = {
    amp: '&',
    apos: "'",
    colon: ':',
    gt: '>',
    lt: '<',
    quot: '"',
  };

  return value.replace(
    /&#(x[0-9a-f]+|[0-9]+);?|&(amp|apos|colon|gt|lt|quot);/gi,
    (match, numeric: string | undefined, named: string | undefined) => {
      if (numeric) {
        const code = numeric.toLowerCase().startsWith('x')
          ? Number.parseInt(numeric.slice(1), 16)
          : Number.parseInt(numeric, 10);
        return Number.isInteger(code) && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : INVALID_URL_ENTITY;
      }
      return named ? namedEntities[named.toLowerCase() as keyof typeof namedEntities] : match;
    }
  );
}

function normalizeUrlForSafety(value: string): string {
  return [...value]
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 0x20 && code !== 0x7f;
    })
    .join('');
}

/**
 * Strip dangerous execution schemes and layout hijack properties from inline CSS.
 * Blocks javascript:, expression(), vbscript:, @import, data:text/html,
 * and dangerous viewport-overlay properties (position, inset, top, bottom, left, right, z-index).
 */
function cleanStyleDeclarations(style: string): string {
  if (!style) return '';
  return style
    .split(';')
    .map((rule) => rule.trim())
    .filter((rule) => {
      if (!rule) return false;
      const lower = rule.toLowerCase().replace(/\s+/g, '');
      if (
        lower.includes('javascript:') ||
        lower.includes('expression(') ||
        lower.includes('vbscript:') ||
        lower.includes('@import') ||
        lower.includes('data:text/html')
      ) {
        return false;
      }
      const colonIdx = rule.indexOf(':');
      if (colonIdx === -1) return false;
      const prop = rule.slice(0, colonIdx).trim().toLowerCase();
      if (
        prop === 'position' ||
        prop === 'inset' ||
        prop === 'top' ||
        prop === 'bottom' ||
        prop === 'left' ||
        prop === 'right' ||
        prop === 'z-index' ||
        prop.startsWith('inset-')
      ) {
        return false;
      }
      return true;
    })
    .join('; ');
}

/** WordPress-generated class names that carry no meaning outside the WP theme. */
function isLegacyWordPressClass(className: string): boolean {
  return (
    className.startsWith('wp-') ||
    className.startsWith('elementor-') ||
    className.startsWith('freshio-') ||
    className === 'woocommerce' ||
    className.startsWith('yith-')
  );
}

/**
 * Normalizes the style and class attributes of one parsed tag.
 *
 * Runs from `transformTags`' wildcard, so it only ever sees attributes the
 * parser actually found on an element. The regexes this replaces ran over the
 * whole document and treated attribute-shaped text as markup: a paragraph
 * ending in `style=` lost its closing tag and published as `0&gt;`, and
 * `class="wp-block"` mentioned in a sentence was deleted with the surrounding
 * words. Neither is possible here — text nodes are not attributes.
 *
 * Doing this after parsing also makes the rewrite complete and precise in two
 * ways the source regexes were not: an unquoted `class=wp-x` is filtered, and
 * a `class`/`style`-shaped string inside another attribute's quoted value
 * (a `title`, say) is left alone.
 */
function sanitizeElementAttributes(tagName: string, attribs: Record<string, string>) {
  const sanitized: Record<string, string> = {};

  for (const [name, value] of Object.entries(attribs)) {
    if (name === 'style') {
      const style = cleanStyleDeclarations(value);
      if (style) sanitized[name] = style;
      continue;
    }
    if (name === 'class') {
      const classes = value
        .split(/\s+/)
        .filter((className) => className.length > 0 && !isLegacyWordPressClass(className))
        .join(' ')
        .trim();
      if (classes) sanitized[name] = classes;
      continue;
    }
    sanitized[name] = value;
  }

  return { tagName, attribs: sanitized };
}

/**
 * Removes WordPress artifacts, spam content, and XSS vectors from HTML strings.
 * Safe to call on any user-generated or legacy-migrated content.
 *
 * Hardened: handles quoted AND unquoted attributes, style vectors,
 * active-content elements (svg/math/video/etc), protocol-relative links,
 * and subdomain-aware trusted-domain checks.
 */
export function sanitizeWPContent(html: string): string {
  if (!html) return '';

  try {
    let clean = html;

    // 0. Google Sites page furniture. The migrated bodies are plain text rather
    // than HTML, so the site chrome is a run of literal lines, not elements.
    // This has to run first: every pass below should only ever see real content.
    clean = stripMigratedSiteChrome(clean);

    // 0.25. Remove page-furniture containers WITH their bodies, before step 0.5
    // below.
    //
    // The ordering is the whole point. Step 0.5 strips the opening and closing
    // tags of `form`, `object`, `select`, `marquee` and friends, and by doing so
    // it *destroys the evidence* — after it has run there is no `<marquee>` left
    // to match, so a subtree removal placed after it silently matches nothing.
    // That is not hypothetical: a `<marquee>` whose contents leaked as live body
    // copy was found exactly this way, after adding the tag to `nonTextTags` and
    // to `exclusiveFilter` and watching it change nothing.
    //
    // So containers go first, while their tags are still intact. This pre-pass,
    // not `nonTextTags` and not `exclusiveFilter`, is the only thing here that
    // drops a *subtree*: `nonTextTags` suppresses only the raw text directly
    // inside a tag, so `<marquee><p>x</p></marquee>` still emitted the `<p>`; and
    // `exclusiveFilter` is never consulted at all for a tag that is already
    // disallowed, because sanitize-html returns from its close handler first.
    for (const tag of MIGRATED_PAGE_FURNITURE) {
      clean = clean.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '');
    }
    // Unclosed variants, for the four the migration is known to have truncated.
    // Deliberately *not* extended to the rest of the set: this pattern runs to
    // the end of the document, so an unclosed `<form>` in otherwise valid copy
    // would delete the rest of the page. A missing close tag on those four was
    // observed in the migration; on any other container it is a hypothetical
    // worth a leaked paragraph rather than a lost page.
    for (const tag of ['nav', 'aside', 'header', 'footer'] as const) {
      clean = clean.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*$`, 'i'), '');
    }

    // 0.5. Strip active-content elements. Callers inject this output as raw
    // HTML, so script/style/iframe content must go.
    //
    // `script`, `style` and `iframe` are removed whole, bodies included. The
    // rest of the list below is removed **tag only**, which is correct for them
    // — a `<button>`'s text and a `<select>`'s options are not a vector — and
    // their containers were already handled as subtrees in step 0.25.
    clean = clean.replace(/<script[\s\S]*?<\/script\s*>/gi, '');
    clean = clean.replace(/<style[\s\S]*?<\/style\s*>/gi, '');
    clean = clean.replace(/<iframe[\s\S]*?<\/iframe\s*>/gi, '');
    clean = clean.replace(
      /<\/?(?:script|iframe|object|embed|applet|frame|frameset|form|input|select|textarea|button|link|meta|base|svg|math|style|video|audio|source|track|marquee|blink|body|html|canvas)\b[^>]*>/gi,
      ''
    );
    // Strip lone opening tags that survived without a close (e.g. <svg onload=...>)
    clean = clean.replace(/<(?:svg|math|iframe|object|embed|script|style|video|audio)[^>]*$/gi, '');
    // Neutralize script-scheme URLs in href/src/xlink:href — quoted,
    // single-quoted AND unquoted — inside complete tags only.
    //
    // Applied to the whole document, this pattern also rewrote prose: a
    // sentence containing `href=javascript:...` published as `href="#"`.
    // An attribute exists only inside a tag, so the scan is tag-scoped. The
    // quoted runs are consumed as a unit because an attribute value may itself
    // contain `>`; stopping at the first `>` would miss the real href and
    // leave the quoted remainder to leak as text.
    clean = clean.replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, (tag) =>
      tag.replace(
        /(\s(?:href|src|xlink:href)\s*=\s*)(?:"\s*(?:javascript|data|vbscript)[^"]*"|'\s*(?:javascript|data|vbscript)[^']*'|[^\s>]*?(?:javascript|data|vbscript):[^\s>]*)/gi,
        '$1"#"'
      )
    );

    for (const phrase of GOOGLE_SITES_PHRASES) {
      clean = clean.replace(phrase, '');
    }
    // Div wrappers carrying a Google Sites marker: drop the element and its
    // contents. Non-greedy, so an inner `</div>` terminates the match early and
    // leaves any real content that followed intact.
    for (const needle of GOOGLE_SITES_CHROME) {
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      clean = clean.replace(
        new RegExp(
          `<div\\b[^>]*(?:class|id)\\s*=\\s*"[^"]*${escaped}[^"]*"[^>]*>[\\s\\S]*?<\\/div\\s*>`,
          'gi'
        ),
        ''
      );
    }

    // 1. Remove Gutenberg block comments: <!-- wp:... --> and <!-- /wp:... -->
    clean = clean.replace(/<!--\s*\/?wp:[\s\S]*?-->/g, '');

    // 2. Replace [wpforms...] shortcodes with a styled contact div
    clean = clean.replace(
      /\[wpforms[^\]]*\]/gi,
      '<div class="p-4 bg-slate-50 border border-slate-100 rounded-2xl my-8 text-primary-ink font-bold uppercase tracking-widest text-xs text-center">Please use our official <a href="/contact" class="text-primary underline">Contact Page</a> to reach out.</div>'
    );

    // 3. Remove untrusted external links. Relative (/contact, #anchor),
    // mailto:/tel: and trusted-domain (incl. subdomains) links are kept.
    // Everything else (incl. unquoted, protocol-relative //evil, ftp:) is dropped.
    clean = clean.replace(/<a\s[^>]*?>[\s\S]*?<\/a\s*>/gi, (match) => {
      const hrefMatch = match.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      if (!hrefMatch) return match;
      const rawHref = (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '').trim();
      if (!rawHref) return '';
      const decodedHref = decodeUrlEntities(rawHref);
      if (decodedHref.includes(INVALID_URL_ENTITY)) return '';
      const normalizedHref = normalizeUrlForSafety(decodedHref);
      if (normalizedHref.includes('\\')) return '';
      const lower = normalizedHref.toLowerCase();
      // Protocol-relative //evil.com must NOT be treated as a relative path.
      if (lower.startsWith('//')) {
        const hostMatchProto = lower.match(/^\/\/([^/:?#\s]+)/);
        const hostProto = hostMatchProto?.[1] ?? '';
        const trustedProto = isTrustedHost(hostProto);
        return trustedProto ? match.replace(rawHref, `https:${rawHref}`) : '';
      }
      if (
        lower.startsWith('/') ||
        lower.startsWith('#') ||
        lower.startsWith('mailto:') ||
        lower.startsWith('tel:')
      ) {
        return match;
      }
      // Protocol-relative or absolute URL — extract host.
      const hostMatch = lower.match(/^(?:https?:)?\/\/([^/:?#\s]+)/);
      if (!hostMatch) {
        // Bare scheme (javascript:/data: already neutralized) or junk — drop.
        if (/^(?:javascript|data|vbscript|file|blob):/.test(lower)) return '';
        return match;
      }
      const host = hostMatch[1];
      const trusted = isTrustedHost(host);
      return trusted ? match : '';
    });

    // 4. Remove entire <p>, <div>, and <a> elements whose text contains spam keywords.
    // Use [\s\S]*? so nested markup (<b>, <span>) before the keyword can't bypass.
    //
    // The tempered `(?!</tag)` lookahead is load-bearing. With a plain [\s\S]*? the
    // match happily spans sibling blocks: a spam keyword inside a later blockquote
    // would let the *earlier* `<p>` swallow everything up to the next `</p>`, so a
    // perfectly innocent quote was deleted along with the spam. The intent is
    // "delete the element that contains the keyword", so the match must not cross
    // the element's own closing tag. This narrows deletion, which cannot weaken
    // the boundary — a keyword still removes its own containing element.
    // Each keyword's own pattern, so an element is deleted exactly when the
    // text it contains is actually spam rather than a word that contains one.
    for (const [index] of SPAM_KEYWORDS.entries()) {
      const keywordPattern = SPAM_PATTERNS[index].source;
      for (const tag of ['p', 'div', 'a'] as const) {
        const inner = `(?:(?!<\\/${tag}\\b)[\\s\\S])*?${keywordPattern}(?:(?!<\\/${tag}\\b)[\\s\\S])*?`;
        const pattern =
          tag === 'a'
            ? new RegExp(`<a\\s[^>]*?${inner}<\\/a\\s*>`, 'gi')
            : new RegExp(`<${tag}\\b[^>]*>${inner}<\\/${tag}\\s*>`, 'gi');
        clean = clean.replace(pattern, '');
      }
    }

    // 5. Remove blocks of 3+ consecutive links
    clean = clean.replace(/(<a\s[^>]*?>[\s\S]*?<\/a>\s*){3,}/gi, '');

    // 6. JavaScript event handlers are dropped by `allowedAttributes` when the
    // document is parsed — there is no source-level handler regex here.
    //
    // That regex had already been narrowed to tags after it ate prose, but it
    // still rewrote the inside of a quoted attribute: a title reading
    // `see onload=alert(1) here` lost everything from `onload=` onward. It was
    // also redundant. A handler exists only as a parsed attribute, and
    // `allowedAttributes` has no `on*` entry at all, so the parser drops every
    // one of them — quoted, unquoted or backticked — on every tag it keeps,
    // while a tag it discards takes its handlers with it. Removing the pass
    // therefore loses no protection and makes this class of corruption
    // structurally impossible rather than merely narrower.

    // 7. Inline styles and WordPress class names are normalized on the parsed
    // tag, not here — see `sanitizeElementAttributes` in
    // `HTML_SANITIZE_OPTIONS`. The source-level regexes this replaces matched
    // attribute-shaped prose anywhere in the document: `0 style=` consumed
    // its own closing tag and published as `0&gt;`, `class="wp-block"` in a
    // sentence was deleted with the words around it, and a class value could
    // span sibling elements. A parsed tag is the only place an attribute
    // exists.

    // 8. Remove empty paragraphs
    clean = clean.replace(/<p>\s*<\/p>/g, '');

    // 9. Transform embedded images to use Supabase Storage URLs
    // This finds <img src="..."> and ensures the src uses the storage utility
    clean = clean.replace(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi, (match, src) => {
      if (!src) return match;
      // If it's already a full URL to a different domain, leave it
      // If it's a relative path or a legacy WordPress path, transform it
      const storageUrl = getStorageUrl(src);
      return match.replace(src, storageUrl);
    });

    return sanitizeHtml(clean, HTML_SANITIZE_OPTIONS);
  } catch (err) {
    console.error('[sanitizeWPContent] Error:', err);
    return '';
  }
}

/**
 * Extracts readable text from CMS HTML for use in meta descriptions and OG cards.
 *
 * Runs the same sanitizer first, so Google Sites navigation chrome can never leak
 * into a SERP snippet. The previous call sites sliced the first 150 characters of
 * the *raw* body, which is how shipped descriptions came to start with
 * "IndivisibleFairOaks.org - Links Search this site Embedded Files…".
 */
export function htmlToExcerpt(html: string, maxLength = 155): string {
  const text = sanitizeWPContent(html)
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  // The fast path is safe: a grapheme is never shorter than one UTF-16 code
  // unit, so anything that fits by code unit also fits by grapheme.
  if (text.length <= maxLength) return text;
  // Cut on a grapheme boundary. A code-unit slice split a family emoji or a
  // flag in half, and the broken surrogate pair then shipped in the meta
  // description and the social card.
  const cut = truncateGraphemes(text, maxLength);
  if (cut === text) return text;
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > cut.length * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:.\s]+$/, '')}…`;
}

/**
 * Sanitizes a plain text string (no HTML) — replaces spam keywords with "..."
 * Used for blog post titles and other non-HTML text fields.
 */
export function sanitizeText(text: string): string {
  if (!text) return '';

  try {
    let clean = text;

    for (const pattern of SPAM_PATTERNS) {
      clean = clean.replace(new RegExp(pattern.source, 'gi'), '...');
    }

    return clean;
  } catch (err) {
    console.error('[sanitizeText] Error:', err);
    return '';
  }
}

/**
 * Returns true if the content contains suspicious patterns that warrant
 * manual review (excessive links, encoded strings, foreign spam patterns).
 */
export function hasSuspiciousContent(html: string): boolean {
  if (!html) return false;

  try {
    // More than 5 <a tags
    const linkMatches = html.match(/<a\s/gi);
    if (linkMatches && linkMatches.length > 5) return true;

    // Base64-encoded strings
    if (/data:[^;]+;base64,/.test(html)) return true;

    // URL-encoded sequences appearing 3+ times (obfuscation indicator)
    const urlEncodedMatches = html.match(/%[0-9a-f]{2}/gi);
    if (urlEncodedMatches && urlEncodedMatches.length >= 3) return true;

    return false;
  } catch {
    return false;
  }
}
