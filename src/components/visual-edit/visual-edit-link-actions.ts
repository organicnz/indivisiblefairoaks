import { toast } from 'sonner';
import type { LinkEntryConfirmResult, LinkEntryTarget } from '@/components/editor';
import { insertLinkAtSelection, linkInsertionRefusal } from '@/lib/rich-text-dom';
import type { InlineEditSession, LinkModalRequest } from './visual-edit-types';

export interface VisualEditLinkActionContext {
  linkRangeRef: { current: Range | null };
  linkAnchorElementRef: { current: HTMLElement | null };
  inlineSessionRef: { current: InlineEditSession | null };
  restoreCapturedLinkRange: () => boolean;
  focusInlineEditorOrFallback: () => void;
  clearLinkCapture: () => void;
  commitInlineEdit: (session: InlineEditSession) => Promise<void> | void;
}

/** Restore or focus the editor when a cancelled link leaves no usable selection. */
export function cancelVisualEditLink(
  _request: LinkModalRequest,
  context: VisualEditLinkActionContext
): void {
  const anchorDetached =
    context.linkAnchorElementRef.current !== null &&
    !context.linkAnchorElementRef.current.isConnected;
  if ((context.linkRangeRef.current && !context.restoreCapturedLinkRange()) || anchorDetached) {
    context.focusInlineEditorOrFallback();
  }
  context.clearLinkCapture();
}

/** Write the confirmed link to the captured selection or the edited anchor. */
export function confirmVisualEditLink(
  target: LinkEntryTarget,
  request: LinkModalRequest,
  context: VisualEditLinkActionContext
): LinkEntryConfirmResult {
  const url = target.href;
  if (request.editAnchor) {
    const anchor = request.editAnchor;
    const session = context.inlineSessionRef.current;
    const sessionElement = context.linkAnchorElementRef.current;
    if (
      !anchor.isConnected ||
      !session ||
      session.element !== sessionElement ||
      !sessionElement?.isConnected ||
      !sessionElement.contains(anchor)
    ) {
      context.focusInlineEditorOrFallback();
      context.clearLinkCapture();
      toast.error('This link is no longer editable. Select it again to change its destination.');
      return {
        ok: false,
        reason: 'This link is no longer editable. Select it again to change its destination.',
        keepOpen: false,
      };
    }
    anchor.href = url;
    void context.commitInlineEdit(session);
    context.clearLinkCapture();
    return { ok: true };
  }

  if (!context.linkRangeRef.current) {
    return { ok: false, reason: 'Place the cursor in the page before inserting a link.' };
  }
  if (!context.restoreCapturedLinkRange()) {
    context.focusInlineEditorOrFallback();
    context.clearLinkCapture();
    toast.error('The selected text is no longer editable. Select it again to add a link.');
    return {
      ok: false,
      reason: 'The selected text is no longer editable. Select it again to add a link.',
      keepOpen: false,
    };
  }
  const session = context.inlineSessionRef.current;
  const sessionElement = session?.element;
  if (!session || !sessionElement?.isConnected) {
    return {
      ok: false,
      reason: 'The text is no longer editable. Select it again to add a link.',
    };
  }
  const refusal = linkInsertionRefusal(sessionElement, context.linkRangeRef.current);
  if (refusal) return { ok: false, reason: refusal };
  if (!insertLinkAtSelection(sessionElement, url, context.linkRangeRef.current)) {
    return { ok: false, reason: 'That selection cannot take a link.' };
  }
  void context.commitInlineEdit(session);
  context.clearLinkCapture();
  return { ok: true };
}
