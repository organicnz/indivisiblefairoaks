import {
  escapeHtmlAttr,
  escapeHtmlText,
  maybeWrapInline,
  rootAttributes,
  serializeList,
  serializeTable,
} from './render-utils';
import { stripTags } from './text';
import {
  BLOCK_CLASS,
  BUTTON_CLASS,
  CALLOUT_TONES,
  type CalloutTone,
  type ContentBlock,
  INSERTABLE_HEADING_LEVELS,
  type LeafBlockType,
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
  hint: string;
  keywords: readonly string[];
  /** Heading only; the levels a new heading may choose. */
  headingLevels?: readonly number[];
  /** Callout only; the tones a new callout may choose. */
  calloutTones?: readonly CalloutTone[];
  create: (options: CreateBlockOptions) => Extract<ContentBlock, { type: T }>;
  validate: (block: Extract<ContentBlock, { type: T }>) => BlockValidation;
  render: (block: Extract<ContentBlock, { type: T }>) => string;
  /** Plain text a reader sees, for counts and summaries. */
  text: (block: Extract<ContentBlock, { type: T }>) => string;
  /** The content a conversion carries: inline HTML, list text, or a label. */
  contentText: (block: Extract<ContentBlock, { type: T }>) => string;
  /** Whether the block carries authorable content worth saving. */
  isPopulated: (block: Extract<ContentBlock, { type: T }>) => boolean;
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
  hint: string;
  keywords: readonly string[];
  headingLevels?: readonly number[];
  calloutTones?: readonly CalloutTone[];
  create: (options: CreateBlockOptions) => ContentBlock;
  validate: (block: ContentBlock) => BlockValidation;
  render: (block: ContentBlock) => string;
  text: (block: ContentBlock) => string;
  contentText: (block: ContentBlock) => string;
  isPopulated: (block: ContentBlock) => boolean;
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

/**
 * The one definition per block type.
 *
 * Every `render` function is the source of the persisted HTML: `serializeBlocks`
 * calls it for the save, the preview reads the same string, and the public
 * reader sanitizes it. The `create` function is the only starter-copy factory.
 * The `text` and `contentText` functions replace the old per-consumer switches.
 */
export const BLOCK_DEFINITIONS = {
  paragraph: {
    type: 'paragraph',
    label: 'Text',
    sectionLabel: 'Paragraph',
    hint: 'Plain body copy',
    keywords: ['paragraph', 'text', 'body', 'copy', 'p'],
    create: ({ id, seed }) => ({
      id,
      type: 'paragraph',
      html: seed === 'blank' ? '' : 'Add section copy here...',
    }),
    validate: (block) =>
      isString(block.html) ? VALID : invalid('Paragraph text must be a string.'),
    render: (block) => `<p${rootAttributes(block)}>${block.html}</p>`,
    text: (block) => stripTags(block.html),
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
  },
  heading: {
    type: 'heading',
    label: 'Heading',
    sectionLabel: 'Heading',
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
    render: (block) => `<h${block.level}${rootAttributes(block)}>${block.html}</h${block.level}>`,
    text: (block) => stripTags(block.html),
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
  },
  bulletList: {
    type: 'bulletList',
    label: 'Bulleted list',
    sectionLabel: 'Bullet list',
    hint: 'Unordered items',
    keywords: ['list', 'bullet', 'ul', 'unordered', 'points'],
    create: ({ id, seed }) => ({
      id,
      type: 'bulletList',
      items: seed === 'blank' ? [''] : ['Action item 1', 'Action item 2'],
    }),
    validate: (block) =>
      isStringArray(block.items) ? VALID : invalid('Bullet list items must be strings.'),
    render: (block) => serializeList(block.items, false, rootAttributes(block)),
    text: (block) => block.items.map(stripTags).join(' '),
    contentText: (block) => block.items.join('\n'),
    isPopulated: (block) => block.items.some((item) => stripTags(item).trim().length > 0),
  },
  orderedList: {
    type: 'orderedList',
    label: 'Numbered list',
    sectionLabel: 'Numbered list',
    hint: 'Steps in order',
    keywords: ['list', 'number', 'ordered', 'ol', 'steps'],
    create: ({ id, seed }) => ({
      id,
      type: 'orderedList',
      items: seed === 'blank' ? [''] : ['Step 1', 'Step 2'],
    }),
    validate: (block) =>
      isStringArray(block.items) ? VALID : invalid('Numbered list items must be strings.'),
    render: (block) => serializeList(block.items, true, rootAttributes(block)),
    text: (block) => block.items.map(stripTags).join(' '),
    contentText: (block) => block.items.join('\n'),
    isPopulated: (block) => block.items.some((item) => stripTags(item).trim().length > 0),
  },
  quote: {
    type: 'quote',
    label: 'Quote',
    sectionLabel: 'Quote',
    hint: 'Pulled-out statement',
    keywords: ['quote', 'blockquote', 'pull'],
    create: ({ id, seed }) => ({
      id,
      type: 'quote',
      html: seed === 'blank' ? '' : 'Inspiring constituent quote.',
    }),
    validate: (block) => (isString(block.html) ? VALID : invalid('Quote text must be a string.')),
    render: (block) =>
      `<blockquote${rootAttributes(block)}>${maybeWrapInline(block.html)}</blockquote>`,
    text: (block) => stripTags(block.html),
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
  },
  callout: {
    type: 'callout',
    label: 'Callout',
    sectionLabel: 'Callout',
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
    render: (block) => `<div${rootAttributes(block)}>${maybeWrapInline(block.html)}</div>`,
    text: (block) => stripTags(block.html),
    contentText: (block) => block.html,
    isPopulated: (block) => stripTags(block.html).trim().length > 0,
  },
  code: {
    type: 'code',
    label: 'Code',
    sectionLabel: 'Code',
    hint: 'Preformatted text',
    keywords: ['code', 'pre', 'snippet', 'mono'],
    create: ({ id, seed }) => ({
      id,
      type: 'code',
      text: seed === 'blank' ? '' : '// inline code block',
    }),
    validate: (block) => (isString(block.text) ? VALID : invalid('Code text must be a string.')),
    render: (block) =>
      `<pre${rootAttributes(block)}><code>${escapeHtmlText(block.text)}</code></pre>`,
    text: (block) => block.text,
    contentText: (block) => block.text,
    isPopulated: (block) => block.text.length > 0,
  },
  image: {
    type: 'image',
    label: 'Image',
    sectionLabel: 'Image',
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
      return `<figure${rootAttributes(block)}><img src="${escapeHtmlAttr(block.src)}" alt="${escapeHtmlAttr(block.alt)}"${dimensions} loading="lazy" />${figcaption}</figure>`;
    },
    text: (block) => [block.alt, block.caption].filter(Boolean).join(' '),
    contentText: (block) => block.caption || block.alt || '',
    isPopulated: (block) => Boolean(block.src),
  },
  divider: {
    type: 'divider',
    label: 'Divider',
    sectionLabel: 'Divider',
    hint: 'A horizontal rule',
    keywords: ['divider', 'hr', 'rule', 'separator', 'line'],
    create: ({ id }) => ({ id, type: 'divider' }),
    validate: () => VALID,
    render: (block) => `<hr${rootAttributes(block)} />`,
    text: () => '',
    contentText: () => '',
    isPopulated: () => true,
  },
  table: {
    type: 'table',
    label: 'Table',
    sectionLabel: 'Table',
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
    render: (block) => serializeTable(block.head, block.rows, rootAttributes(block)),
    text: (block) => [...block.head, ...block.rows.flat()].map(stripTags).join(' '),
    contentText: (block) =>
      [block.head.join(' | '), ...block.rows.map((row) => row.join(' | '))].join('\n'),
    isPopulated: (block) => block.head.length > 0 || block.rows.length > 0,
  },
  button: {
    type: 'button',
    label: 'Call to action',
    sectionLabel: 'Button',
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
      `<div${rootAttributes(block)}><a class="${BUTTON_CLASS}" href="${escapeHtmlAttr(block.href)}">${escapeHtmlText(block.label)}</a></div>`,
    text: (block) => block.label,
    contentText: (block) => block.label,
    isPopulated: (block) => Boolean(block.href) && Boolean(block.label),
  },
  unsupported: {
    type: 'unsupported',
    label: 'Unsupported markup',
    sectionLabel: 'Preserved markup',
    hint: 'Preserved, not editable',
    keywords: ['unsupported', 'raw', 'html', 'legacy'],
    create: ({ id }) => ({ id, type: 'unsupported', html: '' }),
    validate: (block) =>
      isString(block.html) ? VALID : invalid('Unsupported markup must be a string.'),
    render: (block) => block.html,
    text: (block) => stripTags(block.html),
    contentText: (block) => block.html,
    isPopulated: (block) => block.html.trim().length > 0,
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

export const CALLOUT_TONE_LABELS: Readonly<Record<CalloutTone, string>> = TONE_META;
