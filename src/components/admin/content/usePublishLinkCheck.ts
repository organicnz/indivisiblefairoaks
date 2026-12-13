'use client';

import { useCallback, useEffect, useRef } from 'react';
import { type LinkGateIntent, useLinkGate } from '@/components/admin/editorial/useLinkGate';
import type { LinkOverrideOptions } from '@/lib/content-links';

/** The content editor's name for the shared intent, kept for its call sites. */
export type LinkCheckIntent = LinkGateIntent;

interface Params {
  /** The body about to be written, exactly as the save path will write it. */
  body: string;
  /**
   * The slug the document will live at. Added to the known set by the action,
   * so a page that links to itself is not reported as missing.
   */
  slug: string;
  /** A new, unsaved document has no live URL to protect. */
  enabled: boolean;
  /** A published document is live on every write, not only on the transition. */
  live: boolean;
  /** The guarded publish path. Called with the state the author chose. */
  publish: (next: 'publish' | 'draft', options?: LinkOverrideOptions) => void;
  /** The guarded manual save path, with no status change. */
  save: (options?: LinkOverrideOptions) => void;
  /**
   * Whether a write is waiting on the author. The save session holds autosave
   * while this is true: a stopped save leaves the document dirty, and the idle
   * timer would otherwise write the same body seconds later behind the banner.
   */
  onPendingChange: (pending: boolean) => void;
}

/**
 * The content editor's policy over the shared link gate.
 *
 * A link matters when it is live. Two writes reach a live page: the
 * draft-to-publish transition, and any manual save of a document that is
 * already published. Both are checked. Autosave is not run through this
 * interactive gate: it exists to be uneventful, and a question on every idle
 * pause is not a gate. The server still checks a write that leaves a page live,
 * so an autosave that introduces a dead link is refused and surfaces as a
 * failed save. Taking a page down is not checked either.
 *
 * The check, the banner state and the held write live in `useLinkGate`, which
 * the bulletin modal and the in-page visual editor also drive. This hook adds
 * only the rule about *which* content-editor writes are checked.
 *
 * `publish` and `save` are reached through refs, not through the closures this
 * hook was created in. The author can type while the check is in flight, and
 * calling the pre-await closure would write the document as it was before those
 * keystrokes.
 */
export function usePublishLinkCheck({
  body,
  slug,
  enabled,
  live,
  publish,
  save,
  onPendingChange,
}: Params) {
  const gate = useLinkGate({ body, slug, onPendingChange });

  const publishRef = useRef(publish);
  const saveRef = useRef(save);
  useEffect(() => {
    publishRef.current = publish;
    saveRef.current = save;
  }, [publish, save]);

  /**
   * Publishing checks. Taking a page down does not: the page is leaving the
   * site, so a link inside it cannot send anyone anywhere, and the author is
   * removing content rather than adding a claim about it.
   */
  const requestStatus = useCallback(
    (next: 'publish' | 'draft') => {
      if (gate.busy()) return;
      if (!enabled || next !== 'publish') {
        gate.clear();
        publishRef.current(next);
        return;
      }
      void gate.request(
        'publish',
        () => publishRef.current(next),
        () => publishRef.current(next, { allowBrokenLinks: true })
      );
    },
    [enabled, gate]
  );

  const requestSave = useCallback(() => {
    if (gate.busy()) return;
    if (!enabled || !live) {
      gate.clear();
      saveRef.current();
      return;
    }
    void gate.request(
      'save',
      () => saveRef.current(),
      () => saveRef.current({ allowBrokenLinks: true })
    );
  }, [enabled, gate, live]);

  return {
    broken: gate.broken,
    intent: gate.intent,
    checking: gate.checking,
    requestStatus,
    requestSave,
    confirm: gate.confirm,
  };
}
