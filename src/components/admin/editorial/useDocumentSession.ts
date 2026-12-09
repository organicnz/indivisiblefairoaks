'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * The save lifecycle shared by every document surface.
 *
 * The content editor and the bulletin modal both need the same facts: whether
 * the visible document differs from the last saved one, whether a write is in
 * flight, which write failed and against which document, and whether a browser
 * close should warn. Keeping those transitions here means the two surfaces
 * cannot disagree about what "saved" means.
 *
 * The actual persist function stays with the surface. A page save carries a
 * version precondition and a publish status; a bulletin save carries topics and
 * a publication date. This hook owns the state machine around those writes, not
 * the payload.
 */

/** One name for the debounce every document surface uses. */
export const EDITOR_AUTOSAVE_DELAY_MS = 2_500;

export type SaveVia = 'manual' | 'autosave';

export interface DocumentSaveSuccess<T> {
  ok: true;
  value: T;
  /**
   * The exact snapshot the server now has. This can differ from the visible
   * snapshot when the write normalizes fields (the bulletin trims its body, and
   * a publish adopts its new status).
   */
  savedSnapshot: string;
}

export interface DocumentSaveFailure {
  ok: false;
  error: string;
}

export type DocumentSaveOutcome<T> = DocumentSaveSuccess<T> | DocumentSaveFailure;

export interface SaveFailure {
  snapshot: string;
  message: string;
  via: SaveVia;
}

export interface DocumentSession {
  dirty: boolean;
  saving: boolean;
  error: string | null;
  setError: (error: string | null) => void;
  saveState: 'idle' | 'saving' | 'saved';
  saveFailure: SaveFailure | null;
  /** A failure that still belongs to the document on screen. */
  activeSaveFailure: SaveFailure | null;
  markSaved: (snapshot: string) => void;
  /** Reset the baseline when a surface loads a different document. */
  resetBaseline: (snapshot: string) => void;
  runSave: <T>(options: {
    via: SaveVia;
    snapshot: string;
    save: () => Promise<DocumentSaveOutcome<T>>;
    describeError: (error: unknown) => string;
  }) => Promise<DocumentSaveOutcome<T>>;
}

interface UseDocumentSessionOptions {
  /** The visible document, as a stable serialized snapshot. */
  snapshot: string;
  /** The stored document at mount. Later baselines move through markSaved. */
  initialSnapshot?: string;
  /** Whether a close should warn. The bulletin gates this on its dialog. */
  warnBeforeUnload?: boolean;
}

export function useDocumentSession({
  snapshot,
  initialSnapshot = snapshot,
  warnBeforeUnload = true,
}: UseDocumentSessionOptions): DocumentSession {
  const [savedSnapshot, setSavedSnapshot] = useState(initialSnapshot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(null);

  const dirty = snapshot !== savedSnapshot;
  // A failure belongs to the document that produced it. The next edit changes
  // the snapshot and retires the banner without a clearing effect.
  const activeSaveFailure = saveFailure?.snapshot === snapshot ? saveFailure : null;

  const markSaved = useCallback((nextSnapshot: string) => {
    setSavedSnapshot(nextSnapshot);
    setSaveFailure(null);
    setSaveState('saved');
    setError(null);
  }, []);

  const resetBaseline = useCallback((nextSnapshot: string) => {
    setSavedSnapshot(nextSnapshot);
    setSaveFailure(null);
    setSaveState('idle');
    setError(null);
    setSaving(false);
  }, []);

  const runSave = useCallback(
    async <T>({
      via,
      snapshot: writeSnapshot,
      save,
      describeError,
    }: {
      via: SaveVia;
      snapshot: string;
      save: () => Promise<DocumentSaveOutcome<T>>;
      describeError: (error: unknown) => string;
    }): Promise<DocumentSaveOutcome<T>> => {
      // Manual saves own the button spinner. An autosave owns the small
      // "Saving…" indicator, but must not disable the Save button: the author
      // may want to force a write without waiting for the debounce.
      if (via === 'manual') setSaving(true);
      else setSaveState('saving');
      setError(null);

      try {
        const result = await save();
        if (result.ok) {
          markSaved(result.savedSnapshot);
          return result;
        }

        if (via === 'manual') setError(result.error);
        setSaveState('idle');
        setSaveFailure({ snapshot: writeSnapshot, message: result.error, via });
        return result;
      } catch (err) {
        const message = describeError(err);
        if (via === 'manual') setError(message);
        setSaveState('idle');
        setSaveFailure({ snapshot: writeSnapshot, message, via });
        return { ok: false, error: message };
      } finally {
        if (via === 'manual') setSaving(false);
      }
    },
    [markSaved]
  );

  useEffect(() => {
    if (!warnBeforeUnload) return;
    const handler = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, warnBeforeUnload]);

  return {
    dirty,
    saving,
    error,
    setError,
    saveState,
    saveFailure,
    activeSaveFailure,
    markSaved,
    resetBaseline,
    runSave,
  };
}

/**
 * Run a callback once after the document has been idle for `delayMs`.
 *
 * `revision` is a deliberate dependency even though its value is not read: a
 * block reorder can serialize to byte-identical HTML, and the timer still has
 * to restart for that structural change. The caller increments it on every
 * committed block change.
 */
export function useAutosave({
  enabled,
  delayMs = EDITOR_AUTOSAVE_DELAY_MS,
  snapshot,
  revision = 0,
  onSave,
}: {
  enabled: boolean;
  delayMs?: number;
  snapshot: string;
  revision?: number;
  onSave: () => void;
}) {
  useEffect(() => {
    if (!enabled) return;
    // Read by the dependency array, not by the callback: the point is the
    // committed change, not a value the timer needs.
    void revision;
    void snapshot;
    const timer = setTimeout(onSave, delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, enabled, onSave, revision, snapshot]);
}
