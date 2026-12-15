'use client';

import { Plus } from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useBlockSurface } from '@/components/editor/blocks/block-surface-context';
import {
  EDITOR_EMOJI_PICKER_OPEN_EVENT,
  EDITOR_HISTORY_PREPARE_EVENT,
  EDITOR_PROGRAMMATIC_EDIT_EVENT,
  type EditorProgrammaticEditDetail,
} from '@/components/editor/editor-events';
import { formatShortcutCommand } from '@/components/editor/inline-shortcuts';
import {
  type BlockTemplate,
  materializeTemplate,
} from '@/components/visual-edit/block-library-templates';
import {
  type Block,
  type CalloutTone,
  isListBlock,
  isTextualBlock,
  nextBlockId,
  stripTags,
} from '@/lib/blocks';
import { AdminRowEditorDialog } from './AdminRowEditorDialog';
import { BlockBody } from './BlockBody';
import { BlockToolbar } from './BlockToolbar';
import type { BlockKind } from './block-definitions';
import { listItemHtml, splitListItemAtCaret } from './list-dom';
import { RowBlockCard } from './RowBlockCard';
import { RowStarterButtons } from './RowStarterButtons';
import { SlashMenu } from './SlashMenu';
import { useBlockDomSync } from './useBlockDomSync';
import { type BlockChangeHandler, useBlockDraftBridge } from './useBlockDraftBridge';
import { useBlockLinkEditor } from './useBlockLinkEditor';
import { useBlockMutations } from './useBlockMutations';
import { useBlockPaste } from './useBlockPaste';
import { useBlockSlashMenu } from './useBlockSlashMenu';

interface Props {
  blocks: Block[];
  /**
   * `intent` groups a change for undo: a string coalesces consecutive edits of
   * the same run, `null` makes it a step of its own. See `BlockChangeHandler`.
   */
  onChange: BlockChangeHandler;
  /**
   * Where this document's visual composer opens, or null before the page has
   * been saved once.
   *
   * Rows are edited in the shared row studio modal; this link is a secondary
   * route for page-level design. The dependency is passed in rather than built
   * here because the composer address is a property of the document (a copy
   * region opens its host page), not of the block.
   */
  composeHref?: string | null;
  /**
   * The document this list edits. A page, a post and a newsletter share the
   * surface, but a screen reader must hear which document it is in.
   */
  ariaLabel?: string;
  /** The help text that explains this document's block controls. */
  ariaDescribedBy?: string;
}

/**
 * The block editor every authoring surface uses: pages, posts and newsletter
 * issues.
 *
 * It is composition now. `useBlockDraftBridge` owns the DOM-to-model debounce
 * and makes every structural operation read the live document; `useBlockDomSync`
 * owns element registration, model-to-DOM writes and caret restoration;
 * `useBlockMutations` owns insert, move, duplicate, remove and convert; and
 * `useBlockSlashMenu` owns the `/` menu. What is left here is the keyboard
 * grammar and the list chrome, which is the part a reader of this file needs to
 * see whole.
 *
 * A row is a layout container. Its columns and nested blocks are edited in the
 * shared `BlockContentStudio` row surface, opened from the row card; the row is
 * never converted to a leaf.
 */
export function BlockEditor({
  blocks,
  onChange,
  composeHref = null,
  ariaLabel = 'Page content blocks',
  ariaDescribedBy,
}: Props) {
  /**
   * Drag-to-reorder. `dragIndex` is the block being moved and `dropIndex` is
   * where it would land. The previous build rendered a grip icon inside a
   * decorative <span> — it looked draggable and did nothing, which is the
   * "no fake controls" rule in its purest form. The up/down buttons and the
   * handle's Alt+Arrow keys remain as the keyboard path, because a drag handle
   * is not reachable by keyboard and reordering has to work for everyone.
   */
  const surface = useBlockSurface();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);

  const { liveBlocks, structural, scheduleUpdate, flushPending, cancelPending, hasPendingInput } =
    useBlockDraftBridge(blocks, onChange);
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingInputIntentRef = useRef<string | null | undefined>(undefined);
  const clearPendingIntentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    blockRefs,
    regions,
    domHtml,
    registerBlock,
    registerRegion,
    pendingFocus,
    pendingListItem,
    resyncDom,
  } = useBlockDomSync(blocks, hasPendingInput);

  const clearPendingInputIntent = useCallback(() => {
    pendingInputIntentRef.current = undefined;
    if (clearPendingIntentTimer.current) {
      clearTimeout(clearPendingIntentTimer.current);
      clearPendingIntentTimer.current = null;
    }
  }, []);

  /*
   * A toolbar command (format, emoji, link) mutates the DOM directly and then
   * announces input. The event says the next input is a discrete history step;
   * the timeout clears a leftover intent when a command turned out to be a
   * no-op and emitted no input at all. Pending typing is flushed first so the
   * earlier burst stays its own step and the command does not merge into it.
   */
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onProgrammatic = (event: Event) => {
      const detail = (event as CustomEvent<EditorProgrammaticEditDetail>).detail;
      flushPending();
      pendingInputIntentRef.current = detail?.intent ?? null;
      if (clearPendingIntentTimer.current) clearTimeout(clearPendingIntentTimer.current);
      clearPendingIntentTimer.current = setTimeout(() => {
        pendingInputIntentRef.current = undefined;
        clearPendingIntentTimer.current = null;
      }, 0);
    };
    const onEmojiOpen = () => flushPending();
    const onHistoryPrepare = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      clearPendingInputIntent();
      if (cancelPending() && action === 'undo') {
        // Undo with an uncommitted typing burst removes that burst: drop it
        // and put the committed model back in the DOM without popping history.
        resyncDom(liveBlocks());
        event.preventDefault();
      }
    };
    root.addEventListener(EDITOR_PROGRAMMATIC_EDIT_EVENT, onProgrammatic);
    window.addEventListener(EDITOR_EMOJI_PICKER_OPEN_EVENT, onEmojiOpen);
    window.addEventListener(EDITOR_HISTORY_PREPARE_EVENT, onHistoryPrepare);
    return () => {
      root.removeEventListener(EDITOR_PROGRAMMATIC_EDIT_EVENT, onProgrammatic);
      window.removeEventListener(EDITOR_EMOJI_PICKER_OPEN_EVENT, onEmojiOpen);
      window.removeEventListener(EDITOR_HISTORY_PREPARE_EVENT, onHistoryPrepare);
      if (clearPendingIntentTimer.current) {
        clearTimeout(clearPendingIntentTimer.current);
        clearPendingIntentTimer.current = null;
      }
    };
  }, [cancelPending, clearPendingInputIntent, flushPending, liveBlocks, resyncDom]);

  const mutations = useBlockMutations({
    structural,
    liveBlocks,
    pendingFocus,
    pendingListItem,
  });
  const { insertAt, removeAt, moveTo, move, duplicateAt, convert } = mutations;

  const editingRow = editingRowId
    ? blocks.find(
        (block): block is Extract<Block, { type: 'row' }> =>
          block.id === editingRowId && block.type === 'row'
      )
    : undefined;

  const slash = useBlockSlashMenu({
    blockRefs,
    liveBlocks,
    mutations,
    pendingFocus,
  });

  const update = useCallback(
    (id: string, patch: Partial<Block>, intent: string | null = null) => {
      structural(
        (current) => current.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)),
        intent
      );
    },
    [structural]
  );

  /**
   * Write a link operation back into the block it changed.
   *
   * The hook targets the contentEditable the selection lives in; the block
   * model is different for a paragraph and a list. Keeping that decision here
   * means list items gain the same link editor without teaching the selection
   * machinery a second block shape.
   */
  const commitLinkDom = useCallback(
    (blockId: string, root: HTMLElement) => {
      const block = liveBlocks().find((candidate) => candidate.id === blockId);
      if (!block) return;
      if (isListBlock(block)) {
        update(blockId, { items: listItemHtml(root) } as Partial<Block>, null);
        return;
      }
      if (!isTextualBlock(block)) return;
      const html = root.innerHTML;
      domHtml.current.set(blockId, html);
      update(blockId, { html } as Partial<Block>, null);
    },
    [liveBlocks, update, domHtml]
  );

  const insertRow = (template: BlockTemplate) => {
    const block = materializeTemplate(template);
    if (block.type !== 'row') return;
    insertAt(liveBlocks().length, block);
    setEditingRowId(block.id);
  };

  const {
    linkEditor,
    linkRefusal,
    openLinkEditor,
    closeLinkEditor,
    applyLink,
    removeLink,
    clearLinkRefusal,
  } = useBlockLinkEditor({ blockRefs, regions, commitDom: commitLinkDom });

  const onEditableKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    block: Block,
    index: number,
    itemIndex?: number
  ) => {
    // Escape closes the menu without touching the document. The rest of the
    // menu's keys are handled inside `SlashMenu` itself — see the note there on
    // why they cannot live here: opening the menu moves focus into the search
    // input, so a handler bound to this element would never see them.
    if (event.key === 'Escape' && slash.slash) {
      event.preventDefault();
      slash.closeSlash();
      return;
    }

    // Inline formatting shortcuts share one rule across the block editor, the
    // composer, the table cells and the in-page overlay. The command runs
    // through the block's inline region, so it uses the shared Range engine and
    // is recorded as a discrete undo step rather than the browser's native edit.
    const shortcut = formatShortcutCommand(event.nativeEvent);
    if (shortcut) {
      event.preventDefault();
      if (shortcut === 'link') {
        openLinkEditor(block.id);
        return;
      }
      regions.current.get(block.id)?.apply(shortcut);
      return;
    }

    const isList = isListBlock(block);
    const listItem = isList && itemIndex !== undefined ? event.currentTarget : null;
    const emptyListItem = listItem ? stripTags(listItem.innerHTML).trim() === '' : false;
    const isEmpty = isTextualBlock(block) && stripTags(block.html).trim() === '';

    if (event.key === 'Enter' && !event.shiftKey) {
      // In a list, Enter splits the current item and puts the caret in the new
      // one. Enter on the last empty item exits the list, the behaviour every
      // word processor has trained people on.
      if (isList && itemIndex !== undefined && listItem) {
        event.preventDefault();
        const items = [...block.items];

        if (emptyListItem && itemIndex === items.length - 1) {
          const remaining = items.slice(0, -1);
          if (remaining.length === 0) {
            const replacement: Block = { id: block.id, type: 'paragraph', html: '' };
            structural((current) =>
              current.map((candidate) => (candidate.id === block.id ? replacement : candidate))
            );
            pendingFocus.current = block.id;
            return;
          }
          const paragraph: Block = { id: nextBlockId(), type: 'paragraph', html: '' };
          structural((current) => {
            const next = [...current];
            next.splice(index, 1, { ...block, items: remaining } as Block);
            next.splice(index + 1, 0, paragraph);
            return next;
          });
          pendingFocus.current = paragraph.id;
          return;
        }

        const split = splitListItemAtCaret(listItem);
        items[itemIndex] = split.before;
        items.splice(itemIndex + 1, 0, split.after);
        update(block.id, { items } as Partial<Block>);
        pendingListItem.current = { blockId: block.id, index: itemIndex + 1, atEnd: false };
        return;
      }

      if (isTextualBlock(block)) {
        event.preventDefault();
        const created = insertAt(index + 1, { id: nextBlockId(), type: 'paragraph', html: '' });
        pendingFocus.current = created.id;
        return;
      }
    }

    if (event.key === 'Backspace' && (isEmpty || emptyListItem)) {
      // Backspace on an empty block removes it and returns the caret upward,
      // rather than leaving an invisible gap. An empty list item behaves the
      // same way inside its list, and the last one turns the list back into a
      // paragraph instead of leaving an empty bullet behind.
      event.preventDefault();
      if (isList && itemIndex !== undefined) {
        const remaining = block.items.filter((_, candidate) => candidate !== itemIndex);
        if (remaining.length === 0) {
          const replacement: Block = { id: block.id, type: 'paragraph', html: '' };
          structural((current) =>
            current.map((candidate) => (candidate.id === block.id ? replacement : candidate))
          );
          pendingFocus.current = block.id;
          return;
        }
        update(block.id, { items: remaining } as Partial<Block>);
        pendingListItem.current = {
          blockId: block.id,
          index: Math.max(0, itemIndex - 1),
          atEnd: true,
        };
        return;
      }
      removeAt(index);
      return;
    }

    if (event.key === '/' && !slash.slash && isEmpty) {
      const target = event.currentTarget as HTMLElement;
      const text = target.textContent ?? '';
      // Only open when "/" starts the line, so "and/or" does not pop the menu.
      if (text.trim() === '' || text === '/') {
        event.preventDefault();
        if (text === '/') target.textContent = '';
        slash.openSlash(index);
      }
    }
  };

  const { commitEditorHtml, handlePaste } = useBlockPaste({
    structural,
    update,
    pendingFocus,
    domHtml,
    scheduleUpdate,
  });

  const handleInput = (event: FormEvent<HTMLElement>, block: Block, itemIndex?: number) => {
    const intent = pendingInputIntentRef.current;
    pendingInputIntentRef.current = undefined;
    if (isListBlock(block) && itemIndex !== undefined) {
      const listRoot = event.currentTarget.parentElement;
      if (!listRoot) return;
      // A list item has no single block html. Key plain typing by item so a
      // burst stays one step; a programmatic command carries its own intent.
      update(
        block.id,
        { items: listItemHtml(listRoot) } as Partial<Block>,
        intent === undefined ? `type:item:${block.id}:${itemIndex}` : intent
      );
      return;
    }
    commitEditorHtml(block, event.currentTarget.innerHTML, intent);
  };

  return (
    <div ref={rootRef} className="space-y-1" data-block-surface={surface.id}>
      <ul aria-label={ariaLabel} aria-describedby={ariaDescribedBy} className="m-0 list-none p-0">
        {blocks.map((block, index) => {
          const isRow = block.type === 'row';
          return (
            <li
              key={block.id}
              className={`group relative rounded-xl border px-2 py-1 transition-colors focus-within:border-border ${
                dropIndex === index && dragIndex !== index
                  ? 'border-primary bg-blue-50'
                  : 'border-transparent hover:border-border'
              } ${dragIndex === index ? 'opacity-40' : ''}`}
              data-block-type={block.type}
              onDragOver={(e) => {
                if (dragIndex === null || dragIndex === index) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDropIndex(index);
              }}
              onDragLeave={() => {
                if (dropIndex === index) setDropIndex(null);
              }}
              onDrop={(e) => {
                if (dragIndex === null) return;
                e.preventDefault();
                moveTo(dragIndex, index);
                setDragIndex(null);
                setDropIndex(null);
              }}
            >
              <BlockToolbar
                block={block}
                isFirst={index === 0}
                isLast={index === blocks.length - 1}
                onOpenSlash={() => slash.openSlash(index)}
                onDragStart={(e) => {
                  setDragIndex(index);
                  e.dataTransfer.effectAllowed = 'move';
                  // Firefox will not start a drag without payload.
                  e.dataTransfer.setData('text/plain', block.id);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDropIndex(null);
                }}
                onMoveUp={() => move(index, -1)}
                onMoveDown={() => move(index, 1)}
                onDuplicate={() => duplicateAt(index)}
                onDelete={() => removeAt(index)}
              />

              {isRow ? (
                <RowBlockCard
                  block={block}
                  composeHref={composeHref}
                  onEdit={() => setEditingRowId(block.id)}
                />
              ) : (
                <BlockBody
                  block={block}
                  index={index}
                  registerRef={registerBlock}
                  onInput={handleInput}
                  onKeyDown={onEditableKeyDown}
                  onPaste={handlePaste}
                  onUpdate={update}
                  registerRegion={registerRegion(block.id)}
                  onOpenLinkEditor={() => openLinkEditor(block.id)}
                  onCloseLinkEditor={closeLinkEditor}
                  onApplyLink={(href) => applyLink(block.id, href)}
                  onRemoveLink={() => removeLink(block.id)}
                  linkEditorOpen={linkEditor?.blockId === block.id}
                  linkEditorHref={linkEditor?.blockId === block.id ? linkEditor.href : ''}
                  linkNotice={linkRefusal?.blockId === block.id ? linkRefusal.message : null}
                  onDismissLinkNotice={clearLinkRefusal}
                  onPickBlock={(kind: BlockKind, tone: CalloutTone) => convert(index, kind, tone)}
                />
              )}
            </li>
          );
        })}
      </ul>

      <p id="block-reorder-help" className="sr-only">
        Drag the handle to move this block, or focus it and press Alt with the up or down arrow key.
      </p>

      {slash.slash && (
        <SlashMenu
          query={slash.slash.query}
          results={slash.results}
          activeIndex={slash.activeIndex}
          position={{ top: slash.slash.top, left: slash.slash.left }}
          onPick={slash.applySlashChoice}
          onQueryChange={slash.setQuery}
          onActiveIndexChange={slash.setActiveIndex}
          onClose={slash.closeSlash}
        />
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            const created = insertAt(blocks.length, {
              id: nextBlockId(),
              type: 'paragraph',
              html: '',
            });
            pendingFocus.current = created.id;
          }}
          className="flex min-w-[12rem] flex-1 items-center gap-2 rounded-xl border border-dashed border-border px-4 py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Plus size={16} aria-hidden="true" />
          Add a block
        </button>
        <RowStarterButtons onInsert={insertRow} />
      </div>

      {editingRow ? (
        <AdminRowEditorDialog
          row={editingRow}
          onUpdate={(next, intent) => update(editingRow.id, next, intent)}
          onClose={() => setEditingRowId(null)}
        />
      ) : null}
    </div>
  );
}

export { isSafeHref } from './is-safe-href';
