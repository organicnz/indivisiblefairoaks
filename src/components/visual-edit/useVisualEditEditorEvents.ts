'use client';

import { useEffect } from 'react';
import type { Block, CalloutTone, HeadingLevel, LeafBlockType } from '@/lib/blocks';
import { VISUAL_EDIT_EVENTS } from '@/lib/visual-edit-events';
import type {
  AddBlockDetail,
  ConvertSectionDetail,
  DeleteSectionDetail,
  DuplicateSectionDetail,
  FocusSectionDetail,
  MoveSectionDetail,
  ToggleSectionDetail,
} from '@/types/unified';

export interface VisualEditEditorEventsScope {
  enabled: boolean;
  isAdmin: boolean;
  sections: { key: string; blockIndex: number }[];
  setEnabledSectionKeys: (next: Set<string> | ((previous: Set<string>) => Set<string>)) => void;
  selectRegion: (regionId: string | null) => void;
  jumpTo: (blockIndex: number) => void;
  handleOpenEditSection: (blockIndex: number) => void;
  handleAddNewSection: (type: Block['type'], insertAfter?: number) => void;
  handleMoveSection: (blockIndex: number, direction: 'up' | 'down') => void;
  handleDuplicateSection: (blockIndex: number) => void;
  handleDeleteSection: (blockIndex: number) => void;
  handleConvertSection: (
    blockIndex: number,
    type: LeafBlockType,
    options?: { headingLevel?: HeadingLevel; calloutTone?: CalloutTone }
  ) => Promise<void> | void;
  handleOpenRevisions: () => void;
  openPageSettings: () => void;
  openMediaLibrary: (target: 'section') => void;
  openCrmWithTab: (tab?: 'constituents' | 'events' | 'news' | 'links') => void;
  setIsDiagnosticsModalOpen: (open: boolean) => void;
}

/** Listen for the navbar's editorial commands and route them to local handlers. */
export function useVisualEditEditorEvents(scope: VisualEditEditorEventsScope): void {
  const {
    enabled,
    isAdmin,
    sections,
    setEnabledSectionKeys,
    selectRegion,
    jumpTo,
    handleOpenEditSection,
    handleAddNewSection,
    handleMoveSection,
    handleDuplicateSection,
    handleDeleteSection,
    handleConvertSection,
    handleOpenRevisions,
    openPageSettings,
    openMediaLibrary,
    openCrmWithTab,
    setIsDiagnosticsModalOpen,
  } = scope;

  useEffect(() => {
    if (!enabled || !isAdmin) return;

    const focusSection = (event: Event) => {
      const detail = (event as CustomEvent<FocusSectionDetail>).detail;
      if (detail?.blockIndex === undefined) return;
      jumpTo(detail.blockIndex);
      if (detail.openEdit) handleOpenEditSection(detail.blockIndex);
    };
    const toggleSection = (event: Event) => {
      const detail = (event as CustomEvent<ToggleSectionDetail>).detail;
      if (!detail) return;
      if (detail.all !== undefined) {
        setEnabledSectionKeys(
          detail.all ? new Set(sections.map((section) => section.key)) : new Set()
        );
        return;
      }
      const section = sections.find((item) => item.blockIndex === detail.blockIndex);
      if (!section) return;
      const active = detail.enabled !== false;
      setEnabledSectionKeys((previous) => {
        const next = new Set(previous);
        if (active) next.add(section.key);
        else next.delete(section.key);
        return next;
      });
    };
    const moveSection = (event: Event) => {
      const detail = (event as CustomEvent<MoveSectionDetail>).detail;
      if (detail?.blockIndex === undefined || !detail.direction) return;
      handleMoveSection(detail.blockIndex, detail.direction);
    };
    const addBlockAt = (event: Event) => {
      const detail = (event as CustomEvent<AddBlockDetail>).detail;
      handleAddNewSection(detail?.type ?? 'paragraph', detail?.insertAfterBlockIndex);
    };
    const addBlock = () => handleAddNewSection('paragraph');
    const duplicate = (event: Event) => {
      const detail = (event as CustomEvent<DuplicateSectionDetail>).detail;
      if (detail?.blockIndex !== undefined) handleDuplicateSection(detail.blockIndex);
    };
    const remove = (event: Event) => {
      const detail = (event as CustomEvent<DeleteSectionDetail>).detail;
      if (detail?.blockIndex !== undefined) handleDeleteSection(detail.blockIndex);
    };
    const convert = (event: Event) => {
      const detail = (event as CustomEvent<ConvertSectionDetail>).detail;
      if (detail?.blockIndex === undefined || !detail.type || detail.type === 'row') return;
      handleConvertSection(detail.blockIndex, detail.type, {
        headingLevel: detail.headingLevel,
        calloutTone: detail.calloutTone,
      });
    };
    const openMedia = () => openMediaLibrary('section');
    const openCrm = (event?: Event) => {
      const detail = (event as CustomEvent<{ tab?: 'constituents' | 'events' | 'news' | 'links' }>)
        ?.detail;
      openCrmWithTab(detail?.tab);
    };
    const openDiagnostics = () => setIsDiagnosticsModalOpen(true);
    const select = (event: Event) => {
      const detail = (event as CustomEvent<{ regionId?: string | null }>).detail;
      selectRegion(typeof detail?.regionId === 'string' ? detail.regionId : null);
    };

    const listeners: [string, (event: Event) => void][] = [
      [VISUAL_EDIT_EVENTS.focusSection, focusSection],
      [VISUAL_EDIT_EVENTS.toggleSection, toggleSection],
      [VISUAL_EDIT_EVENTS.moveSection, moveSection],
      [VISUAL_EDIT_EVENTS.addBlockAt, addBlockAt],
      [VISUAL_EDIT_EVENTS.addBlock, addBlock],
      [VISUAL_EDIT_EVENTS.duplicateSection, duplicate],
      [VISUAL_EDIT_EVENTS.deleteSection, remove],
      [VISUAL_EDIT_EVENTS.convertSection, convert],
      [VISUAL_EDIT_EVENTS.openMediaLibrary, openMedia],
      [VISUAL_EDIT_EVENTS.openRevisions, handleOpenRevisions],
      [VISUAL_EDIT_EVENTS.openSettings, openPageSettings],
      [VISUAL_EDIT_EVENTS.openCRM, openCrm],
      [VISUAL_EDIT_EVENTS.openDiagnostics, openDiagnostics],
      [VISUAL_EDIT_EVENTS.selectRegion, select],
    ];
    for (const [name, listener] of listeners) window.addEventListener(name, listener);
    return () => {
      for (const [name, listener] of listeners) window.removeEventListener(name, listener);
    };
  }, [
    enabled,
    isAdmin,
    sections,
    setEnabledSectionKeys,
    selectRegion,
    jumpTo,
    handleOpenEditSection,
    handleAddNewSection,
    handleMoveSection,
    handleDuplicateSection,
    handleDeleteSection,
    handleConvertSection,
    handleOpenRevisions,
    openPageSettings,
    openMediaLibrary,
    openCrmWithTab,
    setIsDiagnosticsModalOpen,
  ]);
}
