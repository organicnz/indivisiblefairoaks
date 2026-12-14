'use client';

import type { ReactNode } from 'react';
import type { Block, CalloutTone } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { BlockKind } from '../block-definitions';

/**
 * The inline adapter's chrome, in one place.
 *
 * A card block (image, button, code, table) and a writing block (paragraph,
 * heading, quote, callout, list) present the same two things: the surface's
 * block-type menu and the editor body. The classes and the layout differ, so a
 * preset selects them; the markup does not. Without this, every inline adapter
 * repeated the wrapper and the menu, and a change to either reached only the
 * adapters somebody remembered to edit.
 */
export type InlineBlockFramePreset = 'card' | 'plain';

interface FramePreset {
  root: string;
  header?: string;
}

const FRAME_PRESETS: Record<InlineBlockFramePreset, FramePreset> = {
  card: { root: 'rounded-xl border border-border bg-surface-muted p-3' },
  plain: { root: 'space-y-1', header: 'flex flex-wrap items-center gap-2' },
};

export interface InlineBlockFrameProps {
  block: Block;
  onPick: (kind: BlockKind, tone: CalloutTone) => void;
  preset?: InlineBlockFramePreset;
  /** Controls that sit beside the menu, such as a heading level or a tone. */
  controls?: ReactNode;
  children: ReactNode;
}

export function InlineBlockFrame({
  block,
  onPick,
  preset = 'card',
  controls,
  children,
}: InlineBlockFrameProps) {
  const chrome = FRAME_PRESETS[preset];
  const menu = <BlockTypeMenu block={block} onPick={onPick} />;

  return (
    <div data-testid="inline-block-frame" data-preset={preset} className={chrome.root}>
      {chrome.header ? (
        <div className={chrome.header}>
          {menu}
          {controls}
        </div>
      ) : (
        menu
      )}
      {children}
    </div>
  );
}
