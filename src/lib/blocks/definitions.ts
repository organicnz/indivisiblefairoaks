import {
  escapeHtmlAttr,
  escapeHtmlText,
  htmlFragmentToEmailText,
  linkTextWithDestination,
  maybeWrapInline,
  renderEmailTableText,
  rootAttributes,
  serializeList,
  serializeTable,
} from './render-utils';
import { tableBodyRows, tableHeadRows } from './table-dom';
import { stripTags } from './text';
import {
  BLOCK_CLASS,
  type Block,
  type BlockShell,
  BUTTON_CLASS,
  BUTTON_WRAPPER_CLASS,
  CALLOUT_CLASS,
  CALLOUT_TONES,
  type CalloutTone,
  CODE_CLASS,
  type ContentBlock,
  type ContentBlockType,
  DIVIDER_CLASS,
  FIGURE_CLASS,
  type HeadingLevel,
  INSERTABLE_HEADING_LEVELS,
  type LeafBlockType,
  LIST_CLASS,
  QUOTE_CLASS,
  TABLE_CLASS,
} from './types';

/** The two starter-copy modes: inline insertion and the visual composer. */
export type BlockCreateSeed = 'sample' | 'blank';

export interface CreateBlockOptions {
  id: string;
  seed: BlockCreateSeed;
  /** Only callouts use it; every other creator ignores it. */
  tone: CalloutTone;
}

export type BlockValidation = { ok: true } | { ok: false; reason: string };

/** The DOM helpers a block's parser needs from the shared parser. */
export interface BlockParseContext {
  nextId(): string;
  readShell(el: Element): BlockShell | undefined;
}

/** The content a conversion carries into its target block. */
export interface BlockConversionContext {
  id: string;
  targetType: LeafBlockType;
  raw: string;
  plain: string;
  fallbackHtml: string;
  carried: { shell?: BlockShell };
  headingLevel: HeadingLevel;
  calloutTone: CalloutTone;
}

const VALID: BlockValidation = { ok: true };

function invalid(reason: string): BlockValidation {
  return { ok: false, reason };
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isStringMatrix(value: unknown): value is string[][] {
  return Array.isArray(value) && value.every(isStringArray);
}

function validDimension(value: number | null): boolean {
  return value === null || (Number.isFinite(value) && value >= 0);
}

/**
 * One block type's whole definition.
 *
 * The schema is the discriminated union in `types.ts`; this object adds the
 * parts every surface needs to agree on: its insertable metadata, a starter
 * block, a structural validator, the one HTML renderer, and its text forms.
 * A new block type is one entry here plus one editor module in
 * `components/editor/blocks/block-modules.tsx`; the slash menu, serializer,
 * factory, parser text, preview and both editor registries read that pair.
 */
export interface BlockDefinitionFor<T extends LeafBlockType> {
  type: T;
  label: string;
  /** Fallback name in the visual section navigator. */
  sectionLabel: string;
  /** The visual Add menu's name for this type. */
  visualLabel: string;
  /** The visual converter's name for this type. */
  conversionLabel: string;
  /** Whether the visual converter offers this type. */
  convertible: boolean;
  hint: string;
  keywords: readonly string[];
  /** Heading only; the levels a new heading may choose. */
  headingLevels?: readonly number[];
  /** Callout only; the tones a new callout may choose. */
  calloutTones?: readonly CalloutTone[];
  create: (options: CreateBlockOptions) => Extract<ContentBlock, { type: T }>;
  validate: (block: Extract<ContentBlock, { type: T }>) => BlockValidation;
  render: (block: Extract<ContentBlock, { type: T }>) => string;
  /** The plain-text email projection, from the same block shape as `render`. */
  renderEmail: (block: Extract<ContentBlock, { type: T }>) => string;
  /** The `cw-*` classes this type writes on its own root. */
  structuralClasses: (block: Extract<ContentBlock, { type: T }>) => string;
  /** Read one element from stored HTML, or null when it is another type. */
  parse: (el: Element, ctx: BlockParseContext) => Extract<ContentBlock, { type: T }> | null;
  /** Build this type from another block's preserved content. */
  convert: (ctx: BlockConversionContext) => Extract<ContentBlock, { type: T }>;
  /** The options this type carries into a conversion. */
  conversionDefaults?: (block: Extract<ContentBlock, { type: T }>) => {
    headingLevel?: HeadingLevel;
    calloutTone?: CalloutTone;
  };
  /** Plain text a reader sees, for counts and summaries. */
  text: (block: Extract<ContentBlock, { type: T }>) => string;
  /** A short label for the row card and other compact lists. */
  summary: (block: Extract<ContentBlock, { type: T }>) => string;
  /** The content a conversion carries: inline HTML, list text, or a label. */
  contentText: (block: Extract<ContentBlock, { type: T }>) => string;
  /** Whether the block carries authorable content worth saving. */
  isPopulated: (block: Extract<ContentBlock, { type: T }>) => boolean;
  /** Whether the block is a run of inline HTML. */
  textual: boolean;
  /** List-only marker for the editor's list commit path. */
  list?: boolean;
  /** Code-only marker for the editor's code commit path. */
  code?: boolean;
  /** Button-only marker for the editor's button commit path. */
  button?: boolean;
  /** Whether the design lives on a wrapper around verbatim markup. */
  wrapsMarkup?: boolean;
  /** Whether an empty block of this type turns into the slash-menu choice. */
  slashConvert?: boolean;
  /** Whether an untouched block should be dropped on save. */
  isTransient: (block: Extract<ContentBlock, { type: T }>) => boolean;
}

export type BlockDefinitions = {
  [T in LeafBlockType]: BlockDefinitionFor<T>;
};

/**
 * The presentation-neutral view of a definition.
 *
 * The per-type methods are narrowed so a definition's own implementation is
 * type-checked against its exact block shape. A registry that selects by a
 * runtime `type` needs the same methods over the whole `ContentBlock` union;
 * this view is that widening, in one place, for the UI registry.
 */
export interface BlockDefinition {
  type: LeafBlockType;
  label: string;
  sectionLabel: string;
  visualLabel: string;
  conversionLabel: string;
  convertible: boolean;
  hint: string;
  keywords: readonly string[];
  headingLevels?: readonly number[];
  calloutTones?: readonly CalloutTone[];
  create: (options: CreateBlockOptions) => ContentBlock;
  validate: (block: ContentBlock) => BlockValidation;
  render: (block: ContentBlock) => string;
  renderEmail: (block: ContentBlock) => string;
  structuralClasses: (block: ContentBlock) => string;
  parse: (el: Element, ctx: BlockParseContext) => ContentBlock | null;
  convert: (ctx: BlockConversionContext) => ContentBlock;
  conversionDefaults?: (block: ContentBlock) => {
    headingLevel?: HeadingLevel;
    calloutTone?: CalloutTone;
  };
  text: (block: ContentBlock) => string;
  summary: (block: ContentBlock) => string;
  contentText: (block: ContentBlock) => string;
  isPopulated: (block: ContentBlock) => boolean;
  textual: boolean;
  list?: boolean;
  code?: boolean;
  button?: boolean;
  wrapsMarkup?: boolean;
  slashConvert?: boolean;
  isTransient: (block: ContentBlock) => boolean;
}

/** Widen one definition for a registry that dispatches on a runtime type. */
export function blockDefinitionView(type: LeafBlockType): BlockDefinition {
  return BLOCK_DEFINITIONS[type] as unknown as BlockDefinition;
}

const TONE_META: Record<CalloutTone, string> = {
  info: 'Info',
  action: 'Action',
  warning: 'Warning',
};

const HEADING_TAG_RE = /^h([1-6])$/;
const HEADING_CLASS_RE = new RegExp(`^${BLOCK_CLASS}--h([1-6])$`);
const CALLOUT_TONE_RE = new RegExp(`^${CALLOUT_CLASS}--([a-z]+)$`);

function withParsedShell<T extends ContentBlock>(block: T, el: Element, ctx: BlockParseContext): T {
  const shell = ctx.readShell(el);
  return shell ? ({ ...block, shell } as T) : block;
}

/** Undo the serializer's lone-paragraph wrapper on a quote or callout. */
function unwrapLoneParagraph(el: Element): string {
  const single = el.children.length === 1 ? el.children[0] : null;
  if (single && single.tagName.toLowerCase() === 'p') return single.innerHTML;
  return el.innerHTML;
}

function listItems(el: Element): string[] {
  const items = [...el.children]
    .filter((child) => child.tagName.toLowerCase() === 'li')
    .map((li) => li.innerHTML);
  return items.length ? items : [''];
}

function splitConversionItems(raw: string): string[] {
  return raw
    .split(/\n|<br\s*\/?>/i)
    .map((value) => value.trim())
    .filter(Boolean);
}

function headingLevelFor(el: Element, fallback: HeadingLevel): HeadingLevel {
  for (const token of el.classList) {
    const match = HEADING_CLASS_RE.exec(token);
    if (match) return Number(match[1]) as HeadingLevel;
  }
  return fallback;
}

function calloutToneFor(el: Element): CalloutTone {
  for (const token of el.classList) {
    const match = CALLOUT_TONE_RE.exec(token);
    if (match && (CALLOUT_TONES as readonly string[]).includes(match[1])) {
      return match[1] as CalloutTone;
    }
  }
  return 'info';
}

/**
 * The one definition per block type.
 *
 * Every `render` function is the source of the persisted web HTML:
 * `serializeBlocks` calls it for the save, the preview reads the same string,
 * and the public reader sanitizes it. Every type also owns `renderEmail`, so the
 * shared email renderer projects the same block shape without another tag
 * switch. The `create` function is the only starter-copy factory. The `text`
 * and `contentText` functions replace the old per-consumer switches.
 */
export const BLOCK_DEFINITIONS = {
  paragraph: {
    type: 'paragraph',
    label: 'Text',
    sectionLabel: 'Paragraph',
    visualLabel: 'Paragraph Text',
    conversionLabel: 'Paragraph',
    convertible: true,
    hint: 'Plain body copy',
    keywords: ['paragraph', 'text', 'body', 'copy', 'p'],
    create: ({ id, seed }) => ({
      id,
      type: 'paragraph',
      html: seed === 'blank' ? '' : 'Add section copy here...',
    }),
    validate: (block) =>
      isString(block.html) ? VALID : invalid('Paragraph text must be a string.'),
    render: (block) => `<p${rootAttributes(block, '')}>${block.html}</p>`,
    renderEmail: (block) => htmlFragmentToEmailText(block.html),
    structuralClasses: () => '',
    parse: (el, ctx) =>
      el.tagName.toLowerCase() === 'p'
        ? withParsedShell({ id: ctx.nextId(), type: 'paragraph', html: el.innerHTML }, el, ctx)
        : null,
    convert: (ctx) => ({
      id: ctx.id,
      type: 'paragraph',
      html: ctx.fallbackHtml,
      ...ctx.carried,
    }),
    text: (block) => stripTags(block.html),
    summary: (block) => stripTags(block.html).trim() || 'Empty text block',
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
    textual: true,
    slashConvert: true,
    isTransient: (block) => stripTags(block.html).trim() === '',
  },
  heading: {
    type: 'heading',
    label: 'Heading',
    sectionLabel: 'Heading',
    visualLabel: 'Heading',
    conversionLabel: 'Heading',
    convertible: true,
    hint: 'A section title',
    keywords: ['heading', 'title', 'h2', 'h3', 'h4', 'subhead'],
    headingLevels: INSERTABLE_HEADING_LEVELS,
    create: ({ id, seed }) => ({
      id,
      type: 'heading',
      level: 2,
      html: seed === 'blank' ? '' : 'New Section Heading',
    }),
    validate: (block) => {
      if (!Number.isInteger(block.level) || block.level < 1 || block.level > 6) {
        return invalid('Heading level must be between 1 and 6.');
      }
      return isString(block.html) ? VALID : invalid('Heading text must be a string.');
    },
    render: (block) =>
      `<h${block.level}${rootAttributes(
        block,
        `${BLOCK_CLASS} ${BLOCK_CLASS}--h${block.level}`
      )}>${block.html}</h${block.level}>`,
    renderEmail: (block) => htmlFragmentToEmailText(block.html),
    structuralClasses: (block) => `${BLOCK_CLASS} ${BLOCK_CLASS}--h${block.level}`,
    parse: (el, ctx) => {
      const match = HEADING_TAG_RE.exec(el.tagName.toLowerCase());
      if (!match) return null;
      const level = headingLevelFor(el, Number(match[1]) as HeadingLevel);
      return withParsedShell(
        { id: ctx.nextId(), type: 'heading', level, html: el.innerHTML },
        el,
        ctx
      );
    },
    convert: (ctx) => ({
      id: ctx.id,
      type: 'heading',
      level: ctx.headingLevel,
      html: ctx.fallbackHtml,
      ...ctx.carried,
    }),
    conversionDefaults: (block) => ({ headingLevel: block.level }),
    text: (block) => stripTags(block.html),
    summary: (block) => stripTags(block.html).trim() || 'Empty text block',
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
    textual: true,
    isTransient: (block) => stripTags(block.html).trim() === '',
  },
  bulletList: {
    type: 'bulletList',
    label: 'Bulleted list',
    sectionLabel: 'Bullet list',
    visualLabel: 'Bullet List',
    conversionLabel: 'Bullet List',
    convertible: true,
    hint: 'Unordered items',
    keywords: ['list', 'bullet', 'ul', 'unordered', 'points'],
    create: ({ id, seed }) => ({
      id,
      type: 'bulletList',
      items: seed === 'blank' ? [''] : ['Action item 1', 'Action item 2'],
    }),
    validate: (block) =>
      isStringArray(block.items) ? VALID : invalid('Bullet list items must be strings.'),
    render: (block) =>
      serializeList(
        block.items,
        false,
        rootAttributes(block, `${LIST_CLASS} ${LIST_CLASS}--bullet`)
      ),
    renderEmail: (block) =>
      block.items
        .map((item) => htmlFragmentToEmailText(item))
        .filter(Boolean)
        .map((item) => `- ${item}`)
        .join('\n'),
    structuralClasses: () => `${LIST_CLASS} ${LIST_CLASS}--bullet`,
    parse: (el, ctx) =>
      el.tagName.toLowerCase() === 'ul'
        ? withParsedShell({ id: ctx.nextId(), type: 'bulletList', items: listItems(el) }, el, ctx)
        : null,
    convert: (ctx) => {
      const items = splitConversionItems(ctx.raw);
      return {
        id: ctx.id,
        type: 'bulletList',
        items: items.length > 0 ? items : ['Item 1', 'Item 2'],
        ...ctx.carried,
      };
    },
    text: (block) => block.items.map(stripTags).join(' '),
    summary: (block) =>
      block.items
        .map((item) => stripTags(item).trim())
        .filter(Boolean)
        .join(' · ') || 'Empty list',
    contentText: (block) => block.items.join('\n'),
    isPopulated: (block) => block.items.some((item) => stripTags(item).trim().length > 0),
    textual: false,
    list: true,
    isTransient: () => false,
  },
  orderedList: {
    type: 'orderedList',
    label: 'Numbered list',
    sectionLabel: 'Numbered list',
    visualLabel: 'Numbered Steps',
    conversionLabel: 'Numbered List',
    convertible: true,
    hint: 'Steps in order',
    keywords: ['list', 'number', 'ordered', 'ol', 'steps'],
    create: ({ id, seed }) => ({
      id,
      type: 'orderedList',
      items: seed === 'blank' ? [''] : ['Step 1', 'Step 2'],
    }),
    validate: (block) =>
      isStringArray(block.items) ? VALID : invalid('Numbered list items must be strings.'),
    render: (block) =>
      serializeList(
        block.items,
        true,
        rootAttributes(block, `${LIST_CLASS} ${LIST_CLASS}--ordered`)
      ),
    renderEmail: (block) =>
      block.items
        .map((item) => htmlFragmentToEmailText(item))
        .filter(Boolean)
        .map((item, index) => `${index + 1}. ${item}`)
        .join('\n'),
    structuralClasses: () => `${LIST_CLASS} ${LIST_CLASS}--ordered`,
    parse: (el, ctx) =>
      el.tagName.toLowerCase() === 'ol'
        ? withParsedShell({ id: ctx.nextId(), type: 'orderedList', items: listItems(el) }, el, ctx)
        : null,
    convert: (ctx) => {
      const items = splitConversionItems(ctx.raw);
      return {
        id: ctx.id,
        type: 'orderedList',
        items: items.length > 0 ? items : ['Step 1', 'Step 2'],
        ...ctx.carried,
      };
    },
    text: (block) => block.items.map(stripTags).join(' '),
    summary: (block) =>
      block.items
        .map((item) => stripTags(item).trim())
        .filter(Boolean)
        .join(' · ') || 'Empty list',
    contentText: (block) => block.items.join('\n'),
    isPopulated: (block) => block.items.some((item) => stripTags(item).trim().length > 0),
    textual: false,
    list: true,
    isTransient: () => false,
  },
  quote: {
    type: 'quote',
    label: 'Quote',
    sectionLabel: 'Quote',
    visualLabel: 'Quote',
    conversionLabel: 'Quote',
    convertible: true,
    hint: 'Pulled-out statement',
    keywords: ['quote', 'blockquote', 'pull'],
    create: ({ id, seed }) => ({
      id,
      type: 'quote',
      html: seed === 'blank' ? '' : 'Inspiring constituent quote.',
    }),
    validate: (block) => (isString(block.html) ? VALID : invalid('Quote text must be a string.')),
    render: (block) =>
      `<blockquote${rootAttributes(block, QUOTE_CLASS)}>${maybeWrapInline(block.html)}</blockquote>`,
    renderEmail: (block) => htmlFragmentToEmailText(block.html),
    structuralClasses: () => QUOTE_CLASS,
    parse: (el, ctx) =>
      el.tagName.toLowerCase() === 'blockquote' || el.classList.contains(QUOTE_CLASS)
        ? withParsedShell(
            { id: ctx.nextId(), type: 'quote', html: unwrapLoneParagraph(el) },
            el,
            ctx
          )
        : null,
    convert: (ctx) => ({
      id: ctx.id,
      type: 'quote',
      html: ctx.fallbackHtml,
      ...ctx.carried,
    }),
    text: (block) => stripTags(block.html),
    summary: (block) => stripTags(block.html).trim() || 'Empty text block',
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
    textual: true,
    isTransient: (block) => stripTags(block.html).trim() === '',
  },
  callout: {
    type: 'callout',
    label: 'Callout',
    sectionLabel: 'Callout',
    visualLabel: 'Callout / Alert',
    conversionLabel: 'Callout',
    convertible: true,
    hint: 'Highlighted box',
    keywords: ['callout', 'box', 'note', 'aside', 'alert', 'panel'],
    calloutTones: CALLOUT_TONES,
    create: ({ id, seed, tone }) => ({
      id,
      type: 'callout',
      tone,
      html: seed === 'blank' ? '' : 'Important civic action note.',
    }),
    validate: (block) => {
      if (!(CALLOUT_TONES as readonly string[]).includes(block.tone)) {
        return invalid('Callout tone must be info, action or warning.');
      }
      return isString(block.html) ? VALID : invalid('Callout text must be a string.');
    },
    render: (block) =>
      `<div${rootAttributes(
        block,
        `${CALLOUT_CLASS} ${CALLOUT_CLASS}--${block.tone}`
      )}>${maybeWrapInline(block.html)}</div>`,
    renderEmail: (block) => htmlFragmentToEmailText(block.html),
    structuralClasses: (block) => `${CALLOUT_CLASS} ${CALLOUT_CLASS}--${block.tone}`,
    parse: (el, ctx) =>
      el.classList.contains(CALLOUT_CLASS)
        ? withParsedShell(
            {
              id: ctx.nextId(),
              type: 'callout',
              tone: calloutToneFor(el),
              html: unwrapLoneParagraph(el),
            },
            el,
            ctx
          )
        : null,
    convert: (ctx) => ({
      id: ctx.id,
      type: 'callout',
      tone: ctx.calloutTone,
      html: ctx.fallbackHtml,
      ...ctx.carried,
    }),
    conversionDefaults: (block) => ({ calloutTone: block.tone }),
    text: (block) => stripTags(block.html),
    summary: (block) => stripTags(block.html).trim() || 'Empty text block',
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
    textual: true,
    isTransient: (block) => stripTags(block.html).trim() === '',
  },
  code: {
    type: 'code',
    label: 'Code',
    sectionLabel: 'Code',
    visualLabel: 'Code',
    conversionLabel: 'Code',
    convertible: true,
    hint: 'Preformatted text',
    keywords: ['code', 'pre', 'snippet', 'mono'],
    create: ({ id, seed }) => ({
      id,
      type: 'code',
      text: seed === 'blank' ? '' : '// inline code block',
    }),
    validate: (block) => (isString(block.text) ? VALID : invalid('Code text must be a string.')),
    render: (block) =>
      `<pre${rootAttributes(block, CODE_CLASS)}><code>${escapeHtmlText(block.text)}</code></pre>`,
    renderEmail: (block) => block.text,
    structuralClasses: () => CODE_CLASS,
    parse: (el, ctx) => {
      if (el.tagName.toLowerCase() !== 'pre' && !el.classList.contains(CODE_CLASS)) return null;
      const code = el.querySelector('code');
      return withParsedShell(
        { id: ctx.nextId(), type: 'code', text: (code ?? el).textContent ?? '' },
        el,
        ctx
      );
    },
    convert: (ctx) => ({
      id: ctx.id,
      type: 'code',
      text: ctx.plain || '// code',
      ...ctx.carried,
    }),
    text: (block) => block.text,
    summary: (block) => block.text.split('\n')[0] || 'Code',
    contentText: (block) => block.text,
    isPopulated: (block) => block.text.length > 0,
    textual: false,
    code: true,
    isTransient: () => false,
  },
  image: {
    type: 'image',
    label: 'Image',
    sectionLabel: 'Image',
    visualLabel: 'Image (Supabase S3)',
    conversionLabel: 'Image',
    convertible: false,
    hint: 'Photo with optional caption',
    keywords: ['image', 'photo', 'picture', 'img', 'media', 'figure'],
    create: ({ id, seed }) => ({
      id,
      type: 'image',
      src: '',
      alt: seed === 'blank' ? '' : 'Image description',
      caption: '',
      width: null,
      height: null,
    }),
    validate: (block) => {
      if (!isString(block.src) || !isString(block.alt) || !isString(block.caption)) {
        return invalid('Image source, alt text and caption must be strings.');
      }
      if (!validDimension(block.width) || !validDimension(block.height)) {
        return invalid('Image dimensions must be null or non-negative numbers.');
      }
      return VALID;
    },
    render: (block) => {
      const dimensions = [
        block.width ? ` width="${block.width}"` : '',
        block.height ? ` height="${block.height}"` : '',
      ].join('');
      const figcaption = block.caption
        ? `<figcaption class="${BLOCK_CLASS}-caption">${escapeHtmlText(block.caption)}</figcaption>`
        : '';
      return `<figure${rootAttributes(block, FIGURE_CLASS)}><img src="${escapeHtmlAttr(block.src)}" alt="${escapeHtmlAttr(block.alt)}"${dimensions} loading="lazy" />${figcaption}</figure>`;
    },
    renderEmail: (block) => [block.alt, block.caption].filter(Boolean).join('\n'),
    structuralClasses: () => FIGURE_CLASS,
    parse: (el, ctx) => {
      if (el.tagName.toLowerCase() !== 'figure' && !el.classList.contains(FIGURE_CLASS)) {
        return null;
      }
      const img = el.querySelector('img');
      if (!img) return null;
      const figcaption = el.querySelector('figcaption');
      const widthAttr = img.getAttribute('width');
      const heightAttr = img.getAttribute('height');
      return withParsedShell(
        {
          id: ctx.nextId(),
          type: 'image',
          src: img.getAttribute('src') ?? '',
          alt: img.getAttribute('alt') ?? '',
          caption: figcaption ? (figcaption.textContent ?? '') : '',
          width: widthAttr ? Number(widthAttr) || null : null,
          height: heightAttr ? Number(heightAttr) || null : null,
        },
        el,
        ctx
      );
    },
    convert: (ctx) => ({
      id: ctx.id,
      type: 'image',
      src: '',
      alt: ctx.plain.slice(0, 60),
      caption: ctx.plain.slice(0, 100),
      width: null,
      height: null,
      ...ctx.carried,
    }),
    text: (block) => [block.alt, block.caption].filter(Boolean).join(' '),
    summary: (block) => block.alt || stripTags(block.caption).trim() || 'Image',
    contentText: (block) => block.caption || block.alt || '',
    isPopulated: (block) => Boolean(block.src),
    textual: false,
    isTransient: () => false,
  },
  divider: {
    type: 'divider',
    label: 'Divider',
    sectionLabel: 'Divider',
    visualLabel: 'Divider',
    conversionLabel: 'Divider',
    convertible: false,
    hint: 'A horizontal rule',
    keywords: ['divider', 'hr', 'rule', 'separator', 'line'],
    create: ({ id }) => ({ id, type: 'divider' }),
    validate: () => VALID,
    render: (block) => `<hr${rootAttributes(block, DIVIDER_CLASS)} />`,
    renderEmail: () => '',
    structuralClasses: () => DIVIDER_CLASS,
    parse: (el, ctx) =>
      el.tagName.toLowerCase() === 'hr' || el.classList.contains(DIVIDER_CLASS)
        ? withParsedShell({ id: ctx.nextId(), type: 'divider' }, el, ctx)
        : null,
    convert: (ctx) => ({ id: ctx.id, type: 'divider', ...ctx.carried }),
    text: () => '',
    summary: () => 'Divider',
    contentText: () => '',
    isPopulated: () => true,
    textual: false,
    isTransient: () => false,
  },
  table: {
    type: 'table',
    label: 'Table',
    sectionLabel: 'Table',
    visualLabel: 'Data Table',
    conversionLabel: 'Table',
    convertible: false,
    hint: 'Rows and columns of data',
    keywords: ['table', 'grid', 'rows', 'columns', 'data'],
    create: ({ id, seed }) => ({
      id,
      type: 'table',
      head: seed === 'blank' ? ['Column 1', 'Column 2'] : ['Column A', 'Column B'],
      rows:
        seed === 'blank'
          ? [['', '']]
          : [
              ['Row 1', 'Row 1'],
              ['Row 2', 'Row 2'],
            ],
    }),
    validate: (block) => {
      if (!isStringArray(block.head) || !isStringMatrix(block.rows)) {
        return invalid('Table headers and rows must be arrays of strings.');
      }
      return VALID;
    },
    render: (block) => serializeTable(block.head, block.rows, rootAttributes(block, TABLE_CLASS)),
    renderEmail: (block) => renderEmailTableText(block.head, block.rows),
    structuralClasses: () => TABLE_CLASS,
    parse: (el, ctx) => {
      if (el.tagName.toLowerCase() !== 'table') return null;
      const table = el as HTMLTableElement;
      // Direct rows and cells only. A nested table inside a cell is authored
      // content in that cell; selecting descendants made its rows look like
      // extra outer rows, so every save duplicated them.
      const rows = tableBodyRows(table);
      const headCells = tableHeadRows(table).flatMap((row) =>
        [...row.cells]
          .filter((cell) => cell.tagName.toLowerCase() === 'th')
          .map((cell) => cell.innerHTML)
      );
      const firstRowIsHeader =
        headCells.length > 0 ||
        (rows[0] ? [...rows[0].cells].some((cell) => cell.tagName.toLowerCase() === 'th') : false);
      const head = firstRowIsHeader ? headCells : [];
      const bodyRows = rows.map((row) => [...row.cells].map((cell) => cell.innerHTML));
      if (head.length === 0 && bodyRows.length > 0) {
        head.push(...(bodyRows.shift() as string[]));
      }
      return withParsedShell({ id: ctx.nextId(), type: 'table', head, rows: bodyRows }, el, ctx);
    },
    convert: (ctx) => ({
      id: ctx.id,
      type: 'table',
      head: ['Column A', 'Column B'],
      rows: [
        [ctx.plain.slice(0, 30) || 'Row 1', 'Data'],
        ['Row 2', 'Data'],
      ],
      ...ctx.carried,
    }),
    text: (block) => [...block.head, ...block.rows.flat()].map(stripTags).join(' '),
    summary: (block) => block.head.map(stripTags).filter(Boolean).join(' · ') || 'Table',
    contentText: (block) =>
      [block.head.join(' | '), ...block.rows.map((row) => row.join(' | '))].join('\n'),
    isPopulated: (block) => block.head.length > 0 || block.rows.length > 0,
    textual: false,
    isTransient: () => false,
  },
  button: {
    type: 'button',
    label: 'Call to action',
    sectionLabel: 'Button',
    visualLabel: 'Button CTA',
    conversionLabel: 'Button',
    convertible: true,
    hint: 'A single prominent link',
    keywords: ['button', 'cta', 'link', 'action', 'signup', 'rsvp'],
    create: ({ id, seed }) =>
      seed === 'blank'
        ? { id, type: 'button', label: 'Learn more', href: '/contact' }
        : { id, type: 'button', label: 'Take Action', href: '/take-action' },
    validate: (block) =>
      isString(block.label) && isString(block.href)
        ? VALID
        : invalid('Button label and destination must be strings.'),
    render: (block) =>
      `<div${rootAttributes(block, BUTTON_WRAPPER_CLASS)}><a class="${BUTTON_CLASS}" href="${escapeHtmlAttr(block.href)}">${escapeHtmlText(block.label)}</a></div>`,
    renderEmail: (block) => linkTextWithDestination(block.label, block.href),
    structuralClasses: () => BUTTON_WRAPPER_CLASS,
    parse: (el, ctx) => {
      const tag = el.tagName.toLowerCase();
      const isButtonRoot =
        tag === 'a' ||
        el.classList.contains(BUTTON_WRAPPER_CLASS) ||
        el.classList.contains(BUTTON_CLASS);
      if (!isButtonRoot) return null;
      const link = tag === 'a' ? el : el.querySelector('a');
      if (!link) return null;
      const label = link.textContent ?? '';
      if (!label.trim()) return null;
      return withParsedShell(
        {
          id: ctx.nextId(),
          type: 'button',
          label,
          href: link.getAttribute('href') ?? '',
        },
        el,
        ctx
      );
    },
    convert: (ctx) => ({
      id: ctx.id,
      type: 'button',
      label: ctx.plain.slice(0, 40) || 'Action',
      href: '/',
      ...ctx.carried,
    }),
    text: (block) => block.label,
    summary: (block) => block.label || 'Button',
    contentText: (block) => block.label,
    isPopulated: (block) => Boolean(block.href) && Boolean(block.label),
    textual: false,
    button: true,
    isTransient: () => false,
  },
  unsupported: {
    type: 'unsupported',
    label: 'Unsupported markup',
    sectionLabel: 'Preserved markup',
    visualLabel: 'Preserved markup',
    conversionLabel: 'Unsupported',
    convertible: false,
    hint: 'Preserved, not editable',
    keywords: ['unsupported', 'raw', 'html', 'legacy'],
    create: ({ id }) => ({ id, type: 'unsupported', html: '' }),
    validate: (block) =>
      isString(block.html) ? VALID : invalid('Unsupported markup must be a string.'),
    render: (block) => block.html,
    renderEmail: (block) => htmlFragmentToEmailText(block.html),
    structuralClasses: () => '',
    parse: () => null,
    convert: (ctx) => ({
      id: ctx.id,
      type: 'unsupported',
      html: ctx.fallbackHtml,
      ...ctx.carried,
    }),
    text: (block) => stripTags(block.html),
    summary: () => 'Preserved markup',
    contentText: (block) => block.html,
    isPopulated: (block) => block.html.trim().length > 0,
    textual: false,
    wrapsMarkup: true,
    isTransient: () => false,
  },
} as const satisfies BlockDefinitions;

/**
 * The insertable order the slash menu and the type menu use.
 *
 * `unsupported` is a parse fallback, never an author choice, so it is absent.
 */
export const INSERTABLE_BLOCK_TYPES = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'quote',
  'callout',
  'button',
  'image',
  'table',
  'code',
  'divider',
] as const satisfies readonly Exclude<LeafBlockType, 'unsupported'>[];

export type InsertableBlockType = (typeof INSERTABLE_BLOCK_TYPES)[number];

export const LEAF_BLOCK_TYPES = [
  ...INSERTABLE_BLOCK_TYPES,
  'unsupported',
] as const satisfies readonly LeafBlockType[];

type AnyDefinition = BlockDefinitionFor<LeafBlockType>;

function anyDefinition(type: LeafBlockType): AnyDefinition {
  return BLOCK_DEFINITIONS[type] as unknown as AnyDefinition;
}

/** The definition for a concrete type, with the entry's own narrowed methods. */
export function blockDefinitionFor<T extends LeafBlockType>(type: T): BlockDefinitionFor<T> {
  return BLOCK_DEFINITIONS[type] as unknown as BlockDefinitionFor<T>;
}

/** Create one insertable block through its definition. */
export function createLeafBlock(
  type: InsertableBlockType,
  options: CreateBlockOptions
): ContentBlock {
  const create = anyDefinition(type).create as (options: CreateBlockOptions) => ContentBlock;
  return create(options);
}

/** Structural validation for one leaf block, from the same definition it uses. */
export function validateLeafBlock(block: ContentBlock): BlockValidation {
  const validate = anyDefinition(block.type).validate as (block: ContentBlock) => BlockValidation;
  return validate(block);
}

/** Render one leaf block to the exact HTML persisted in a body column. */
export function renderLeafBlock(block: ContentBlock): string {
  const render = anyDefinition(block.type).render as (block: ContentBlock) => string;
  return render(block);
}

/** Render one leaf block's plain-text email projection from its one definition. */
export function renderLeafBlockEmail(block: ContentBlock): string {
  const renderEmail = anyDefinition(block.type).renderEmail as (block: ContentBlock) => string;
  return renderEmail(block);
}

/** The reader-visible text of one leaf block. */
export function leafBlockText(block: ContentBlock): string {
  const text = anyDefinition(block.type).text as (block: ContentBlock) => string;
  return text(block);
}

/** The content preserved when a block is converted to another type. */
export function leafBlockContentText(block: ContentBlock): string {
  const contentText = anyDefinition(block.type).contentText as (block: ContentBlock) => string;
  return contentText(block);
}

export function isLeafBlockPopulated(block: ContentBlock): boolean {
  const isPopulated = anyDefinition(block.type).isPopulated as (block: ContentBlock) => boolean;
  return isPopulated(block);
}

/** Read one element through the definition that recognises it. */
export function parseLeafBlock(el: Element, ctx: BlockParseContext): ContentBlock | null {
  for (const type of LEAF_BLOCK_TYPES) {
    if (type === 'unsupported') continue;
    const parsed = blockDefinitionView(type).parse(el, ctx);
    if (parsed) return parsed;
  }
  return null;
}

/** Build one block from another block's preserved content. */
export function convertLeafBlock(ctx: BlockConversionContext): ContentBlock {
  return blockDefinitionView(ctx.targetType).convert(ctx);
}

/** The `cw-*` classes a leaf block writes on its own root. */
export function structuralClassesForLeafBlock(block: ContentBlock): string {
  return blockDefinitionView(block.type).structuralClasses(block);
}

/** A short label for compact lists such as the row card. */
export function summaryLeafBlock(block: ContentBlock): string {
  return blockDefinitionView(block.type).summary(block);
}

/** Whether the block is a run of inline HTML. */
export function isTextualLeafBlock(block: Block): boolean {
  return block.type !== 'row' && blockDefinitionView(block.type).textual;
}

/** Whether the block is one of the list types. */
export function isListLeafBlock(block: Block): boolean {
  return block.type !== 'row' && blockDefinitionView(block.type).list === true;
}

/** Narrow to a list block, whose words live in `items`. */
export function isListBlock(
  block: Block
): block is Extract<Block, { type: 'bulletList' | 'orderedList' }> {
  return block.type === 'bulletList' || block.type === 'orderedList';
}

/** Whether the block is the code type. */
export function isCodeLeafBlock(block: Block): boolean {
  return block.type !== 'row' && blockDefinitionView(block.type).code === true;
}

/** Whether the block is the button type. */
export function isButtonLeafBlock(block: Block): boolean {
  return block.type !== 'row' && blockDefinitionView(block.type).button === true;
}

/** Whether an empty block of this type becomes the slash-menu choice. */
export function convertsEmptySlashChoice(block: Block): boolean {
  return block.type !== 'row' && blockDefinitionView(block.type).slashConvert === true;
}

/** Whether the design lives on a wrapper around verbatim markup. */
export function wrapsMarkupForType(type: LeafBlockType): boolean {
  return blockDefinitionView(type).wrapsMarkup === true;
}

/** Narrow to the block that keeps its design on a wrapper. */
export function isWrappedMarkupBlock(
  block: Block
): block is Extract<Block, { type: 'unsupported' }> {
  return block.type !== 'row' && wrapsMarkupForType(block.type);
}

/** Whether an untouched block should be dropped on save. */
export function isTransientLeafBlock(block: ContentBlock): boolean {
  return blockDefinitionView(block.type).isTransient(block);
}

/** The visual Add menu's order. This is per-surface configuration. */
export const VISUAL_BLOCK_TYPE_ORDER = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'image',
  'table',
  'callout',
  'button',
  'quote',
  'code',
  'divider',
] as const satisfies readonly InsertableBlockType[];

/** The visual converter's order. This is per-surface configuration. */
export const CONVERTIBLE_BLOCK_TYPES = [
  'heading',
  'paragraph',
  'callout',
  'quote',
  'bulletList',
  'orderedList',
  'button',
  'code',
] as const satisfies readonly InsertableBlockType[];

/** The row is a container, not a leaf, so its visual option is configuration. */
export const ROW_BLOCK_OPTION = { type: 'row', label: 'Row / Columns' } as const;

/** One block command the visual slash menu offers, with its inline shortcut. */
export interface VisualSlashBlockCommand {
  id: string;
  type: InsertableBlockType;
  headingLevel?: HeadingLevel;
  shortcut: string;
}

/**
 * The visual slash menu's block commands.
 *
 * This is per-surface configuration: the order and shortcut belong to the
 * menu, while every title, subtitle, keyword and icon comes from the shared
 * definition and `BLOCK_ICONS`. Only commands the inline selection handler can
 * apply are listed here.
 */
export const VISUAL_SLASH_BLOCK_COMMANDS: readonly VisualSlashBlockCommand[] = [
  { id: 'h2', type: 'heading', headingLevel: 2, shortcut: '/h2' },
  { id: 'h3', type: 'heading', headingLevel: 3, shortcut: '/h3' },
  { id: 'paragraph', type: 'paragraph', shortcut: '/p' },
  { id: 'callout', type: 'callout', shortcut: '/callout' },
  { id: 'quote', type: 'quote', shortcut: '/quote' },
  { id: 'bulletList', type: 'bulletList', shortcut: '/bullet' },
  { id: 'orderedList', type: 'orderedList', shortcut: '/steps' },
  // The inline toolbar already owns `code` for `<code>`; the slash block id
  // stays distinct so that command never converts the block by accident.
  { id: 'codeBlock', type: 'code', shortcut: '/code' },
  { id: 'divider', type: 'divider', shortcut: '/hr' },
];

/** Resolve a visual command id to its block conversion, or null for inline-only commands. */
export function visualSlashBlockCommand(id: string): VisualSlashBlockCommand | null {
  return VISUAL_SLASH_BLOCK_COMMANDS.find((command) => command.id === id) ?? null;
}

/** One row of the visual "Turn into" menu. */
export interface BlockConversionOption {
  type: InsertableBlockType;
  label: string;
  headingLevel?: HeadingLevel;
  calloutTone?: CalloutTone;
}

/** Build the visual converter's options from the shared definitions. */
export function blockConversionOptions(): BlockConversionOption[] {
  const options: BlockConversionOption[] = [];
  for (const type of CONVERTIBLE_BLOCK_TYPES) {
    const definition = blockDefinitionView(type);
    if (type === 'heading') {
      for (const headingLevel of definition.headingLevels ?? INSERTABLE_HEADING_LEVELS) {
        options.push({
          type,
          label: `${definition.conversionLabel} ${headingLevel}`,
          headingLevel: headingLevel as HeadingLevel,
        });
      }
      continue;
    }
    if (type === 'callout') {
      for (const calloutTone of definition.calloutTones ?? CALLOUT_TONES) {
        options.push({
          type,
          label: `${definition.conversionLabel} (${TONE_META[calloutTone]})`,
          calloutTone,
        });
      }
      continue;
    }
    options.push({ type, label: definition.conversionLabel });
  }
  return options;
}

/** The one human label for a block type, including containers and raw markup. */
export function blockTypeLabel(type: ContentBlockType): string {
  if (type === 'row') return ROW_BLOCK_OPTION.label;
  if (type === 'unsupported') return 'Preserved markup';
  return blockDefinitionView(type).sectionLabel;
}

export const CALLOUT_TONE_LABELS: Readonly<Record<CalloutTone, string>> = TONE_META;
