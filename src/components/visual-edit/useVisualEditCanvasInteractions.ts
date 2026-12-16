'use client';

import type { Dispatch, SetStateAction } from 'react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import type { EditorCommandId } from '@/components/editor/inline-commands';
import { formatShortcutCommand } from '@/components/editor/inline-shortcuts';
import type { Block } from '@/lib/blocks';
import { countEditorialWords } from '@/lib/editorial-metrics';
import {
  attachInlinePaste,
  closeInlineEditElement,
  INLINE_EDITABLE_BLOCK_TYPES,
} from './visual-edit-overlay-helpers';
import { VISUAL_COMPOSER_REFUSALS, visualEditSessionBlocker } from './visual-edit-session-guard';
import type { ImageEditSession, InlineEditSession } from './visual-edit-types';

let imageEditSequence = 0;

export interface CanvasInteractionScope {
  enabled: boolean;
  isAdmin: boolean;
  isComposerWorkspace: boolean;
  inlineSession: InlineEditSession | null;
  imageSession: ImageEditSession | null;
  inlineSessionRef: { current: InlineEditSession | null };
  imageSessionRef: { current: ImageEditSession | null };
  setInlineSession: Dispatch<SetStateAction<InlineEditSession | null>>;
  setImageSession: Dispatch<SetStateAction<ImageEditSession | null>>;
  setInlineCounts: (counts: { chars: number; words: number }) => void;
  sectionsRef: { current: { blockIndex: number }[] };
  blocksRef: { current: Block[] };
  activeBlockIndex: number | null;
  locate: (blockIndex: number) => HTMLElement | null;
  composerOpen: () => boolean;
  openVisualComposer: (mode: 'block', blockIndex: number) => void;
  setActiveBlockIndex: (index: number | null) => void;
  closeContextMenu: () => void;
  openContextMenu: (request: {
    x: number;
    y: number;
    blockIndex: number;
    returnFocus: HTMLElement | null;
  }) => void;
  documentReadRefusal: () => string | null;
  describeUnsaveableDocument: () => string | null;
  commitInlineEdit: (session: InlineEditSession) => void;
  cancelInlineEdit: (session: InlineEditSession) => void;
  restoreImageSession: (session: ImageEditSession) => void;
  applyInlineCommand: (command: EditorCommandId) => void;
  openLinkModal: (request: { url: string }) => void;
}

const EXCLUDED_TARGETS = [
  '[data-testid="visual-edit-overlay"]',
  '[data-section-overlay="true"]',
  '[role="dialog"]',
  '[role="toolbar"]',
  '[data-inline-toolbar="true"]',
  'input',
  'textarea',
  'select',
  'button[data-confirm-action]',
  '[role="tab"]',
  '[role="tablist"]',
  '[role="switch"]',
  '[role="menu"]',
  '[role="menuitem"]',
  '[role="listbox"]',
  '[role="option"]',
  '[data-interactive-control="true"]',
  '[data-civic-control]',
  '[data-no-inline-edit]',
  '.audio-player',
  'audio',
  'video',
  'iframe',
].join(',');

function isExcludedTarget(target: HTMLElement): boolean {
  return Boolean(target.closest(EXCLUDED_TARGETS));
}

function findBlockIndex(scope: CanvasInteractionScope, element: HTMLElement): number | null {
  for (const section of scope.sectionsRef.current) {
    const root = scope.locate(section.blockIndex);
    if (root && (root === element || root.contains(element))) return section.blockIndex;
  }
  return null;
}

/** A link click during an uncommitted edit would take the draft with it. */
function blocksUncommittedNavigation(
  target: HTMLElement,
  inlineSession: InlineEditSession | null,
  imageSession: ImageEditSession | null
): boolean {
  if (!inlineSession && !imageSession) return false;
  const anchor = target.closest<HTMLAnchorElement>('a[href]');
  const href = anchor?.getAttribute('href') ?? '';
  if (
    !anchor ||
    !href ||
    href.startsWith('#') ||
    /^(mailto:|tel:|sms:)/i.test(href) ||
    anchor.hasAttribute('download') ||
    anchor.target.toLowerCase() === '_blank' ||
    inlineSession?.element.contains(anchor)
  ) {
    return false;
  }
  const blocked = visualEditSessionBlocker(
    { inlineEditOpen: Boolean(inlineSession), imageEditOpen: Boolean(imageSession) },
    'leaving this page'
  );
  if (!blocked) return false;
  toast.info(blocked);
  return true;
}

function refuseComposerBlockSelection(scope: CanvasInteractionScope): boolean {
  const blocked = visualEditSessionBlocker(
    { composerOpen: scope.composerOpen() },
    'selecting a different block',
    { composerMessage: VISUAL_COMPOSER_REFUSALS.selectBlock }
  );
  if (!blocked) return false;
  toast.info(blocked);
  return true;
}

function beginImageEdit(
  scope: CanvasInteractionScope,
  target: HTMLElement,
  image: HTMLImageElement
): void {
  const copyRegionId =
    image.closest<HTMLElement>('[data-copy-region]')?.getAttribute('data-copy-region') ?? null;
  const refusal = copyRegionId ? scope.documentReadRefusal() : scope.describeUnsaveableDocument();
  if (refusal) {
    toast.error(refusal);
    return;
  }

  const blockIndex = findBlockIndex(scope, image);
  if (blockIndex !== null) scope.setActiveBlockIndex(blockIndex);
  const blockRoot = blockIndex !== null ? scope.locate(blockIndex) : null;
  const ordinal = blockRoot ? Array.from(blockRoot.querySelectorAll('img')).indexOf(image) : -1;
  const block = blockIndex !== null ? scope.blocksRef.current[blockIndex] : undefined;
  const session: ImageEditSession = {
    element: image,
    initialSrc: image.src,
    initialAlt: image.alt || '',
    copyRegionId,
    blockIndex,
    blockId: block?.id ?? null,
    imageOrdinal: ordinal >= 0 ? ordinal : 0,
    historyKey: `image-session-${++imageEditSequence}`,
    writeCount: 0,
    failureKey: null,
    failedImages: [],
    baseSrc: image.src,
    baseAlt: image.alt || '',
  };
  scope.imageSessionRef.current = session;
  scope.setImageSession(session);
}

function beginInlineEdit(
  scope: CanvasInteractionScope,
  editable: HTMLElement,
  context: { dataPointKey: string | null; copyRegionId: string | null }
): void {
  const blockIndex = findBlockIndex(scope, editable);
  if (blockIndex !== null) scope.setActiveBlockIndex(blockIndex);
  const block = blockIndex !== null ? scope.blocksRef.current[blockIndex] : undefined;
  if (blockIndex !== null && block && !INLINE_EDITABLE_BLOCK_TYPES.has(block.type)) {
    toast.info('This block is edited in the Visual Composer.');
    scope.openVisualComposer('block', blockIndex);
    return;
  }
  if (!context.dataPointKey && !context.copyRegionId) {
    const refusal = scope.describeUnsaveableDocument();
    if (refusal) {
      toast.error(refusal);
      return;
    }
  }

  const initialHtml = editable.innerHTML;
  editable.contentEditable = 'true';
  attachInlinePaste(editable);
  editable.classList.add('visual-inline-active');
  editable.focus();
  const rect = editable.getBoundingClientRect();
  const text = editable.textContent || '';
  scope.setInlineCounts({
    chars: text.length,
    words: countEditorialWords(text),
  });
  const anchor =
    editable.tagName === 'A' ? (editable as HTMLAnchorElement) : editable.querySelector('a');
  const session: InlineEditSession = {
    element: editable,
    initialHtml,
    dataPointKey: context.dataPointKey,
    copyRegionId: context.copyRegionId,
    blockIndex,
    href: anchor ? (anchor as HTMLAnchorElement).href || null : null,
    top: Math.max(12, rect.top - 46),
    left: Math.max(12, Math.min(window.innerWidth - 500, rect.left)),
  };
  scope.inlineSessionRef.current = session;
  scope.setInlineSession(session);
  scope.closeContextMenu();
}

function handleCanvasClick(scope: CanvasInteractionScope, event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target || isExcludedTarget(target)) return;

  if (
    blocksUncommittedNavigation(
      target,
      scope.inlineSessionRef.current,
      scope.imageSessionRef.current
    )
  ) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  if (!target.closest('main') && !target.closest('a')) return;

  const rowIndex = findBlockIndex(scope, target);
  if (rowIndex !== null && scope.blocksRef.current[rowIndex]?.type === 'row') {
    event.preventDefault();
    event.stopPropagation();
    if (refuseComposerBlockSelection(scope)) return;
    scope.setActiveBlockIndex(rowIndex);
    scope.openVisualComposer('block', rowIndex);
    scope.closeContextMenu();
    return;
  }

  if (scope.isComposerWorkspace) {
    const blockIndex = findBlockIndex(scope, target);
    if (blockIndex === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (refuseComposerBlockSelection(scope)) return;
    scope.openVisualComposer('block', blockIndex);
    scope.closeContextMenu();
    return;
  }

  const inline = scope.inlineSessionRef.current;
  if (inline && (inline.element === target || inline.element.contains(target))) {
    if (target.closest('a')) event.preventDefault();
    return;
  }
  if (inline && inline.element !== target) scope.commitInlineEdit(inline);

  const dataPointContainer = target.closest<HTMLElement>('[data-data-point]');
  const dataPointKey = dataPointContainer?.getAttribute('data-data-point') || null;
  const copyRegionId =
    target.closest<HTMLElement>('[data-copy-region]')?.getAttribute('data-copy-region') || null;
  const textTarget = target.closest<HTMLElement>(
    'h1, h2, h3, h4, h5, h6, p, blockquote, li, dt, dd, [data-copy-region] span, a, button, [data-data-point]'
  );

  if (textTarget) {
    const refusal =
      copyRegionId || dataPointContainer
        ? scope.documentReadRefusal()
        : scope.describeUnsaveableDocument();
    if (refusal) {
      event.preventDefault();
      event.stopPropagation();
      toast.error(refusal);
      return;
    }
  }

  const image =
    target.tagName === 'IMG'
      ? (target as HTMLImageElement)
      : !dataPointContainer &&
          !textTarget &&
          (target.classList.contains('group') ||
            target.tagName === 'FIGURE' ||
            Boolean(target.getAttribute('data-gallery-photo')))
        ? target.querySelector<HTMLImageElement>('img')
        : null;
  if (image) {
    event.preventDefault();
    event.stopPropagation();
    beginImageEdit(scope, target, image);
    return;
  }

  const editable = dataPointContainer || textTarget || target;
  event.preventDefault();
  event.stopPropagation();
  beginInlineEdit(scope, editable, { dataPointKey, copyRegionId });
}

function handleContextMenu(scope: CanvasInteractionScope, event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  if (!target || target.closest('[data-visual-edit-ui]')) return;
  if (scope.describeUnsaveableDocument()) return;
  const blockIndex = findBlockIndex(scope, target);
  const isTextTarget = Boolean(
    target.closest<HTMLElement>(
      'h1, h2, h3, h4, h5, h6, p, blockquote, li, dt, dd, [data-copy-region] span, a, button, [data-data-point], figure, img, table, hr'
    )
  );
  if (blockIndex === null && !isTextTarget) return;
  event.preventDefault();
  event.stopPropagation();
  const active = document.activeElement;
  scope.openContextMenu({
    x: event.clientX,
    y: event.clientY,
    blockIndex: blockIndex ?? scope.activeBlockIndex ?? 0,
    returnFocus: active instanceof HTMLElement && active !== document.body ? active : null,
  });
}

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
