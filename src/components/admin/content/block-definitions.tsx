'use client';

import { AlertTriangle, Info, type LucideIcon, Megaphone } from 'lucide-react';
import { BLOCK_ICONS } from '@/components/editor/blocks/block-icons';
import {
  blockDefinitionView,
  CALLOUT_TONE_LABELS,
  INSERTABLE_BLOCK_TYPES,
  type InsertableBlockType,
} from '@/lib/blocks';
import type { CalloutTone, HeadingLevel } from '@/lib/blocks/types';

export type BlockKind = InsertableBlockType;

const TONE_ICONS: Record<CalloutTone, LucideIcon> = {
  info: Info,
  action: Megaphone,
  warning: AlertTriangle,
};

export interface BlockDefinition {
  kind: BlockKind;
  label: string;
  hint: string;
  icon: LucideIcon;
  keywords: readonly string[];
  /** Only callouts carry a variant selector. */
  tones?: readonly { tone: CalloutTone; label: string; icon: LucideIcon }[];
  levels?: readonly HeadingLevel[];
}

/**
 * The insert menu's contents, derived from the shared block definitions.
 *
 * There is deliberately no "embed", "video" or "divider-with-HTML" entry:
 * `<iframe>` is stripped by `sanitizeWPContent`, so such a button would produce
 * a block that vanishes on publish. The core registry owns the block list; this
 * file owns only the menu labels, while `block-icons.ts` owns the icons.
 *
 * This is the full inventory a surface starts from. A document narrows it
 * through `blockEntriesFor(surface.blockTypes)`; nothing here is per-surface.
 */
export const BLOCK_DEFINITIONS: readonly BlockDefinition[] = INSERTABLE_BLOCK_TYPES.map((kind) => {
  const definition = blockDefinitionView(kind);
  return {
    kind,
    label: definition.label,
    hint: definition.hint,
    icon: BLOCK_ICONS[kind],
    keywords: definition.keywords,
    ...(definition.calloutTones
      ? {
          tones: definition.calloutTones.map((tone) => ({
            tone,
            label: CALLOUT_TONE_LABELS[tone],
            icon: TONE_ICONS[tone],
          })),
        }
      : {}),
    ...(definition.headingLevels
      ? { levels: definition.headingLevels as readonly HeadingLevel[] }
      : {}),
  };
});

const BY_KIND = new Map<BlockKind, BlockDefinition>(
  BLOCK_DEFINITIONS.map((definition) => [definition.kind, definition])
);

export function definitionFor(kind: string): BlockDefinition {
  return BY_KIND.get(kind as BlockKind) ?? BLOCK_DEFINITIONS[0];
}

/**
 * The menu entries a surface offers, in the surface's order.
 *
 * The block model comes from the registry; only the selected subset and its
 * order come from the surface. A type the registry does not know is dropped
 * rather than rendered as a blank row: the type contract makes that
 * unreachable, and a fallback entry with no icon would be a worse failure.
 */
export function blockEntriesFor(blockTypes: readonly InsertableBlockType[]): BlockDefinition[] {
  const entries: BlockDefinition[] = [];
  for (const kind of blockTypes) {
    const entry = BY_KIND.get(kind);
    if (entry) entries.push(entry);
  }
  return entries;
}

/**
 * Rank slash-menu results. An exact label match wins, then a label prefix, then
 * keywords, so typing "ta" surfaces Table above "A single prominent link".
 * Anything that does not match at all is excluded rather than dimmed — a menu
 * full of non-matches reads as broken.
 */
export function searchBlocks(
  query: string,
  blockTypes: readonly InsertableBlockType[] = INSERTABLE_BLOCK_TYPES
): BlockDefinition[] {
  const candidates = blockEntriesFor(blockTypes);
  const q = query.trim().toLowerCase();
  if (!q) return candidates;

  const scored: Array<{ def: BlockDefinition; score: number }> = [];
  for (const def of candidates) {
    const label = def.label.toLowerCase();
    let score = 0;
    if (label === q) score = 100;
    else if (label.startsWith(q)) score = 80;
    else if (def.keywords.some((k) => k === q)) score = 60;
    else if (label.includes(q)) score = 40;
    else if (def.keywords.some((k) => k.startsWith(q))) score = 30;
    else if (def.keywords.some((k) => k.includes(q))) score = 10;
    if (score > 0) scored.push({ def, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.def);
}
