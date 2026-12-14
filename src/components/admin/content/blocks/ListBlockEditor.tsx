'use client';

import { Editor, type EditorInlineRegionApi } from '@/components/editor';
import { RichTextCanvas } from '@/components/editor/blocks/rich-text';
import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import { InlineToolbar } from '../InlineToolbar';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * A list is one block with several contentEditables.
 *
 * The shared `RichTextCanvas` owns the frame and toolbar strip. This adapter
 * supplies the document region, the compact link popover and the list items.
 * The toolbar applies to whichever item holds the selection.
 */
export function ListBlockEditor({
  block,
  index,
  registerRef,
  onKeyDown,
  onPaste,
  onUpdate,
  registerRegion,
  onOpenLinkEditor,
  onCloseLinkEditor,
  onApplyLink,
  onRemoveLink,
  linkEditorOpen,
  linkEditorHref,
  linkNotice,
  onDismissLinkNotice,
  onPickBlock,
}: InlineBlockEditorProps) {
  if (block.type !== 'bulletList' && block.type !== 'orderedList') return null;

  const ListTag = block.type === 'orderedList' ? 'ol' : 'ul';
  const renderListRegion = (region: EditorInlineRegionApi) => (
    <div className="space-y-1">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <RichTextCanvas
        surface="inline"
        rootProps={region.getRegionProps()}
        toolbar={
          <InlineToolbar
            onApply={region.apply}
            onOpenLinkEditor={onOpenLinkEditor}
            onCloseLinkEditor={onCloseLinkEditor}
            onApplyLink={onApplyLink}
            onRemoveLink={onRemoveLink}
            linkEditorOpen={linkEditorOpen}
            linkEditorHref={linkEditorHref}
            linkNotice={linkNotice}
          />
        }
        editable={
          <ListTag className="cw-editor-canvas cw-list" ref={registerRef(block.id) as never}>
            {/* An index is a list item's identity. These <li> hold no React state —
                the DOM is the source of truth for their content by design. */}
            {block.items.map((_item, itemIndex) => (
              <li
                /* biome-ignore lint/suspicious/noArrayIndexKey: no React state on these items */
                key={`${block.id}-${itemIndex}`}
                {...region.getEditableProps()}
                onInput={(e) => {
                  const items = [...block.items];
                  items[itemIndex] = e.currentTarget.innerHTML;
                  // Keyed by item, so a burst of typing inside one bullet is one
                  // undo step and moving to the next bullet starts a new one.
                  onUpdate(
                    block.id,
                    { items } as Partial<Block>,
                    `type:item:${block.id}:${itemIndex}`
                  );
                }}
                onKeyDown={(e) => onKeyDown(e, block, index, itemIndex)}
                onPaste={(e) => onPaste(e, block, index, itemIndex)}
                onFocus={onDismissLinkNotice}
                className="min-h-[1.5rem] rounded px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            ))}
          </ListTag>
        }
      />
    </div>
  );

  return <Editor.InlineRegion ref={registerRegion}>{renderListRegion}</Editor.InlineRegion>;
}
