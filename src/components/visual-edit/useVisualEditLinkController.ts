'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  type LinkEntryConfirmResult,
  type LinkEntryTarget,
  useLinkEntryDialog,
} from '@/components/editor';
import { focusEditorFallback } from '@/components/ui/focusable';
import { ROUTES } from '@/config/routes';
import { cancelVisualEditLink, confirmVisualEditLink } from './visual-edit-link-actions';
import type { ImageEditSession, InlineEditSession, LinkModalRequest } from './visual-edit-types';

interface InlineRegion {
  captureRange: () => Range | null;
  restoreRange: (range: Range | null) => boolean;
}

export interface VisualEditLinkControllerScope {
  inline: {
    inlineSessionRef: { current: InlineEditSession | null };
    inlineRegion: InlineRegion;
  };
  editing: {
    commitInlineEdit: (session: InlineEditSession) => Promise<void> | void;
  };
}

/**
 * The link dialog's captured selection and dispatch.
 *
 * The shared controller owns the URL draft and refusal state. This unit owns
 * only the DOM context that must survive focus moving into the dialog, and the
 * one decision of where a confirmed link is written. Keeping it out of the
 * overlay means the surface dispatches a link through the same unit that
 * captured the range.
 */
export function useVisualEditLinkController(scope: VisualEditLinkControllerScope) {
  const { inlineSessionRef, inlineRegion } = scope.inline;
  const { commitInlineEdit } = scope.editing;

  const linkRangeRef = useRef<Range | null>(null);
  const linkAnchorElementRef = useRef<HTMLElement | null>(null);
  const slashRangeRef = useRef<Range | null>(null);
  const linkDialogWasOpenRef = useRef(false);
  const [isSlashMenuOpen, setIsSlashMenuOpen] = useState(false);

  const restoreCapturedLinkRange = useCallback(
    () => inlineRegion.restoreRange(linkRangeRef.current),
    [inlineRegion]
  );

  const focusInlineEditorOrFallback = useCallback(() => {
    const editor = inlineSessionRef.current?.element;
    if (editor?.isConnected) {
      editor.focus({ preventScroll: true });
      return;
    }
    focusEditorFallback();
  }, [inlineSessionRef]);

  const clearLinkCapture = useCallback(() => {
    linkRangeRef.current = null;
    linkAnchorElementRef.current = null;
  }, []);

  const linkActionContext = {
    linkRangeRef,
    linkAnchorElementRef,
    inlineSessionRef,
    restoreCapturedLinkRange,
    focusInlineEditorOrFallback,
    clearLinkCapture,
    commitInlineEdit,
  };
  const linkEntry = useLinkEntryDialog<LinkModalRequest>({
    onConfirm: (target, request) => confirmVisualEditLink(target, request, linkActionContext),
    onCancel: (request) => cancelVisualEditLink(request, linkActionContext),
  });

  useEffect(() => {
    const wasOpen = linkDialogWasOpenRef.current;
    linkDialogWasOpenRef.current = linkEntry.isOpen;
    if (!wasOpen || linkEntry.isOpen) return;
    let innerTimer: number | undefined;
    const timer = window.setTimeout(() => {
      innerTimer = window.setTimeout(() => focusInlineEditorOrFallback(), 0);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (innerTimer !== undefined) window.clearTimeout(innerTimer);
    };
  }, [linkEntry.isOpen, focusInlineEditorOrFallback]);

  const openLinkModal = useCallback(
    (state: LinkModalRequest) => {
      linkRangeRef.current = state.editAnchor ? null : inlineRegion.captureRange();
      linkAnchorElementRef.current = state.editAnchor
        ? (inlineSessionRef.current?.element ?? null)
        : null;
      linkEntry.open(state, { href: state.url });
    },
    [inlineRegion, inlineSessionRef, linkEntry]
  );

  const runWithSlashSelection = useCallback(
    (run: () => void) => {
      const restored = inlineRegion.restoreRange(slashRangeRef.current);
      slashRangeRef.current = null;
      if (!restored) {
        focusInlineEditorOrFallback();
        toast.error('The selected text is no longer editable. Select it again and retry.');
        return;
      }
      run();
    },
    [focusInlineEditorOrFallback, inlineRegion]
  );

  const toggleSlashMenu = useCallback(() => {
    if (isSlashMenuOpen) {
      slashRangeRef.current = null;
      setIsSlashMenuOpen(false);
      return;
    }
    slashRangeRef.current = inlineRegion.captureRange();
    setIsSlashMenuOpen(true);
  }, [inlineRegion, isSlashMenuOpen]);

  const quickLinkRoutes = useMemo(() => ['/donate', ...ROUTES.map((route) => route.href)], []);

  return {
    linkRangeRef,
    linkAnchorElementRef,
    slashRangeRef,
    linkEntry,
    isSlashMenuOpen,
    setIsSlashMenuOpen,
    toggleSlashMenu,
    openLinkModal,
    runWithSlashSelection,
    clearLinkCapture,
    handleLinkCancel: (request: LinkModalRequest) =>
      cancelVisualEditLink(request, linkActionContext),
    handleConfirmLink: (target: LinkEntryTarget, request: LinkModalRequest) =>
      confirmVisualEditLink(target, request, linkActionContext),
    quickLinkRoutes,
  };
}

export function useVisualEditImageSessions() {
  const [imageSession, setImageSession] = useState<ImageEditSession | null>(null);
  const imageSessionRef = useRef<ImageEditSession | null>(null);
  imageSessionRef.current = imageSession;
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  return {
    imageSession,
    setImageSession,
    imageSessionRef,
    isUploadingImage,
    setIsUploadingImage,
    imageFileInputRef,
  };
}
