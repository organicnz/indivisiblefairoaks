'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { checkContentLinks } from '@/lib/actions/content-links';
import type { InternalLink, LinkAttachment } from '@/lib/content-links';

/** Which write the author asked for, so the banner can name it. */
export type LinkGateIntent = 'publish' | 'save' | 'send';

interface Params {
  /** The body about to be written, exactly as the write path will send it. */
  body: string;
  /**
   * The slug the document will live at. The action adds it to the known set,
   * so a page that links to itself is not reported as missing. Empty for a
   * surface whose URL is not a `content` row (a bulletin, for example).
   */
  slug: string;
  /**
   * Non-anchor destinations the write carries, such as a bulletin's PDF and
   * archive fields. They are printed into the email, so they are checked with
   * the body. Empty or absent for the page editors.
   */
  attachments?: readonly LinkAttachment[];
  /**
   * Whether a write is waiting on the author. The save session holds autosave
   * while this is true: a stopped save leaves the document dirty, and the idle
   * timer would otherwise write the same body seconds later behind the banner.
   */
  onPendingChange?: (pending: boolean) => void;
}

export interface LinkGate {
  broken: InternalLink[];
  intent: LinkGateIntent | null;
  checking: boolean;
  /** A broken link stopped a write and the banner waits for the author. */
  pending: boolean;
  /**
   * Check the body, then run `write`; hold the write when links are broken.
   *
   * The caller builds `write` when it is pressed and owns freshness: a closure
   * created from the current render would send the pre-await document if the
   * author types while the check is in flight. A result that lands after
   * `clear` is dropped, so a check for one document cannot arm a banner — or
   * hold a send — on another.
   *
   * `writeWithOverride` is the deliberate override. It runs only from the
   * banner's escape hatch and carries the server's explicit override argument;
   * a clean check, a failed check and the fail-open path all run `write`.
   */
  request: (
    intent: LinkGateIntent,
    write: () => void,
    writeWithOverride?: () => void
  ) => Promise<void>;
  /** The banner's escape hatch: run the write the author already asked for. */
  confirm: () => void;
  /**
   * Drop a banner and any held write, and drop a check still in flight. The
   * surface calls this when it opens another document or closes.
   */
  clear: () => void;
  /** A check is in flight, so a second press must not start another. */
  busy: () => boolean;
}

/**
 * The write gate for internal links, shared by every editor.
 *
 * A link matters when it is live: a draft's body is not on the site, so the
 * surfaces decide which writes to send here. This module owns the rest — the
 * one call to the server rule, the in-flight guard, the write held while the
 * banner is up, and the escape hatch. The content editor, the bulletin editor
 * and the in-page visual editor all drive this same code, and the bulletin's
 * send dialog runs it once more before an email leaves. One fix to the gate
 * reaches every surface, and no editor can put a dead site link live through a
 * path the others cover.
 *
 * A broken link stops the write until the author fixes it or chooses the
 * banner's one escape hatch, which resumes the write they asked for. The gate is
 * deliberately fail-open: the check is a lookup, and if it cannot run, the write
 * does. Blocking a save because a *check* failed would block the author for a
 * reason that has nothing to do with their document — and the toast says the
 * check did not run, so the state is never described as verified.
 */
export function useLinkGate({ body, slug, attachments = [], onPendingChange }: Params): LinkGate {
  const [broken, setBroken] = useState<InternalLink[]>([]);
  const [intent, setIntent] = useState<LinkGateIntent | null>(null);
  const [checking, setChecking] = useState(false);

  /** The write the author asked for, held while the banner is up. */
  const pendingRef = useRef<(() => void) | null>(null);

  /** The same write with the server's explicit override, run by the banner. */
  const pendingOverrideRef = useRef<(() => void) | null>(null);

  /*
   * Empty fields are not destinations. Filtering here keeps the action's
   * two-argument form for every page write, so an editor that has no
   * attachments sends exactly what it sent before.
   */
  const attachmentList = attachments.filter(
    (attachment) => typeof attachment.url === 'string' && attachment.url.trim().length > 0
  );

  /** One check at a time: a second press while it runs must not write twice. */
  const checkingRef = useRef(false);

  /**
   * Invalidates an in-flight check. The surface can open another document (or
   * close) while the lookup runs; a result for the old body must not arm a
   * banner — or hold a write — on the new one.
   */
  const generationRef = useRef(0);

  const pending = broken.length > 0 && intent !== null;
  useEffect(() => {
    onPendingChange?.(pending);
  }, [onPendingChange, pending]);

  const clear = useCallback(() => {
    generationRef.current += 1;
    pendingRef.current = null;
    pendingOverrideRef.current = null;
    checkingRef.current = false;
    setChecking(false);
    setBroken([]);
    setIntent(null);
  }, []);

  const request = useCallback(
    async (next: LinkGateIntent, write: () => void, writeWithOverride?: () => void) => {
      // A double press, or a status change while the first check is in flight,
      // would otherwise run two checks and two writes for one intent.
      if (checkingRef.current) return;
      checkingRef.current = true;
      setChecking(true);
      const generation = generationRef.current;
      const action = next === 'send' ? 'Sending' : 'Writing';
      try {
        const result =
          attachmentList.length > 0
            ? await checkContentLinks(body, slug, attachmentList)
            : await checkContentLinks(body, slug);
        if (generationRef.current !== generation) return;
        if (!result.success) {
          // A newer result owns the gate now; an older banner and held write
          // must not sit behind a write that is about to run without them.
          pendingRef.current = null;
          pendingOverrideRef.current = null;
          setBroken([]);
          setIntent(null);
          toast.error(`${result.error}. ${action} without the link check.`);
          write();
          return;
        }
        if (result.data.broken.length === 0) {
          pendingRef.current = null;
          pendingOverrideRef.current = null;
          setBroken([]);
          setIntent(null);
          write();
          return;
        }
        pendingRef.current = write;
        pendingOverrideRef.current = writeWithOverride ?? null;
        setIntent(next);
        setBroken(result.data.broken);
      } catch {
        if (generationRef.current !== generation) return;
        pendingRef.current = null;
        pendingOverrideRef.current = null;
        setBroken([]);
        setIntent(null);
        toast.error(`Could not check the links for missing pages. ${action} anyway.`);
        write();
      } finally {
        // A newer check owns `checking` after a clear; this one must not turn
        // its spinner off.
        if (generationRef.current === generation) {
          checkingRef.current = false;
          setChecking(false);
        }
      }
    },
    [attachmentList, body, slug]
  );

  /**
   * The banner's escape hatch: run the write the author already asked for.
   *
   * There is no dismiss, on purpose. The banner also holds autosave, so
   * clearing it without writing would resume the idle timer and store the body
   * it just refused. The author either fixes the link and writes, or overrides.
   */
  const confirm = useCallback(() => {
    const write = pendingOverrideRef.current ?? pendingRef.current;
    pendingRef.current = null;
    pendingOverrideRef.current = null;
    setBroken([]);
    setIntent(null);
    write?.();
  }, []);

  const busy = useCallback(() => checkingRef.current, []);

  return { broken, intent, checking, pending, request, confirm, clear, busy };
}
