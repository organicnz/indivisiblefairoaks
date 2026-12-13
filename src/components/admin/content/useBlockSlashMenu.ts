'use client';

import { useCallback, useState } from 'react';
import { useBlockSurface } from '@/components/editor/blocks/block-surface-context';
import {
  type Block,
  type CalloutTone,
  convertsEmptySlashChoice,
  isTextualBlock,
  stripTags,
} from '@/lib/blocks';
import { type BlockKind, searchBlocks } from './block-definitions';
import type { BlockMutations } from './useBlockMutations';

/** A picked menu row: the block to make, and the tones it offers. */
export interface SlashChoice {
  kind: BlockKind;
  tones?: readonly { tone: CalloutTone }[];
}

export interface BlockSlashMenu {
  slash: { index: number; query: string; top: number; left: number } | null;
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  /** The filtered rows for the current query. */
  results: ReturnType<typeof searchBlocks>;
  /** Narrow the list as the operator types in the menu. */
  setQuery: (query: string) => void;
  openSlash: (index: number) => void;
  closeSlash: () => void;
  applySlashChoice: (choice: SlashChoice) => void;
}

export interface BlockSlashMenuOptions {
  /** The rendered block roots, used to place the menu under the block. */
  blockRefs: React.RefObject<Map<string, HTMLElement>>;
  liveBlocks: () => Block[];
  mutations: Pick<BlockMutations, 'makeBlock' | 'insertAt' | 'convert'>;
  pendingFocus: React.RefObject<string | null>;
}

/**
 * The `/` menu: where it opens, what it lists, and what picking a row does.
 *
 * Picking a row on an empty paragraph *converts* that line (typing "/quote"
 * means "make this a quote", not "insert a second quote below it"); picking a
 * row anywhere else inserts a new block after the current one. Both paths build
 * from the live document, so a conversion made inside the input debounce window
 * keeps the words on screen.
 */
export function useBlockSlashMenu({
  blockRefs,
  liveBlocks,
  mutations,
  pendingFocus,
}: BlockSlashMenuOptions): BlockSlashMenu {
  const surface = useBlockSurface();
  const [slash, setSlash] = useState<{
    index: number;
    query: string;
    top: number;
    left: number;
  } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const openSlash = useCallback(
    (index: number) => {
      const el = blockRefs.current.get(liveBlocks()[index]?.id ?? '');
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setSlash({
        index,
        query: '',
        top: rect.bottom + 6,
        left: Math.min(rect.left, window.innerWidth - 320),
      });
      setActiveIndex(0);
    },
    [blockRefs, liveBlocks]
  );

  const closeSlash = useCallback(() => setSlash(null), []);

  const setQuery = useCallback((query: string) => {
    setSlash((current) => (current ? { ...current, query } : current));
  }, []);

  const applySlashChoice = useCallback(
    (choice: SlashChoice) => {
      if (!slash) return;
      const tone = choice.tones?.[0]?.tone ?? 'info';
      const current = liveBlocks()[slash.index];
      // Typing "/quote" in an empty paragraph means "turn this line into a
      // quote", not "insert a second quote below it".
      if (
        current &&
        convertsEmptySlashChoice(current) &&
        isTextualBlock(current) &&
        stripTags(current.html).trim() === ''
      ) {
        mutations.convert(slash.index, choice.kind, tone);
      } else {
        const created = mutations.insertAt(slash.index + 1, mutations.makeBlock(choice.kind, tone));
        pendingFocus.current = created.id;
      }
      closeSlash();
    },
    [slash, liveBlocks, mutations, pendingFocus, closeSlash]
  );

  return {
    slash,
    activeIndex,
    setActiveIndex,
    results: slash ? searchBlocks(slash.query, surface.blockTypes) : [],
    setQuery,
    openSlash,
    closeSlash,
    applySlashChoice,
  };
}
