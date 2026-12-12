'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { checkContentLinks } from '@/lib/actions/content-links';
import type { InternalLink } from '@/lib/content-links';

/** Which write the author asked for, so the banner can name it. */
export type LinkCheckIntent = 'publish' | 'save';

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
  publish: (next: 'publish' | 'draft') => void;
  /** The guarded manual save path, with no status change. */
  save: () => void;
  /**
   * Whether a write is waiting on the author. The save session holds autosave
   * while this is true: a stopped save leaves the document dirty, and the idle
   * timer would otherwise write the same body seconds later behind the banner.
   */
  onPendingChange: (pending: boolean) => void;
}

/**
 * The write gate for internal links.
 *
 * A link matters when it is live. Two writes reach a live page: the
 * draft-to-publish transition, and any manual save of a document that is
 * already published. Both are checked. Autosave is not: it exists to be
 * uneventful, and a gate that can stop it would turn every idle pause into a
 * question. Taking a page down is not checked either.
 *
 * A broken link stops the write until the author fixes it or chooses the
 * banner's one escape hatch, which resumes the write they asked for. The gate is
 * deliberately fail-open: the check is a lookup, and if it cannot run, the write
 * does. Blocking a save because a *check* failed would block the author for a
 * reason that has nothing to do with their document — and the toast says the
 * check did not run, so the state is never described as verified.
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
  const [broken, setBroken] = useState<InternalLink[]>([]);
  const [intent, setIntent] = useState<LinkCheckIntent | null>(null);
  const [checking, setChecking] = useState(false);

  const publishRef = useRef(publish);
  const saveRef = useRef(save);
  useEffect(() => {
    publishRef.current = publish;
    saveRef.current = save;
  }, [publish, save]);

  /** The write the author asked for, held while the banner is up. */
  const pendingRef = useRef<(() => void) | null>(null);

  /** One check at a time: a second press while it runs must not write twice. */
  const checkingRef = useRef(false);

  const pending = broken.length > 0 && intent !== null;
  useEffect(() => {
    onPendingChange(pending);
  }, [onPendingChange, pending]);

  const gate = useCallback(
    async (next: LinkCheckIntent, write: () => void) => {
      // A double press, or a status change while the first check is in flight,
      // would otherwise run two checks and two writes for one intent.
      if (checkingRef.current) return;
      checkingRef.current = true;
      setChecking(true);
      try {
        const result = await checkContentLinks(body, slug);
        if (!result.success) {
          toast.error(`${result.error}. Writing without the link check.`);
          write();
          return;
        }
        if (result.data.broken.length === 0) {
          setBroken([]);
          setIntent(null);
          write();
          return;
        }
        pendingRef.current = write;
        setIntent(next);
        setBroken(result.data.broken);
      } catch {
        toast.error('Could not check this page for links to missing pages. Writing anyway.');
        write();
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    },
    [body, slug]
  );

  /**
   * Publishing checks. Taking a page down does not: the page is leaving the
   * site, so a link inside it cannot send anyone anywhere, and the author is
   * removing content rather than adding a claim about it.
   */
  const requestStatus = useCallback(
    (next: 'publish' | 'draft') => {
      if (checkingRef.current) return;
      if (!enabled || next !== 'publish') {
        setBroken([]);
        setIntent(null);
        publishRef.current(next);
        return;
      }
      void gate('publish', () => publishRef.current(next));
    },
    [enabled, gate]
  );

  const requestSave = useCallback(() => {
    if (checkingRef.current) return;
    if (!enabled || !live) {
      saveRef.current();
      return;
    }
    void gate('save', () => saveRef.current());
  }, [enabled, gate, live]);

  /**
   * The banner's escape hatch: run the write the author already asked for.
   *
   * There is no dismiss, on purpose. The banner also holds autosave, so
   * clearing it without writing would resume the idle timer and store the body
   * it just refused. The author either fixes the link and writes, or overrides.
   */
  const confirm = useCallback(() => {
    const write = pendingRef.current;
    pendingRef.current = null;
    setBroken([]);
    setIntent(null);
    write?.();
  }, []);

  return { broken, intent, checking, requestStatus, requestSave, confirm };
}
