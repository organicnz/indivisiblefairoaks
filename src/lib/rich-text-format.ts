import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import {
  anchorAtRange,
  elementFor,
  focusRange,
  rangeAtEnd,
  selectionRangeInEditor,
  unwrapElement,
} from './rich-text-dom';

/**
 * The one range-based implementation of inline tag formatting.
 *
 * The admin block editor and the visual composer used different engines for the
 * same commands: one called `execCommand`, the other wrapped a Range. That made
 * bold/italic output browser-dependent on one surface and deterministic on the
 * other. The Range implementation is shared here; `execCommand` remains only
 * for commands whose meaning is block/list structure (`formatBlock`,
 * `insertUnorderedList`, and so on), which have no block-model equivalent.
 *
 * Client-only: it reads the selection and writes DOM nodes.
 */

/** The inline commands the visual content editor offers in its strip. */
export const INLINE_TEXT_COMMANDS = [
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'code',
  'link',
] as const satisfies readonly InlineFormatCommand[];

export type InlineTextCommand = (typeof INLINE_TEXT_COMMANDS)[number];

export type InlineTagCommand = Exclude<InlineTextCommand, 'link'>;

/** What the format strip should show as pressed for the current selection. */
export interface SelectionFormat {
  /** Inline tags every selected character carries, or the caret sits inside. */
  commands: InlineTagCommand[];
  /** Whether every selected character is linked, or the caret sits in a link. */
  link: boolean;
}

export const EMPTY_SELECTION_FORMAT: SelectionFormat = { commands: [], link: false };

const TAG_FOR_COMMAND: Record<InlineTagCommand, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strikethrough: 's',
  code: 'code',
};

/** Whether the shared range engine owns this command. */
export function isInlineTagCommand(command: InlineFormatCommand): command is InlineTagCommand {
  return (INLINE_TEXT_COMMANDS as readonly InlineFormatCommand[]).includes(command);
}

/** Every text node touched by the range, in document order. */
function textNodesInRange(editor: HTMLElement, range: Range): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && range.intersectsNode(node)) {
      nodes.push(node as Text);
    }
    node = walker.nextNode();
  }
  return nodes;
}

/**
 * The matching tags that carry every selected character.
 *
 * A collapsed range answers for the caret's tag, which is what makes Bold
 * pressed while typing inside a bold run. A non-collapsed selection only counts
 * when every character in it has the tag; a selection that starts inside bold
 * and ends outside it has no active bold, so applying bold is an explicit
 * choice rather than a silent nesting of the existing run.
 */
function tagsCarryingRange(editor: HTMLElement, range: Range, tagName: string): HTMLElement[] {
  if (range.collapsed) {
    const tag = elementFor(range.startContainer)?.closest(tagName) as HTMLElement | null;
    return tag && editor.contains(tag) ? [tag] : [];
  }

  const tags: HTMLElement[] = [];
  for (const node of textNodesInRange(editor, range)) {
    const tag = node.parentElement?.closest(tagName) as HTMLElement | null;
    if (!tag || !editor.contains(tag)) return [];
    if (!tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/** The links that carry every selected character, or the caret's link. */
function anchorsCarryingRange(editor: HTMLElement, range: Range): HTMLAnchorElement[] {
  if (range.collapsed) {
    const anchor = anchorAtRange(editor, range);
    return anchor ? [anchor] : [];
  }

  const anchors: HTMLAnchorElement[] = [];
  for (const node of textNodesInRange(editor, range)) {
    const anchor = node.parentElement?.closest('a') as HTMLAnchorElement | null;
    if (!anchor || !editor.contains(anchor)) return [];
    if (!anchors.includes(anchor)) anchors.push(anchor);
  }
  return anchors;
}

/**
 * Read the formatting the current selection carries.
 *
 * This is the single place the toolbar's pressed state comes from. Keeping it
 * beside the range and tag primitives means the editor never has to infer a
 * tag from the HTML it just rendered, and it answers for a caret as well as a
 * selection — the state a visual editor has to show while typing.
 */
export function readSelectionFormat(editor: HTMLElement): SelectionFormat {
  const range = selectionRangeInEditor(editor);
  if (!range) return EMPTY_SELECTION_FORMAT;

  const commands = (Object.keys(TAG_FOR_COMMAND) as InlineTagCommand[]).filter(
    (command) => tagsCarryingRange(editor, range, TAG_FOR_COMMAND[command]).length > 0
  );
  const anchors = anchorsCarryingRange(editor, range);

  return { commands, link: anchors.length > 0 };
}

/**
 * Apply one inline tag command to the editor's selection.
 *
 * `execCommand` is deliberately not used here. It is inconsistent across
 * browsers, unavailable in jsdom, and its output depends on the browser's
 * editing engine rather than the block model. A Range gives us the same
 * `strong` / `em` / `u` / `s` / `code` vocabulary the sanitizer allows, and the
 * resulting HTML is the value the block draft receives.
 */
export function applyInlineFormat(editor: HTMLElement, command: InlineTagCommand): void {
  const tagName = TAG_FOR_COMMAND[command];
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);

  const active = tagsCarryingRange(editor, range, tagName);
  if (active.length > 0) {
    // The strip says this run is already formatted, so the command turns the
    // format off. A caret inside the run is the same case — unwrapping is what
    // stops a second tag being nested inside the first.
    let restored: Range | null = null;
    for (const tag of active) {
      if (!tag.isConnected) continue;
      const next = unwrapElement(tag);
      if (next) restored = next;
    }
    focusRange(editor, restored ?? rangeAtEnd(editor));
    return;
  }

  const tag = document.createElement(tagName);
  if (range.collapsed) {
    range.insertNode(tag);
    const caret = document.createRange();
    caret.setStart(tag, 0);
    caret.collapse(true);
    focusRange(editor, caret);
    return;
  }

  tag.appendChild(range.extractContents());
  range.insertNode(tag);
  const selected = document.createRange();
  selected.selectNodeContents(tag);
  focusRange(editor, selected);
}
