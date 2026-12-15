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
 * The one range-based implementation of inline formatting.
 *
 * The admin block editor, the visual composer and the in-page overlay all use
 * this module. Marks, highlight, unlink and clear formatting are deterministic
 * Range work; no editor command depends on `document.execCommand`. Commands
 * that change a block's type are not here: they belong to the block model and
 * are converted by the surface that owns the block.
 *
 * Client-only: it reads the selection and writes DOM nodes.
 */

/** The inline marks the range engine wraps; `highlight` has its own Run rule. */
const INLINE_TAG_COMMANDS = [
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'code',
] as const satisfies readonly InlineFormatCommand[];

export type InlineTagCommand = (typeof INLINE_TAG_COMMANDS)[number];

/** Marks the format strip can show as pressed for the current selection. */
export type InlineSelectionCommand = InlineTagCommand | 'highlight';

/** What the format strip should show as pressed for the current selection. */
export interface SelectionFormat {
  /** Inline marks every selected character carries, or the caret sits inside. */
  commands: InlineSelectionCommand[];
  /** Whether every selected character is linked, or the caret sits in a link. */
  link: boolean;
}

export const EMPTY_SELECTION_FORMAT: SelectionFormat = { commands: [], link: false };

/** Structural equality, so selection listeners do not re-render on a no-op read. */
export function selectionFormatEquals(a: SelectionFormat, b: SelectionFormat): boolean {
  return (
    a.link === b.link &&
    a.commands.length === b.commands.length &&
    a.commands.every((command, index) => command === b.commands[index])
  );
}

const TAG_FOR_COMMAND: Record<InlineTagCommand, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strikethrough: 's',
  code: 'code',
};

/** Elements clear formatting unwraps and highlight treats as one run. */
const FORMATTING_TAGS: ReadonlySet<string> = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'del',
  'code',
  'mark',
  'sub',
  'sup',
]);

const FORMATTING_SELECTOR = [...FORMATTING_TAGS].join(',');

/** Whether the shared range engine owns this command. */
export function isInlineTagCommand(command: InlineFormatCommand): command is InlineTagCommand {
  return (INLINE_TAG_COMMANDS as readonly InlineFormatCommand[]).includes(command);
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

  const commands: InlineSelectionCommand[] = (
    Object.keys(TAG_FOR_COMMAND) as InlineTagCommand[]
  ).filter((command) => tagsCarryingRange(editor, range, TAG_FOR_COMMAND[command]).length > 0);
  /*
   * Highlight is a selected-range mark: a caret inside a mark is not shown as
   * active because the command deliberately does nothing at a collapsed range.
   */
  if (!range.collapsed && tagsCarryingRange(editor, range, 'mark').length > 0) {
    commands.push('highlight');
  }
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
    // format off for the selected characters (or the caret) only. Splitting
    // the boundary runs keeps bold/italic on the unselected text around it.
    untagInlineRange(editor, range, new Set([tagName]));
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

  const fragment = range.extractContents();
  for (const nested of fragment.querySelectorAll<HTMLElement>(tagName)) {
    unwrapElement(nested);
  }
  tag.appendChild(fragment);
  range.insertNode(tag);
  const selected = document.createRange();
  selected.selectNodeContents(tag);
  focusRange(editor, selected);
}

/**
 * Wrap the selection in a highlight mark, or remove the marks covering it.
 *
 * Highlight is a persisted inline mark: `<mark>` is in the shared inline
 * allowlist and its surface is styled in the editor and reader CSS. A partial
 * selection inside an existing mark is lifted into one clean mark rather than
 * nesting `<mark>` inside `<mark>`. A collapsed caret returns false, matching
 * the active state `readSelectionFormat` reports for a caret.
 */
export function applyInlineHighlight(editor: HTMLElement): boolean {
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  if (range.collapsed || !range.toString()) return false;

  const active = tagsCarryingRange(editor, range, 'mark');
  if (active.length > 0) {
    untagInlineRange(editor, range, new Set(['mark']));
    return true;
  }

  const mark = document.createElement('mark');
  const fragment = range.extractContents();
  for (const nested of fragment.querySelectorAll<HTMLElement>('mark')) {
    unwrapElement(nested);
  }
  mark.appendChild(fragment);
  range.insertNode(mark);
  const selected = document.createRange();
  selected.selectNodeContents(mark);
  focusRange(editor, selected);
  return true;
}

/** Formatting ancestors of a node, innermost first, inside the editor. */
function formattingAncestors(editor: HTMLElement, node: Node): HTMLElement[] {
  const elements: HTMLElement[] = [];
  let current = elementFor(node);
  while (current && current !== editor && editor.contains(current)) {
    if (FORMATTING_TAGS.has(current.tagName.toLowerCase())) elements.push(current);
    current = current.parentElement;
  }
  return elements;
}

/** Whether any formatting tag carries the selection or the caret. */
function hasFormattingAroundRange(editor: HTMLElement, range: Range): boolean {
  if (range.collapsed) return formattingAncestors(editor, range.startContainer).length > 0;
  return [...editor.querySelectorAll<HTMLElement>(FORMATTING_SELECTOR)].some((element) =>
    range.intersectsNode(element)
  );
}

/** Text characters before a DOM boundary, for restoring a selection. */
function textOffsetAt(editor: HTMLElement, node: Node, offset: number): number {
  const probe = document.createRange();
  probe.setStart(editor, 0);
  probe.setEnd(node, offset);
  return probe.toString().length;
}

function pointAtTextOffset(editor: HTMLElement, target: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let last: Text | null = null;
  let node = walker.nextNode() as Text | null;
  while (node) {
    const length = node.data.length;
    if (target <= consumed + length) return { node, offset: target - consumed };
    consumed += length;
    last = node;
    node = walker.nextNode() as Text | null;
  }
  if (last) return { node: last, offset: last.data.length };
  return { node: editor, offset: editor.childNodes.length };
}

function rangeAtTextOffsets(editor: HTMLElement, start: number, end: number): Range {
  const range = document.createRange();
  const startPoint = pointAtTextOffset(editor, start);
  const endPoint = pointAtTextOffset(editor, end);
  range.setStart(startPoint.node, startPoint.offset);
  range.setEnd(endPoint.node, endPoint.offset);
  return range;
}

const BOUNDARY_MARKER_ATTRIBUTE = 'data-inline-boundary';

function insertBoundaryMarker(range: Range, side: 'start' | 'end'): HTMLSpanElement {
  const marker = document.createElement('span');
  marker.setAttribute(BOUNDARY_MARKER_ATTRIBUTE, side);
  const point = document.createRange();
  if (side === 'end') point.setStart(range.endContainer, range.endOffset);
  else point.setStart(range.startContainer, range.startOffset);
  point.collapse(true);
  point.insertNode(marker);
  return marker;
}

function insertSelectionMarkers(range: Range): {
  start: HTMLSpanElement;
  end: HTMLSpanElement;
} {
  const end = insertBoundaryMarker(range, 'end');
  const start = insertBoundaryMarker(range, 'start');
  return { start, end };
}

/**
 * Whether a range contains anything besides empty wrapper elements.
 *
 * `Range` boundaries can sit in different containers with no content between
 * them, such as an ancestor's start and its first child's start. `collapsed`
 * is false there, and extracting the range can clone empty tags, so check the
 * actual content before splitting.
 */
function rangeHasContent(range: Range): boolean {
  if (range.collapsed) return false;
  if (range.toString().length > 0) return true;
  return range.cloneContents().querySelector('br,img,svg,video,audio,iframe,picture') !== null;
}

/**
 * Split the selected tag runs at a boundary marker.
 *
 * `before` moves the unselected prefix of every matching formatting ancestor
 * into a same-tag clone before it; `after` moves the unselected suffix into a
 * clone after it. The original ancestor then wraps only the selected slice (or
 * only the caret marker), so unwrapping it never strips neighbouring text.
 */
function splitTagsAtMarker(
  editor: HTMLElement,
  marker: HTMLSpanElement,
  tags: ReadonlySet<string>,
  side: 'before' | 'after'
): void {
  const ancestors = formattingAncestors(editor, marker).filter((element) =>
    tags.has(element.tagName.toLowerCase())
  );
  for (const element of ancestors) {
    if (!element.isConnected || !element.contains(marker)) continue;
    const cut = document.createRange();
    cut.selectNodeContents(element);
    if (side === 'before') cut.setEndBefore(marker);
    else cut.setStartAfter(marker);
    if (!rangeHasContent(cut)) continue;
    const moved = cut.extractContents();
    if (!moved.hasChildNodes()) continue;
    const clone = element.cloneNode(false) as HTMLElement;
    clone.appendChild(moved);
    if (side === 'before') {
      element.parentNode?.insertBefore(clone, element);
    } else {
      element.parentNode?.insertBefore(clone, element.nextSibling);
    }
  }
}

/** Unwrap every matching formatting tag touched by the content between markers. */
function unwrapTagsInSelection(
  editor: HTMLElement,
  startMarker: HTMLSpanElement,
  endMarker: HTMLSpanElement,
  tags: ReadonlySet<string>
): void {
  const selected = document.createRange();
  selected.setStartAfter(startMarker);
  selected.setEndBefore(endMarker);
  const targets = [...editor.querySelectorAll<HTMLElement>(FORMATTING_SELECTOR)].filter(
    (element) => tags.has(element.tagName.toLowerCase()) && selected.intersectsNode(element)
  );
  for (const target of targets) {
    if (target.isConnected) unwrapElement(target);
  }
}

/**
 * Remove empty formatting wrappers left behind when a boundary split nests
 * marks: extracting the prefix or suffix can leave an empty child clone.
 */
function pruneEmptyFormatting(editor: HTMLElement): void {
  const elements = [...editor.querySelectorAll<HTMLElement>(FORMATTING_SELECTOR)].reverse();
  for (const element of elements) {
    if ((element.textContent ?? '').length > 0) continue;
    if (element.querySelector('br,img,svg,video,audio,iframe,picture')) continue;
    element.remove();
  }
}

/**
 * Remove matching formatting from the selection without touching its neighbours.
 *
 * A collapsed caret unwraps the run around it, so the next keystroke is plain
 * instead of nesting a second tag. A non-collapsed selection splits the
 * boundary runs so only the selected slice loses the tag; the unselected text
 * keeps its formatting. Links and non-matching marks stay, and the original
 * selection is restored. This is the shared toggle path for bold/italic/
 * underline/strike/code, highlight and clear formatting.
 */
function untagInlineRange(editor: HTMLElement, range: Range, tags: ReadonlySet<string>): void {
  if (range.collapsed) {
    const targets = formattingAncestors(editor, range.startContainer).filter((element) =>
      tags.has(element.tagName.toLowerCase())
    );
    let restored: Range | null = null;
    for (const target of targets) {
      if (!target.isConnected) continue;
      const next = unwrapElement(target);
      if (next) restored = next;
    }
    focusRange(editor, restored ?? rangeAtEnd(editor));
    return;
  }

  const startOffset = textOffsetAt(editor, range.startContainer, range.startOffset);
  const endOffset = textOffsetAt(editor, range.endContainer, range.endOffset);
  const { start, end } = insertSelectionMarkers(range);
  splitTagsAtMarker(editor, start, tags, 'before');
  splitTagsAtMarker(editor, end, tags, 'after');
  unwrapTagsInSelection(editor, start, end, tags);
  start.remove();
  end.remove();
  pruneEmptyFormatting(editor);
  focusRange(editor, rangeAtTextOffsets(editor, startOffset, endOffset));
}

/**
 * Clear inline formatting from the selection without `removeFormat`.
 *
 * A non-collapsed selection strips the matching formatting wrappers from the
 * selected slice only, keeping the surrounding runs and links. A collapsed
 * caret unwraps the formatting runs around it, so typing continues as plain
 * text. Returns false when there was no formatting to clear, letting the caller
 * leave the document and its input event alone.
 */
export function clearInlineFormat(editor: HTMLElement): boolean {
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  if (!hasFormattingAroundRange(editor, range)) return false;
  untagInlineRange(editor, range, FORMATTING_TAGS);
  return true;
}
