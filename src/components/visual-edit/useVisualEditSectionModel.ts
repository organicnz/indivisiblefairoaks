'use client';

import { useCallback, useEffect } from 'react';
import type { Block } from '@/lib/blocks';
import { VISUAL_EDIT_EVENTS } from '@/lib/visual-edit-events';
import { highlightPageSection } from '@/lib/visual-edit-mode';
import { buildVisualSections, publishSections, type VisualSection } from '@/lib/visual-sections';
import type { VisualSectionOverlayItem } from '@/types/unified';

export interface VisualEditSectionPairingScope {
  enabled: boolean;
  isAdmin: boolean;
  rootRef: { current: HTMLElement | null };
  blocksRef: { current: Block[] };
  pathname: string;
  activeRegionId: string | null;
  documentLoadStateRef: { current: 'idle' | 'loading' | 'ready' | 'degraded' };
  findRoot: () => HTMLElement | null;
  isWaitingForRegion: () => boolean;
  reload: () => void;
  sections: VisualSection[];
  setSections: (sections: VisualSection[]) => void;
  blocks: Block[];
  enabledSectionKeys: Set<string>;
  setEnabledSectionKeys: (next: Set<string> | ((previous: Set<string>) => Set<string>)) => void;
}

/** Pair blocks with rendered elements and publish the section list to the header. */
export function useVisualEditSectionPairing(scope: VisualEditSectionPairingScope) {
  const {
    sections,
    setSections,
    blocks,
    enabledSectionKeys,
    setEnabledSectionKeys,
    enabled,
    isAdmin,
    rootRef,
    blocksRef,
    pathname,
    activeRegionId,
    documentLoadStateRef,
    findRoot,
    isWaitingForRegion,
    reload,
  } = scope;

  const publish = useCallback(
    (next: VisualSection[], enabledKeys: ReadonlySet<string>) => {
      window.dispatchEvent(
        new CustomEvent(VISUAL_EDIT_EVENTS.sectionsPublished, {
          detail: {
            sections: publishSections(next, enabledKeys),
            pathname,
            regionId: activeRegionId,
          },
        })
      );
    },
    [activeRegionId, pathname]
  );

  const refreshSections = useCallback(
    (nextBlocks?: Block[]) => {
      const cached = rootRef.current;
      const root = cached?.isConnected ? cached : findRoot();
      if (root && root !== cached) rootRef.current = root;
      if (!root) {
        setSections([]);
        publish([], new Set());
        return;
      }
      const built = buildVisualSections(nextBlocks ?? blocksRef.current, Array.from(root.children));
      setSections(built);
      setEnabledSectionKeys((previous) => {
        const next = new Set(previous);
        for (const section of built) next.add(section.key);
        return next;
      });
    },
    [blocksRef, findRoot, publish, rootRef]
  );

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    const main = document.querySelector<HTMLElement>('main');
    if (!main) return;
    let lastRoot = rootRef.current;
    let frame = 0;
    const syncRoot = () => {
      frame = 0;
      const root = findRoot();
      if (root === lastRoot) return;
      lastRoot = root;
      rootRef.current = root;
      if (documentLoadStateRef.current === 'ready') refreshSections();
      else if (isWaitingForRegion()) reload();
    };
    const observer = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(syncRoot);
    });
    observer.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [
    documentLoadStateRef,
    enabled,
    findRoot,
    isAdmin,
    isWaitingForRegion,
    refreshSections,
    reload,
    rootRef,
  ]);

  useEffect(() => {
    if (!enabled || !isAdmin) {
      setSections([]);
      setEnabledSectionKeys(new Set());
      return;
    }
    rootRef.current = findRoot();
  }, [enabled, findRoot, isAdmin, rootRef, setEnabledSectionKeys, setSections]);

  useEffect(() => {
    if (enabled && isAdmin) refreshSections(blocks);
  }, [blocks, enabled, isAdmin, refreshSections]);

  useEffect(() => {
    if (enabled && isAdmin) publish(sections, enabledSectionKeys);
  }, [enabled, enabledSectionKeys, isAdmin, publish, sections]);

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    const onResize = () => refreshSections();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [enabled, isAdmin, refreshSections]);

  return {
    sections,
    enabledSectionKeys,
    setEnabledSectionKeys,
    refreshSections,
    publishSectionsToHeader: publish,
  };
}

export function useVisualEditSectionOverlays(scope: {
  enabled: boolean;
  isAdmin: boolean;
  sections: VisualSection[];
  enabledSectionKeys: Set<string>;
  locate: (blockIndex: number) => HTMLElement | null;
  onRevealSelect: (blockIndex: number) => void;
  setEnabledSectionKeys: (next: Set<string> | ((previous: Set<string>) => Set<string>)) => void;
  sectionOverlays: VisualSectionOverlayItem[];
  setSectionOverlays: (items: VisualSectionOverlayItem[]) => void;
}) {
  const {
    enabled,
    isAdmin,
    sections,
    enabledSectionKeys,
    locate,
    onRevealSelect,
    sectionOverlays,
    setSectionOverlays,
  } = scope;
  const { setEnabledSectionKeys } = scope;

  const updateOverlays = useCallback(() => {
    if (!enabled || !isAdmin) {
      setSectionOverlays([]);
      return;
    }
    const items: VisualSectionOverlayItem[] = [];
    for (const section of sections) {
      if (!enabledSectionKeys.has(section.key) || section.domIndex === null) continue;
      const element = locate(section.blockIndex);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      if (rect.bottom < -200 || rect.top > window.innerHeight + 200) continue;
      items.push({
        domIndex: section.domIndex,
        label: section.label,
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        right: rect.right,
        blockIndex: section.blockIndex,
        blockType: section.blockType,
      });
    }
    setSectionOverlays(items);
  }, [enabled, enabledSectionKeys, isAdmin, locate, sections]);

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    updateOverlays();
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateOverlays);
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(schedule);
      observer.observe(document.querySelector('[data-visual-edit-root]') ?? document.body);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer?.disconnect();
    };
  }, [enabled, isAdmin, updateOverlays]);

  const jumpTo = useCallback(
    (blockIndex: number) => {
      const element = locate(blockIndex);
      if (!element) return;
      onRevealSelect(blockIndex);
      highlightPageSection(element);
    },
    [locate, onRevealSelect]
  );
  const revealBlock = useCallback(
    (blockIndex: number) => {
      const element = locate(blockIndex);
      if (element) highlightPageSection(element);
    },
    [locate]
  );
  const toggleSectionFrame = useCallback(
    (blockIndex: number) => {
      const section = sections.find((item) => item.blockIndex === blockIndex);
      if (!section) return;
      setEnabledSectionKeys((previous) => {
        const next = new Set(previous);
        if (next.has(section.key)) next.delete(section.key);
        else next.add(section.key);
        return next;
      });
    },
    [sections, setEnabledSectionKeys]
  );

  return { sectionOverlays, updateOverlays, jumpTo, revealBlock, toggleSectionFrame };
}
