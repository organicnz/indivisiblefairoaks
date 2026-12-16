'use client';

import { ChevronDown, ChevronUp, GripVertical, Plus, Trash2 } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { RichTextCanvas } from '@/components/editor/blocks/rich-text';
import { stripTags } from '@/lib/blocks';
import { insertLineBreakAtSelection, placeCaretAtEnd } from '@/lib/rich-text-dom';
import { RawModeToggle } from './RawModeToggle';
import { RichTextEditable } from './RichTextEditable';
import { type RichTextActions, RichTextToolbar } from './RichTextToolbar';
import { richTextStats } from './richTextMetrics';

export interface RichTextListEditorProps {
  ordered: boolean;
  id?: string;
  label?: string;
  items: string[];
  onChange: (items: string[], intent?: string | null) => void;
  /** When true and item has non-empty text, require confirmation before deleting. */
  confirmDelete?: boolean;
}

/**
 * A visual list editor built from one inline editor per item.
 *
 * The list container is not itself `contentEditable`: keeping each item its own
 * editor means Enter can add an item deliberately, every item can be removed
 * without browser-specific list surgery, and the toolbar has one obvious
 * target — the item the admin is typing in. `items` remains the only value the
 * block owns; the contentEditable DOM is a view of it.
 */
export function RichTextListEditor({
  ordered,
  id: explicitId,
  label = 'List Items',
  items,
  onChange,
  confirmDelete = false,
}: RichTextListEditorProps) {
  const autoId = useId();
  const id = explicitId ?? autoId;
  const labelId = `${id}-label`;
  const listRef = useRef<HTMLUListElement | null>(null);
  const actionsRef = useRef<RichTextActions | null>(null);
  const pendingFocus = useRef<{ index: number; expectedLength: number } | null>(null);
  const [raw, setRaw] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const safeItems = items.length > 0 ? items : [''];
  const keySeed = useRef(0);
  const itemKeysRef = useRef<string[]>([]);
  const itemKeys = useMemo(() => {
    const keys = itemKeysRef.current;
    if (keys.length === safeItems.length) return keys;
    const next = Array.from(
      { length: safeItems.length },
      (_, index) => keys[index] ?? `list-item-${keySeed.current++}`
    );
    itemKeysRef.current = next;
    return next;
  }, [safeItems.length]);

  const update = useCallback(
    (next: string[], intent?: string | null) => {
      onChange(next.length > 0 ? next : [''], intent);
    },
    [onChange]
  );

  const setItem = useCallback(
    (index: number, html: string, intent?: string | null) => {
      const next = [...safeItems];
      next[index] = html;
      update(next, intent);
    },
    [safeItems, update]
  );

  const getActiveEditor = useCallback((): HTMLElement | null => {
    const list = listRef.current;
    if (!list) return null;

    /*
     * The selection is the target, not focus. Tabbing to the format strip moves
     * focus out of the item the admin selected, and the toolbar must still
     * format that item rather than silently switching to item 1.
     */
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const node = selection.getRangeAt(0).commonAncestorContainer;
      const element =
        node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
      const editor = element?.closest<HTMLElement>('[contenteditable="true"]');
      if (editor && list.contains(editor)) return editor;
    }

    const active = document.activeElement;
    if (active instanceof HTMLElement && list.contains(active)) {
      const editor = active.closest<HTMLElement>('[contenteditable="true"]');
      if (editor) return editor;
    }
    return list.querySelector<HTMLElement>('[contenteditable="true"]') ?? null;
  }, []);

  const commitEditor = useCallback(
    (editor: HTMLElement, intent?: string | null) => {
      const index = Number(editor.dataset.listIndex);
      if (!Number.isInteger(index)) return;
      setItem(index, editor.innerHTML, intent);
    },
    [setItem]
  );

  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    // A refused update must not leave a target that a later edit consumes.
    if (safeItems.length !== pending.expectedLength) {
      pendingFocus.current = null;
      return;
    }
    const editors = listRef.current?.querySelectorAll<HTMLElement>('[contenteditable="true"]');
    const editor = editors?.[pending.index];
    if (!editor) return;
    pendingFocus.current = null;
    editor.focus({ preventScroll: true });
    placeCaretAtEnd(editor);
  }, [safeItems]);

  const addItem = useCallback(
    (after: number = safeItems.length) => {
      const next = [...safeItems];
      next.splice(after, 0, '');
      pendingFocus.current = { index: after, expectedLength: next.length };
      update(next, null);
    },
    [safeItems, update]
  );

  const removeItem = useCallback(
    (index: number) => {
      if (safeItems.length <= 1) return;
      const next = safeItems.filter((_, itemIndex) => itemIndex !== index);
      pendingFocus.current = {
        index: Math.min(index, next.length - 1),
        expectedLength: next.length,
      };
      update(next, null);
    },
    [safeItems, update]
  );

  const moveItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (toIndex < 0 || toIndex >= safeItems.length || fromIndex === toIndex) return;
      const next = [...safeItems];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      pendingFocus.current = {
        index: toIndex,
        expectedLength: next.length,
      };
      update(next, null);
    },
    [safeItems, update]
  );

  const handleEnter = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>, index: number) => {
      if (event.shiftKey) {
        const editor = event.currentTarget;
        insertLineBreakAtSelection(editor);
        setItem(index, editor.innerHTML, null);
        return;
      }
      addItem(index + 1);
    },
    [addItem, setItem]
  );

  const handleBackspace = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>, index: number) => {
      const editor = event.currentTarget;
      const text = stripTags(editor.innerHTML).trim();
      if (text === '' && safeItems.length > 1 && index > 0) {
        event.preventDefault();
        removeItem(index);
      }
    },
    [removeItem, safeItems.length]
  );

  const stats = safeItems.reduce(
    (total, item) => {
      const itemStats = richTextStats(item);
      return { words: total.words + itemStats.words, chars: total.chars + itemStats.chars };
    },
    { words: 0, chars: 0 }
  );

  return (
    <RichTextCanvas
      surface="inspector"
      id={id}
      label={label}
      labelId={labelId}
      value={safeItems.join('\n')}
      onChange={(next) => update(next.split('\n'))}
      raw={raw}
      rawRows={Math.max(4, safeItems.length + 1)}
      rawAriaLabel="List items as HTML, one per line"
      rootProps={{ role: 'group', 'aria-labelledby': labelId }}
      headerAction={
        <RawModeToggle
          raw={raw}
          ariaLabel={raw ? 'Edit list visually' : 'Edit list items as HTML'}
          title={raw ? 'Return to the visual list editor' : 'Edit the list items as HTML'}
          onToggle={() => setRaw((current) => !current)}
        />
      }
      toolbar={
        <RichTextToolbar
          getEditor={getActiveEditor}
          onCommit={commitEditor}
          actionsRef={actionsRef}
        />
      }
      editable={
        <div className="space-y-2">
          <ul
            ref={listRef}
            className={`m-0 space-y-1.5 pl-5 text-sm leading-relaxed text-slate-100 ${
              ordered ? 'list-decimal' : 'list-disc'
            }`}
          >
            {safeItems.map((item, index) => (
              <li
                key={itemKeys[index]}
                onDragOver={(event) => {
                  if (draggingIndex === null || draggingIndex === index) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (dragOverIndex !== index) setDragOverIndex(index);
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                  if (dragOverIndex === index) setDragOverIndex(null);
                }}
                onDrop={(event) => {
                  if (draggingIndex === null || draggingIndex === index) return;
                  event.preventDefault();
                  moveItem(draggingIndex, index);
                  setDraggingIndex(null);
                  setDragOverIndex(null);
                }}
                className={`rounded-lg transition-[background-color,box-shadow,opacity] duration-150 ${
                  dragOverIndex === index
                    ? 'bg-accent-gold/10 ring-1 ring-accent-gold/60'
                    : draggingIndex === index
                      ? 'opacity-40'
                      : ''
                }`}
              >
                <div className="flex items-start gap-1.5 p-0.5">
                  {safeItems.length > 1 && (
                    <span
                      draggable
                      aria-hidden
                      title={`Drag list item ${index + 1} to reorder`}
                      onDragStart={(event) => {
                        setDraggingIndex(index);
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', String(index));
                      }}
                      onDragEnd={() => {
                        setDraggingIndex(null);
                        setDragOverIndex(null);
                      }}
                      className="mt-1 cursor-grab select-none text-slate-400 hover:text-white active:cursor-grabbing touch-manipulation"
                    >
                      <GripVertical size={12} />
                    </span>
                  )}
                  <RichTextEditable
                    value={item}
                    onChange={(html) => setItem(index, html)}
                    ariaLabel={`List item ${index + 1}`}
                    dataListIndex={index}
                    placeholder={index === 0 ? 'Write the first item…' : undefined}
                    onFormatShortcut={(command) => actionsRef.current?.applyCommand(command)}
                    onEnter={(event) => handleEnter(event, index)}
                    onBackspace={(event) => handleBackspace(event, index)}
                    className="min-w-0 flex-1 text-sm leading-relaxed text-slate-100"
                  />
                  {safeItems.length > 1 && (
                    <div className="mt-0.5 flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Move list item ${index + 1} up`}
                        title={`Move list item ${index + 1} up`}
                        disabled={index === 0}
                        onClick={() => moveItem(index, index - 1)}
                        className="inline-flex size-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ChevronUp size={11} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move list item ${index + 1} down`}
                        title={`Move list item ${index + 1} down`}
                        disabled={index === safeItems.length - 1}
                        onClick={() => moveItem(index, index + 1)}
                        className="inline-flex size-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>
                  )}
                  {confirmDelete && safeItems.length > 1 && stripTags(item).trim().length > 0 ? (
                    <ConfirmAction
                      label={`Remove list item ${index + 1}`}
                      message={`Delete list item ${index + 1}?`}
                      confirmLabel="Delete"
                      cancelLabel="Cancel"
                      danger
                      idleClassName="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
                      onConfirm={() => removeItem(index)}
                    >
                      <Trash2 size={11} />
                    </ConfirmAction>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remove list item ${index + 1}`}
                      title={
                        safeItems.length <= 1
                          ? 'A list needs at least one item'
                          : `Remove list item ${index + 1}`
                      }
                      disabled={safeItems.length <= 1}
                      onClick={() => removeItem(index)}
                      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => addItem()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Plus size={11} />
            <span>Add list item</span>
          </button>
        </div>
      }
      stats={
        <>
          <span>
            {stats.words} {stats.words === 1 ? 'word' : 'words'} · {stats.chars}{' '}
            {stats.chars === 1 ? 'char' : 'chars'}
          </span>
          <span>{raw ? 'Raw HTML, one item per line' : 'Visual editor'}</span>
        </>
      }
    />
  );
}
