'use client';

import { useEffect } from 'react';
import { formatShortcutCommand } from '@/components/editor/inline-shortcuts';
import { countEditorialWords } from '@/lib/editorial-metrics';
import {
  type CanvasInteractionScope,
  handleCanvasClick,
  handleContextMenu,
} from './visual-edit-canvas-click';
import { closeInlineEditElement } from './visual-edit-overlay-helpers';

export type { CanvasInteractionScope };

export function useVisualEditCanvasInteractions(scope: CanvasInteractionScope): void {
  useVisualEditCanvasPointerHandlers(scope);
  useVisualEditInlineSessionHandlers(scope);
}

function useVisualEditCanvasPointerHandlers(scope: CanvasInteractionScope): void {
  const {
    enabled,
    isAdmin,
    isComposerWorkspace,
    inlineSession,
    imageSession,
    inlineSessionRef,
    imageSessionRef,
    setInlineSession,
    setImageSession,
    setInlineCounts,
    sectionsRef,
    blocksRef,
    activeBlockIndex,
    locate,
    composerOpen,
    openVisualComposer,
    setActiveBlockIndex,
    closeContextMenu,
    openContextMenu,
    documentReadRefusal,
    describeUnsaveableDocument,
    commitInlineEdit,
    cancelInlineEdit,
    restoreImageSession,
    applyInlineCommand,
    openLinkModal,
  } = scope;
  useEffect(() => {
    if (!enabled || !isAdmin) {
      if (inlineSessionRef.current) {
        const { element, initialHtml } = inlineSessionRef.current;
        closeInlineEditElement(element);
        element.innerHTML = initialHtml;
        setInlineSession(null);
      }
      if (imageSessionRef.current) {
        restoreImageSession(imageSessionRef.current);
        imageSessionRef.current = null;
        setImageSession(null);
      }
      document.body.removeAttribute('data-editorial-mode');
      return;
    }

    document.body.setAttribute('data-editorial-mode', 'active');
    const onClick = (event: MouseEvent) =>
      handleCanvasClick(
        {
          enabled,
          isAdmin,
          isComposerWorkspace,
          inlineSession,
          imageSession,
          inlineSessionRef,
          imageSessionRef,
          setInlineSession,
          setImageSession,
          setInlineCounts,
          sectionsRef,
          blocksRef,
          activeBlockIndex,
          locate,
          composerOpen,
          openVisualComposer,
          setActiveBlockIndex,
          closeContextMenu,
          openContextMenu,
          documentReadRefusal,
          describeUnsaveableDocument,
          commitInlineEdit,
          cancelInlineEdit,
          restoreImageSession,
          applyInlineCommand,
          openLinkModal,
        },
        event
      );
    const onContextMenu = (event: MouseEvent) =>
      handleContextMenu(
        {
          enabled,
          isAdmin,
          isComposerWorkspace,
          inlineSession,
          imageSession,
          inlineSessionRef,
          imageSessionRef,
          setInlineSession,
          setImageSession,
          setInlineCounts,
          sectionsRef,
          blocksRef,
          activeBlockIndex,
          locate,
          composerOpen,
          openVisualComposer,
          setActiveBlockIndex,
          closeContextMenu,
          openContextMenu,
          documentReadRefusal,
          describeUnsaveableDocument,
          commitInlineEdit,
          cancelInlineEdit,
          restoreImageSession,
          applyInlineCommand,
          openLinkModal,
        },
        event
      );
    window.addEventListener('click', onClick, { capture: true });
    window.addEventListener('contextmenu', onContextMenu, { capture: true });
    return () => {
      window.removeEventListener('click', onClick, { capture: true });
      window.removeEventListener('contextmenu', onContextMenu, { capture: true });
      document.body.removeAttribute('data-editorial-mode');
    };
  }, [
    enabled,
    isAdmin,
    isComposerWorkspace,
    inlineSession,
    imageSession,
    inlineSessionRef,
    imageSessionRef,
    setInlineSession,
    setImageSession,
    setInlineCounts,
    sectionsRef,
    blocksRef,
    activeBlockIndex,
    locate,
    composerOpen,
    openVisualComposer,
    setActiveBlockIndex,
    closeContextMenu,
    openContextMenu,
    documentReadRefusal,
    describeUnsaveableDocument,
    commitInlineEdit,
    cancelInlineEdit,
    restoreImageSession,
    applyInlineCommand,
    openLinkModal,
  ]);
}

function useVisualEditInlineSessionHandlers(scope: CanvasInteractionScope): void {
  const {
    inlineSession,
    imageSession,
    inlineSessionRef,
    imageSessionRef,
    setInlineSession,
    setImageSession,
    setInlineCounts,
    commitInlineEdit,
    cancelInlineEdit,
    restoreImageSession,
    applyInlineCommand,
    openLinkModal,
  } = scope;
  useEffect(() => {
    if (!inlineSession && !imageSession) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (inlineSession) {
        const command = formatShortcutCommand(event);
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelInlineEdit(inlineSession);
        } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          commitInlineEdit(inlineSession);
        } else if (command) {
          event.preventDefault();
          if (command === 'link') openLinkModal({ url: '' });
          else applyInlineCommand(command);
        }
      } else if (imageSession && event.key === 'Escape') {
        event.preventDefault();
        restoreImageSession(imageSession);
        imageSessionRef.current = null;
        setImageSession(null);
      }
    };

    const onInput = () => {
      if (!inlineSession) return;
      const text = inlineSession.element.textContent || '';
      setInlineCounts({
        chars: text.length,
        words: countEditorialWords(text),
      });
    };

    const updatePosition = () => {
      if (inlineSession) {
        if (!inlineSession.element.isConnected) {
          inlineSessionRef.current = null;
          setInlineSession(null);
          return;
        }
        const rect = inlineSession.element.getBoundingClientRect();
        setInlineSession((previous) =>
          previous
            ? {
                ...previous,
                top: Math.max(12, rect.top - 46),
                left: Math.max(12, Math.min(window.innerWidth - 500, rect.left)),
              }
            : null
        );
      }
      if (imageSession && !imageSession.element.isConnected) {
        imageSessionRef.current = null;
        setImageSession(null);
      }
    };

    const targetElement = inlineSession?.element;
    targetElement?.addEventListener('input', onInput);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', updatePosition, { passive: true });
    window.addEventListener('resize', updatePosition, { passive: true });
    return () => {
      targetElement?.removeEventListener('input', onInput);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', updatePosition);
      window.removeEventListener('resize', updatePosition);
    };
  }, [
    inlineSession,
    imageSession,
    inlineSessionRef,
    imageSessionRef,
    setInlineSession,
    setImageSession,
    setInlineCounts,
    cancelInlineEdit,
    commitInlineEdit,
    restoreImageSession,
    applyInlineCommand,
    openLinkModal,
  ]);
}
