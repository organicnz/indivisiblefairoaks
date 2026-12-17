import type { HeadingLevel, InsertableBlockType } from '@/lib/blocks';
import type { InlineCommandCapability, InlineSurfacePlacement } from './inline-command-types';

const TOOLBAR_ON_EVERY_SURFACE: Readonly<
  Record<'block' | 'overlay' | 'composer' | 'table', InlineSurfacePlacement>
> = {
  block: 'toolbar',
  overlay: 'toolbar',
  composer: 'toolbar',
  table: 'toolbar',
};

const OVERLAY_ONLY = {
  block: 'never',
  overlay: 'toolbar',
  composer: 'never',
  table: 'never',
} as const;

const NEVER_ON_ANY_SURFACE = {
  block: 'never',
  overlay: 'never',
  composer: 'never',
  table: 'never',
} as const;

const LINK_COMMAND_OWNERS = {
  block: 'block-dialog',
  overlay: 'dialog',
  composer: 'dialog',
  table: 'dialog',
} as const;

const UNLINK_COMMAND_OWNERS = {
  block: 'block-dialog',
  overlay: 'range',
  composer: 'range',
  table: 'range',
} as const;

/**
 * The one typed command registry for every surface that edits inline text or
 * converts a block.
 *
 * Inline commands own the deterministic Range engine in
 * `src/lib/rich-text-format.ts` and `src/lib/rich-text-dom.ts`; block commands
 * own the block model conversion in the surface that renders the block. Keeping
 * both in one table is what keeps a slash command from drifting out of the
 * toolbar set, and what lets the region guard refuse every block id without
 * maintaining a second list.
 *
 * Link commands are intentionally not implemented in the apply module. A
 * dialog validates the URL and preserves the selection across focus changes; a
 * browser prompt cannot, and there is deliberately no fallback to one.
 */
export const EDITOR_COMMAND_REGISTRY = [
  {
    id: 'bold',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Bold',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'italic',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Italic',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'underline',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Underline',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'strikethrough',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Strikethrough',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'code',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Inline Code',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'highlight',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Highlight',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'bulletList',
    kind: 'block',
    type: 'bulletList',
    shortcut: '/bullet',
    toolbar: true,
    slashOrder: 6,
    capability: {
      toggle: false,
      label: 'Bullet list',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'orderedList',
    kind: 'block',
    type: 'orderedList',
    shortcut: '/steps',
    toolbar: true,
    slashOrder: 7,
    capability: {
      toggle: false,
      label: 'Numbered list',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'link',
    kind: 'link',
    capability: {
      toggle: true,
      label: 'Insert link',
      linkOwner: LINK_COMMAND_OWNERS,
      surfaces: {
        block: 'surface-control',
        overlay: 'toolbar',
        composer: 'toolbar',
        table: 'toolbar',
      },
    },
  },
  {
    id: 'unlink',
    kind: 'inline',
    capability: {
      toggle: false,
      label: 'Remove link',
      linkOwner: UNLINK_COMMAND_OWNERS,
      surfaces: {
        block: 'surface-control',
        overlay: 'toolbar-when-linked',
        composer: 'toolbar-when-linked',
        table: 'toolbar-when-linked',
      },
    },
  },
  {
    id: 'clear',
    kind: 'inline',
    capability: {
      toggle: false,
      label: 'Clear formatting',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'editLink',
    kind: 'link',
    capability: {
      toggle: false,
      label: 'Edit link',
      aliasOf: 'link',
      surfaces: {
        block: 'alias',
        overlay: 'alias',
        composer: 'alias',
        table: 'alias',
      },
    },
  },
  {
    id: 'h2',
    kind: 'block',
    type: 'heading',
    headingLevel: 2,
    shortcut: '/h2',
    toolbar: true,
    slashOrder: 1,
    capability: {
      toggle: false,
      label: 'Heading 2',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'h3',
    kind: 'block',
    type: 'heading',
    headingLevel: 3,
    shortcut: '/h3',
    toolbar: true,
    slashOrder: 2,
    capability: {
      toggle: false,
      label: 'Heading 3',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'paragraph',
    kind: 'block',
    type: 'paragraph',
    shortcut: '/p',
    toolbar: true,
    slashOrder: 3,
    capability: {
      toggle: false,
      label: 'Paragraph',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'callout',
    kind: 'block',
    type: 'callout',
    shortcut: '/callout',
    slashOrder: 4,
    capability: {
      toggle: false,
      label: 'Callout',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
  {
    id: 'quote',
    kind: 'block',
    type: 'quote',
    shortcut: '/quote',
    slashOrder: 5,
    capability: {
      toggle: false,
      label: 'Quote',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
  // The inline toolbar already owns `code` for `<code>`; the slash block id
  // stays distinct so that command never converts the block by accident.
  {
    id: 'codeBlock',
    kind: 'block',
    type: 'code',
    shortcut: '/code',
    slashOrder: 8,
    capability: {
      toggle: false,
      label: 'Code block',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
  {
    id: 'divider',
    kind: 'block',
    type: 'divider',
    shortcut: '/hr',
    slashOrder: 9,
    capability: {
      toggle: false,
      label: 'Divider',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
] as const satisfies readonly (
  | {
      id: string;
      kind: 'inline' | 'link';
      capability: InlineCommandCapability;
    }
  | {
      id: string;
      kind: 'block';
      type: InsertableBlockType;
      headingLevel?: HeadingLevel;
      shortcut: string;
      toolbar?: true;
      slashOrder: number;
      capability: InlineCommandCapability;
    }
)[];

export type EditorCommandEntry = (typeof EDITOR_COMMAND_REGISTRY)[number];
export type InlineCommandEntry = Extract<EditorCommandEntry, { kind: 'inline' | 'link' }>;
export type ToolbarBlockCommandEntry = Extract<EditorCommandEntry, { toolbar: true }>;
export type BlockCommandEntry = Extract<EditorCommandEntry, { kind: 'block' }>;

export type InlineCommandId = InlineCommandEntry['id'];
export type BlockCommandId = BlockCommandEntry['id'];
export type ToolbarBlockCommandId = ToolbarBlockCommandEntry['id'];
export type InlineFormatCommand = InlineCommandId | ToolbarBlockCommandId;
export type EditorCommandId = EditorCommandEntry['id'];

/** One block command, with the metadata its surface needs to run it. */
export interface VisualSlashBlockCommand {
  id: BlockCommandId;
  type: InsertableBlockType;
  headingLevel?: HeadingLevel;
  shortcut: string;
}
