'use client';

import type { ClipboardEvent, FormEvent, HTMLAttributes, KeyboardEvent } from 'react';
import { Editor, type EditorInlineRegionApi } from '@/components/editor';
import { CalloutToneField } from '@/components/editor/blocks/fields';
import { RichTextCanvas } from '@/components/editor/blocks/rich-text';
import { type HeadingLevel, INSERTABLE_HEADING_LEVELS } from '@/lib/blocks';
import { InlineToolbar } from '../InlineToolbar';
import { InlineBlockFrame } from './BlockFrame';
import type { InlineBlockEditorProps } from './editor-props';

const HEADING_LEVEL_NAMES: Record<number, string> = {
  2: 'Section (H2)',
  3: 'Subhead (H3)',
  4: 'Minor (H4)',
  5: 'Small (H5)',
  6: 'Smallest (H6)',
};

const INLINE_CLASS =
  'min-h-[1.75rem] w-full rounded-lg px-3 py-2 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/**
 * Paragraph, heading, quote and callout share one inline surface.
 *
 * They differ in root element and one control, not in editing: all four store
 * inline HTML and use the same toolbar, link popover, caret handling and undo
 * intent. The shared `RichTextCanvas` owns the frame and chrome; this adapter
 * supplies the block document's region and compact link popover.
 */
export function TextBlockEditor({
  block,
  index,
  registerRef,
  onInput,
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
  if (
    block.type !== 'paragraph' &&
    block.type !== 'heading' &&
    block.type !== 'quote' &&
    block.type !== 'callout'
  ) {
    return null;
  }

  const renderTextualRegion = (region: EditorInlineRegionApi) => {
    const editableProps = {
      ...region.getEditableProps(),
      ref: registerRef(block.id),
      spellCheck: true,
      className: INLINE_CLASS,
      onInput: (e: FormEvent<HTMLElement>) => onInput(e, block),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => onKeyDown(e, block, index),
      onPaste: (e: ClipboardEvent<HTMLElement>) => onPaste(e, block, index),
      onFocus: onDismissLinkNotice,
    };

    const editable =
      block.type === 'paragraph' ? (
        <div className="cw-editor-canvas">
          <p {...editableProps} />
        </div>
      ) : block.type === 'heading' ? (
        <div className="cw-editor-canvas">
          <HeadingTag level={block.level} {...editableProps} />
        </div>
      ) : block.type === 'quote' ? (
        <blockquote className="cw-quote cw-editor-canvas">
          <p {...editableProps} />
        </blockquote>
      ) : (
        <div className={`cw-callout cw-callout--${block.tone} cw-editor-canvas`}>
          <p {...editableProps} />
        </div>
      );

    return (
      <InlineBlockFrame
        preset="plain"
        block={block}
        onPick={onPickBlock}
        controls={
          <>
            {block.type === 'heading' && (
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                Level
                <select
                  value={String(block.level)}
                  onChange={(e) =>
                    onUpdate(block.id, {
                      level: Number(e.target.value) as HeadingLevel,
                    } as Partial<typeof block>)
                  }
                  className="rounded-lg border border-border bg-surface-card px-2 py-1 text-xs focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {/* A legacy H5/H6 stays selectable even though new blocks stop
                    at H4; hiding its current level would make the control lie
                    about the block it is editing. */}
                  {[
                    ...INSERTABLE_HEADING_LEVELS,
                    ...(INSERTABLE_HEADING_LEVELS.includes(block.level) ? [] : [block.level]),
                  ]
                    .sort((a, b) => a - b)
                    .map((level) => (
                      <option key={level} value={String(level)}>
                        {HEADING_LEVEL_NAMES[level]}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {block.type === 'callout' && (
              <CalloutToneField
                surface="inline"
                tone={block.tone}
                onChange={(tone) =>
                  onUpdate(block.id, { tone } as Partial<typeof block>, `type:tone:${block.id}`)
                }
              />
            )}
          </>
        }
      >
        <RichTextCanvas
          surface="inline"
          rootProps={region.getRegionProps()}
          toolbar={
            <InlineToolbar
              selectionFormat={region.format}
              onApply={region.apply}
              onEmojiSelect={region.insertText}
              onOpenLinkEditor={onOpenLinkEditor}
              onCloseLinkEditor={onCloseLinkEditor}
              onApplyLink={onApplyLink}
              onRemoveLink={onRemoveLink}
              linkEditorOpen={linkEditorOpen}
              linkEditorHref={linkEditorHref}
              linkNotice={linkNotice}
            />
          }
          editable={editable}
        />
      </InlineBlockFrame>
    );
  };

  return <Editor.InlineRegion ref={registerRegion}>{renderTextualRegion}</Editor.InlineRegion>;
}

/** `h2`/`h3`/`h4` chosen from the level, so the markup matches the model. */
function HeadingTag({ level, ...rest }: { level: HeadingLevel } & HTMLAttributes<HTMLElement>) {
  if (level === 2) return <h2 {...rest} />;
  if (level === 3) return <h3 {...rest} />;
  if (level === 4) return <h4 {...rest} />;
  if (level === 5) return <h5 {...rest} />;
  return <h6 {...rest} />;
}
