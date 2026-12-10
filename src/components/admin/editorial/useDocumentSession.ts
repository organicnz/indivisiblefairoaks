'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * The save lifecycle shared by every document surface.
 *
 * The content editor and the bulletin modal both need the same facts: whether
 * the visible document differs from the last saved one, whether a write is in
 * flight, which write failed and against which document, and whether a browser
 * close should warn. Keeping those transitions here means the two surfaces
 * cannot disagree about what "saved" means.
 *
 * The document itself is the input, not a snapshot string. This module owns
 * the one definition of "the same document" used by dirty tracking, undo
 * history and save outcomes, so a surface cannot quietly redefine it with its
 * own serializer. The actual persist function stays with the surface: a page
 * save carries a version precondition and a publish status; a bulletin save
 * carries topics and a publication date. This hook owns the state machine
 * around those writes, not the payload.
 */

/** One name for the debounce every document surface uses. */
export const EDITOR_AUTOSAVE_DELAY_MS = 2_500;

export type SaveVia = 'manual' | 'autosave';

/**
 * The one serialization that defines document identity.
 *
 * Callers pass a stable object shape. Field order is part of the snapshot, and
 * that is deliberate: both surfaces build their document from one literal, so
 * an added field changes the snapshot rather than hiding inside a set
 * comparison. Nothing outside this module should call `JSON.stringify` to
 * decide whether a document changed.
 */
function documentSnapshot(document: unknown): string {
  return JSON.stringify(document);
}

export interface DocumentSaveSuccess<TDocument, TResult> {
  ok: true;
  value: TResult;
  /**
   * The exact document the server now has. This can differ from the visible
   * document when the write normalizes fields (the bulletin trims its body, and
   * a publish adopts its new status).
   */
  savedDocument: TDocument;
}

export interface DocumentSaveFailure {
  ok: false;
  error: string;
  /**
   * A validation refusal never reached the server. Callers use this to show the
   * inline banner without also raising the save-failure toast, which is for a
   * write that was attempted.
   */
  kind?: 'validation' | 'save';
}

export type DocumentSaveOutcome<TDocument, TResult> =
  | DocumentSaveSuccess<TDocument, TResult>
  | DocumentSaveFailure;

export interface SaveFailure {
  snapshot: string;
  message: string;
  via: SaveVia;
}

export interface DocumentSession<TDocument> {
  /** The visible document, serialized by this module. */
  snapshot: string;
  /** The document at mount, before any local edit. */
  initialSnapshot: string;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  setError: (error: string | null) => void;
  saveState: 'idle' | 'saving' | 'saved';
  /** A failure that still belongs to the document on screen. */
  activeSaveFailure: SaveFailure | null;
  markSaved: (document: TDocument) => void;
  /** Reset the baseline when a surface loads a different document. */
  resetBaseline: (document: TDocument) => void;
  runSave: <TResult>(options: {
    via: SaveVia;
    /** The document that initiated this write, used to tag a failure. */
    document: TDocument;
    /**
     * The document's own readiness rule, checked before any write state changes.
     * A refusal sets the manual error banner and returns without calling `save`.
     */
    validate?: () => string | null;
    save: () => Promise<DocumentSaveOutcome<TDocument, TResult>>;
    describeError: (error: unknown) => string;
  }) => Promise<DocumentSaveOutcome<TDocument, TResult>>;
}

interface UseDocumentSessionOptions<TDocument> {
  /** The visible document. Serialization and comparison happen here. */
  document: TDocument;
  /** Whether a close should warn. The bulletin gates this on its dialog. */
  warnBeforeUnload?: boolean;
}

export function useDocumentSession<TDocument>({
  document,
  warnBeforeUnload = true,
}: UseDocumentSessionOptions<TDocument>): DocumentSession<TDocument> {
  const [initialSnapshot] = useState(() => documentSnapshot(document));
  const [savedSnapshot, setSavedSnapshot] = useState(initialSnapshot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [saveFailure, setSaveFailure] = useState<SaveFailure | null>(null);

  const snapshot = useMemo(() => documentSnapshot(document), [document]);
  const dirty = snapshot !== savedSnapshot;
  // A failure belongs to the document that produced it. The next edit changes
  // the snapshot and retires the banner without a clearing effect.
  const activeSaveFailure = saveFailure?.snapshot === snapshot ? saveFailure : null;

  const markSaved = useCallback((nextDocument: TDocument) => {
    setSavedSnapshot(documentSnapshot(nextDocument));
    setSaveFailure(null);
    setSaveState('saved');
    setError(null);
  }, []);

  const resetBaseline = useCallback((nextDocument: TDocument) => {
    setSavedSnapshot(documentSnapshot(nextDocument));
    setSaveFailure(null);
    setSaveState('idle');
    setError(null);
    setSaving(false);
  }, []);

  const runSave = useCallback(
    async <TResult>({
      via,
      document: writeDocument,
      validate,
      save,
      describeError,
    }: {
      via: SaveVia;
      document: TDocument;
      validate?: () => string | null;
      save: () => Promise<DocumentSaveOutcome<TDocument, TResult>>;
      describeError: (error: unknown) => string;
    }): Promise<DocumentSaveOutcome<TDocument, TResult>> => {
      /*
       * Validation runs before the spinner and before the write. It is a
       * refusal, not a failed save: the server was never asked, so there is no
       * failure snapshot to pin to the document and no request to retry.
       */
      const validationError = validate?.() ?? null;
      if (validationError) {
        if (via === 'manual') setError(validationError);
        setSaveFailure(null);
        setSaveState('idle');
        return { ok: false, error: validationError, kind: 'validation' };
      }

      const writeSnapshot = documentSnapshot(writeDocument);
      // Manual saves own the button spinner. An autosave owns the small
      // "Saving…" indicator, but must not disable the Save button: the author
      // may want to force a write without waiting for the debounce.
      if (via === 'manual') setSaving(true);
      else setSaveState('saving');
      setError(null);

      try {
        const result = await save();
        if (result.ok) {
          markSaved(result.savedDocument);
          return result;
        }

        if (via === 'manual') setError(result.error);
        setSaveState('idle');
        setSaveFailure({ snapshot: writeSnapshot, message: result.error, via });
        return { ...result, kind: 'save' };
      } catch (err) {
        const message = describeError(err);
        if (via === 'manual') setError(message);
        setSaveState('idle');
        setSaveFailure({ snapshot: writeSnapshot, message, via });
        return { ok: false, error: message, kind: 'save' };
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
    snapshot,
    initialSnapshot,
    dirty,
    saving,
    error,
    setError,
    saveState,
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
