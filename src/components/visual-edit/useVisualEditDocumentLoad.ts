'use client';

import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { toast } from 'sonner';
import { getContentBySlugForEdit, getContentForEdit } from '@/lib/actions/content';
import { type Block, parseHtml, serializeBlocks } from '@/lib/blocks';
import type { CopyRegionDefinition } from '@/lib/copy-regions';
import type { CmsEditTarget } from '@/lib/edit-target';
import { type History as EditorHistory, EMPTY_HISTORY } from '@/lib/editor-history';
import { extractBlocksFromDOM } from '@/lib/visual-edit/extract-blocks-from-dom';
import { readComposerContentId } from '@/lib/visual-edit-document';
import type { VisualContentRow } from '@/types/unified';
import type { VisualEditDocumentStateApi } from './useVisualEditDocumentState';
import { carrySessionBlockIds, routeForPathname } from './visual-edit-overlay-helpers';

const DOCUMENT_LOAD_TIMEOUT_MS = 20_000;

export type DocumentLoadState = 'idle' | 'loading' | 'ready' | 'degraded';

/** The addressable document this load targets. */
export interface VisualEditLoadIdentity {
  pathname: string;
  activeRegionId: string | null;
  pageRegions: readonly CopyRegionDefinition[];
  documentSlug: string | null;
  activeRegion: CopyRegionDefinition | null;
  target: CmsEditTarget | null;
}

/** The state a load installs, grouped by the owner that resets it. */
export interface VisualEditLoadState {
  document: VisualEditDocumentStateApi;
  selection: {
    setSelectedBlockIds: Dispatch<SetStateAction<Set<string>>>;
    setActiveBlockIndex: (index: number | null) => void;
    readSelectedIds: () => Set<string>;
  };
  dialogs: {
    setIsSettingsOpen: Dispatch<SetStateAction<boolean>>;
    setIsRevisionsOpen: Dispatch<SetStateAction<boolean>>;
    setRevisions: Dispatch<SetStateAction<import('@/lib/actions/content').ContentRevision[]>>;
    setRevisionsContentId: Dispatch<SetStateAction<number | null>>;
  };
  session: {
    setAutosaveFailure: (failure: { scope: string; snapshot: string } | null) => void;
    resetComposerSelection: () => void;
    setPendingRegionSwitch: Dispatch<
      SetStateAction<{ stage: 'page-confirm' | 'composer-close'; regionId: string | null } | null>
    >;
    setPendingRouteChange: Dispatch<SetStateAction<{ restoreRoute: string } | null>>;
    setReloadAfterComposerClose: Dispatch<SetStateAction<boolean>>;
  };
}

/** The one ref the load reads but does not own: the section model's root. */
export interface VisualEditLoadShared {
  rootRef: MutableRefObject<HTMLElement | null>;
}

/** The composer session, through its stable readers. */
export interface VisualEditLoadComposer {
  isOpen: () => boolean;
  readState: () => { blockIndex: number | null; selectedIds: string[] };
}

/** The only collaborators the loader calls. */
export interface VisualEditLoadActions {
  requestComposerClose: () => void;
  findEffectiveVisualEditRoot: () => HTMLElement | null;
  isDirty: () => boolean;
}

export interface VisualEditDocumentLoadScope {
  identity: VisualEditLoadIdentity;
  state: VisualEditLoadState;
  shared: VisualEditLoadShared;
  composer: VisualEditLoadComposer;
  actions: VisualEditLoadActions;
  /** True while visual editing is enabled for an admin. */
  active: boolean;
}

/** The loader's own controls, for the callers that schedule or cancel loads. */
export interface VisualEditDocumentLoadApi {
  load: () => Promise<void>;
  allowDirtyRouteLoad: (pathname: string) => void;
  allowSameDocumentReload: () => void;
  clearSameDocumentReload: () => void;
  clearRouteLoadBypasses: () => void;
  resetPendingRouteChange: () => void;
  isWaitingForRegion: () => boolean;
  loadedRouteRef: MutableRefObject<string | null>;
  documentEpochRef: MutableRefObject<number>;
}

/**
 * Load the document the editor is addressing.
 *
 * The hook owns its load bookkeeping refs, the guard order, fetch fallback,
 * generation/epoch stamps and the load timeout. Callers supply the document
 * state it installs into and the one model ref it reads (`rootRef`). Those are
 * one contract: a guarded load must not cancel a fetch already in flight, and
 * a late response must not paint over the document that replaced it.
 */
export function useVisualEditDocumentLoad(
  scope: VisualEditDocumentLoadScope
): VisualEditDocumentLoadApi {
  const { identity, state, shared, composer, actions, active } = scope;
  const { pathname, activeRegionId, pageRegions, documentSlug, activeRegion, target } = identity;
  const {
    blocksRef,
    historyRef,
    documentLoadStateRef,
    setBlocks,
    setContentRow,
    setPageTitle,
    setPageSlug,
    setPageFeaturedImage,
    setPageStatus,
    setSavedBody,
    setDocumentLoadState,
    setHistory,
    setRecoveredDraft,
  } = state.document;
  const { setSelectedBlockIds, setActiveBlockIndex, readSelectedIds } = state.selection;
  const { setIsSettingsOpen, setIsRevisionsOpen, setRevisions, setRevisionsContentId } =
    state.dialogs;
  const {
    setAutosaveFailure,
    resetComposerSelection,
    setPendingRegionSwitch,
    setPendingRouteChange,
    setReloadAfterComposerClose,
  } = state.session;
  const { rootRef } = shared;
  const { requestComposerClose, findEffectiveVisualEditRoot, isDirty } = actions;
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const readSelectedIdsRef = useRef(readSelectedIds);
  readSelectedIdsRef.current = readSelectedIds;

  const allowDirtyRouteLoadRef = useRef<string | null>(null);
  const allowSameDocumentReloadRef = useRef(false);
  const mountedRef = useRef(true);
  const editingActiveRef = useRef(active);
  editingActiveRef.current = active;
  const loadGenerationRef = useRef(0);
  const documentEpochRef = useRef(0);
  const loadedDocumentKeyRef = useRef<string | null>(null);
  const loadedRouteRef = useRef<string | null>(null);
  const loadedPathnameRef = useRef<string | null>(null);
  const waitingForRegionRef = useRef(false);
  const pendingRouteChangeRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const allowDirtyRouteLoad = useCallback((nextPathname: string) => {
    allowDirtyRouteLoadRef.current = nextPathname;
  }, []);
  const allowSameDocumentReload = useCallback(() => {
    allowSameDocumentReloadRef.current = true;
  }, []);
  const clearSameDocumentReload = useCallback(() => {
    allowSameDocumentReloadRef.current = false;
  }, []);
  const clearRouteLoadBypasses = useCallback(() => {
    allowDirtyRouteLoadRef.current = null;
    allowSameDocumentReloadRef.current = false;
  }, []);
  const resetPendingRouteChange = useCallback(() => {
    pendingRouteChangeRef.current = false;
  }, []);
  const isWaitingForRegion = useCallback(() => waitingForRegionRef.current, []);

  const load = useCallback(async () => {
    /*
     * A confirmed discard grants exactly one load attempt. Consume it before any
     * guard can return: a stale-region return must not leave a standing bypass
     * that a later navigation to the same path could reuse after new edits.
     */
    const allowDirtyRouteLoad = allowDirtyRouteLoadRef.current === pathname;
    allowDirtyRouteLoadRef.current = null;

    /*
     * A route change renders once with the previous route's active region still
     * in state; the region-param effect clears it on the following pass. Do not
     * load that region under the new pathname: it does not belong there, and
     * succeeding would record the new route as the one its old blocks belong to.
     * The effect will select the new page's document and load it normally.
     */
    if (activeRegionId && !pageRegions.some((region) => region.id === activeRegionId)) {
      return;
    }

    // A region is addressed by its own slug; the whole page keeps the old
    // slug-from-path behaviour, including the `home` fallback for `/`.
    let slug: string | null = documentSlug;
    const isRegion = activeRegionId !== null;
    if (!isRegion && !slug && (pathname === '/' || pathname === '')) {
      slug = 'home';
    }
    // The dedicated composer workspace names its row in the URL and in the
    // DOM. The route is authoritative: the overlay lives in the root layout and
    // can hydrate before a slow page has rendered its ContentSurface, so the
    // marker may not exist yet. `/compose/13` does name the row even though it
    // names no slug, and the row can be one the public path shadows. The marker
    // remains the fallback, the edit URL is next for an ordinary page, and a
    // region is never either row.
    const composerPathMatch = /^\/compose\/(\d+)\/?$/.exec(pathname);
    const composerPathRowId = composerPathMatch ? Number(composerPathMatch[1]) : null;
    const validComposerPathRowId =
      composerPathRowId !== null && Number.isSafeInteger(composerPathRowId) && composerPathRowId > 0
        ? composerPathRowId
        : null;
    const declaredRowId = isRegion
      ? null
      : (validComposerPathRowId ?? readComposerContentId(document));
    const rowId = isRegion
      ? null
      : (declaredRowId ??
        (target?.editUrl ? Number.parseInt(target.editUrl.split('/').pop() || '', 10) : null));

    /*
     * What document this load is for.
     *
     * Keyed by the addressable document, not by the lookup used to fetch it: an
     * edit-context response that arrives after the slug load and names the same
     * row is a refresh, not a document switch. Including `rowId` here made that
     * late arrival look like a different document and closed the panel over an
     * unapplied draft.
     */
    const documentKey = isRegion
      ? `region:${activeRegionId}`
      : slug
        ? `slug:${slug}`
        : rowId
          ? `row:${rowId}`
          : `path:${pathname}`;
    const previousDocumentKey = loadedDocumentKeyRef.current;
    const documentChanged = previousDocumentKey !== null && previousDocumentKey !== documentKey;
    const previousPathname = loadedPathnameRef.current;
    const routeChanged = previousPathname !== null && previousPathname !== pathname;
    const replacingDocument = documentChanged || routeChanged;

    /*
     * A load must never close the composer by itself.
     *
     * Refreshing the same document is exactly that — a refresh — and the panel
     * keeps its draft. Replacing the document underneath an open panel is
     * different: the blocks it addresses are about to disappear, so the panel
     * has to go, but only after its own guard has asked about unsaved work. Ask
     * through the token and remember the load; the effect below runs it once the
     * panel has closed. A route change counts as a replacement even when the
     * row is the same, because the page the panel is painting over has moved.
     */
    if (replacingDocument && composer.isOpen()) {
      setReloadAfterComposerClose(true);
      requestComposerClose();
      return;
    }

    /*
     * A route change is not a local document switch. The address bar has moved,
     * but the blocks on screen still belong to the loaded route; if they are
     * dirty, ask before replacing them. The dialog owns the restore/continue
     * decision, so stop here until it answers. A route also invalidates any
     * staged region switch from the previous page.
     */
    if (replacingDocument) setPendingRegionSwitch(null);

    if (routeChanged && isDirtyRef.current() && !allowDirtyRouteLoad) {
      if (!pendingRouteChangeRef.current) {
        pendingRouteChangeRef.current = true;
        setPendingRouteChange({
          restoreRoute: loadedRouteRef.current ?? routeForPathname(previousPathname ?? pathname),
        });
      }
      return;
    }

    /*
     * A refresh of the document already on screen must not replace unsaved
     * page edits with the server's older body. Saves clear `dirty` themselves;
     * explicit server-state reloads (initialize, revision restore) set the
     * bypass ref before asking for this load.
     */
    const allowSameDocumentReload = allowSameDocumentReloadRef.current;
    allowSameDocumentReloadRef.current = false;
    if (
      !replacingDocument &&
      previousDocumentKey !== null &&
      isDirtyRef.current() &&
      !allowSameDocumentReload
    ) {
      return;
    }

    /*
     * Only an allowed load may supersede another. A guarded load that returns
     * without fetching must not cancel the legitimate load already in flight —
     * two effects call this on first mount, and the second used to invalidate
     * the first region fetch before it could paint.
     */
    const generation = ++loadGenerationRef.current;

    /*
     * This load is allowed to replace the document, so the address on screen
     * now belongs to the blocks it is about to install. A later route change
     * uses this to restore the draft instead of leaving a newer URL over it.
     */
    loadedRouteRef.current = routeForPathname(pathname);
    loadedPathnameRef.current = pathname;

    /*
     * Async writes are stamped with this epoch. Bump it as soon as a replacement
     * load is allowed to start; a save from the previous document that resolves
     * later must not clean or retitle the document now on screen.
     */
    if (replacingDocument || documentKey !== loadedDocumentKeyRef.current) {
      documentEpochRef.current += 1;
    }

    if (replacingDocument) {
      // A different document means a different set of blocks: ids from the
      // previous one must not stay selected, and a batch target snapshot is
      // meaningless once the underlying document changes.
      setSelectedBlockIds(new Set());
      // Modals seeded from the previous row must not sit over the new document.
      // The revision list is destructive and is scoped to `revisionsContentId`.
      setIsSettingsOpen(false);
      setIsRevisionsOpen(false);
      setRevisions([]);
      setRevisionsContentId(null);
      setActiveBlockIndex(null);
      resetComposerSelection();
      /*
       * Undo, redo, and a recovered-draft banner describe the document that was
       * on screen a moment ago. Carrying either across a switch would let an
       * old region's blocks be restored into the new one.
       */
      historyRef.current = EMPTY_HISTORY;
      setHistory(EMPTY_HISTORY);
      setRecoveredDraft(null);
      setAutosaveFailure(null);
    }

    /*
     * A queued load belongs to the switch that queued it. Reaching this point
     * means a load is running, so a switch that was superseded — the operator
     * went back to the document already open — must not fire again when the
     * panel later closes.
     */
    setReloadAfterComposerClose(false);

    // The ids the panel is holding belong to the same document from here on.
    const sameDocument = previousDocumentKey !== null && !replacingDocument;
    loadedDocumentKeyRef.current = documentKey;

    const carrySessionIds = (next: Block[]): Block[] =>
      sameDocument
        ? carrySessionBlockIds(next, blocksRef.current, {
            openIndex: composer.readState().blockIndex,
            selectedIds: [...readSelectedIdsRef.current()],
            batchIds: composer.readState().selectedIds,
          })
        : next;

    waitingForRegionRef.current = false;
    setDocumentLoadState('loading');

    let loadSettled = false;
    let waitingForRegion = false;
    const loadTimeout = window.setTimeout(() => {
      if (loadSettled || !mountedRef.current || !editingActiveRef.current) return;
      if (generation !== loadGenerationRef.current) return;
      // A response that landed just before this callback owns the state now.
      if (documentLoadStateRef.current !== 'loading') return;
      setDocumentLoadState('degraded');
      toast.error('The saved document took too long to open. Retry the document load.');
    }, DOCUMENT_LOAD_TIMEOUT_MS);

    try {
      let row = null;
      if (rowId && !Number.isNaN(rowId) && rowId > 0) {
        try {
          const res = await fetch(`/api/visual-edit/content?id=${rowId}`);
          if (res.ok) {
            const json = await res.json();
            if (json.content) row = json.content;
          }
        } catch {
          // Fall through to server action
        }
        if (!row) {
          row = await getContentForEdit(rowId);
        }
        /*
         * A row id is a declared document, not an optional path hint. The
         * composer workspace puts it in the markup, and the edit context only
         * returns an edit URL for a row that exists. If both reads come back
         * empty, the body on screen is the rendered fallback, not the saved
         * row — treating that as ready would let a save create a different
         * document (or overwrite one the operator never read). Fall through to
         * the failure state with the canvas locked instead.
         */
        if (!row) {
          throw new Error('The declared CMS document could not be read.');
        }
      }
      if (!row && slug) {
        try {
          const res = await fetch(`/api/visual-edit/content?slug=${encodeURIComponent(slug)}`);
          if (res.ok) {
            const json = await res.json();
            if (json.content) row = json.content;
          }
        } catch {
          // Fall through to server action
        }
        if (!row) {
          row = await getContentBySlugForEdit(slug);
        }
      }

      // The operator may have moved to another region while this read was in
      // flight. That newer load owns the document now; this response is history.
      if (generation !== loadGenerationRef.current) return;

      if (row) {
        setContentRow(row as VisualContentRow);
        setPageTitle(row.title);
        setPageSlug(row.slug);
        setPageFeaturedImage(row.featured_image || '');
        setPageStatus((row.status === 'publish' ? 'publish' : 'draft') as 'publish' | 'draft');
        const parsed = carrySessionIds(parseHtml(row.body || ''));
        blocksRef.current = parsed;
        setBlocks(parsed);
        // The loaded document is the baseline "saved" state. Without this the
        // toolbar would report a freshly opened page as unsaved and offer to
        // write a document that is already on the server.
        setSavedBody(serializeBlocks(parsed));
        loadSettled = true;
        setDocumentLoadState('ready');
      } else {
        /*
         * A region with no row yet is extracted from its own container. If
         * that container has not rendered, there is no safe fallback: the
         * marked root or `main` is the host page, and writing its blocks into
         * the region row would replace the region with the page. Stay loading
         * until the observer sees the real container and retries; the document
         * timeout above still covers a region that never appears.
         *
         * A region with a saved row does not need this guard: its body is
         * already known, and a later container repairs the frame pairing. Only
         * the DOM-extraction fallback can capture the wrong document.
         */
        const regionRoot = activeRegionId
          ? document.querySelector<HTMLElement>(`[data-copy-region="${activeRegionId}"]`)
          : null;
        if (isRegion && !regionRoot) {
          waitingForRegionRef.current = true;
          waitingForRegion = true;
          return;
        }

        // Fallback for a page or region with no CMS row yet: extract real blocks
        // from the live DOM, so the operator edits what they can see rather than
        // an empty document.
        setContentRow(null);
        const resolvedSlug =
          slug ||
          pathname
            .replace(/^\//, '')
            .replace(/[^a-z0-9-]/gi, '-')
            .toLowerCase() ||
          'home';
        setPageSlug(resolvedSlug);
        setPageTitle(
          (isRegion ? activeRegion?.label : null) ||
            document.querySelector('h1')?.textContent?.trim() ||
            target?.label ||
            resolvedSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        );
        /*
         * These fields belong to the document that just loaded, not the one the
         * operator came from. Without resetting them, opening Settings on a
         * rowless page showed the previous page's status and featured image and
         * would have saved them into the new row. A copy region defaults to
         * published because a draft region renders nowhere; a whole page keeps
         * the safer draft default already used by Connect.
         */
        setPageFeaturedImage('');
        setPageStatus(isRegion ? 'publish' : 'draft');
        const root = regionRoot ?? rootRef.current ?? findEffectiveVisualEditRoot();
        const extracted = carrySessionIds(root ? extractBlocksFromDOM(root) : []);
        blocksRef.current = extracted;
        setBlocks(extracted);
        setSavedBody(serializeBlocks(extracted));
        loadSettled = true;
        setDocumentLoadState('ready');
      }
    } catch {
      // A rejected read for a document the operator already left must not clear
      // the region that replaced it.
      if (generation !== loadGenerationRef.current) return;
      // Non-fatal if loading row fails, extract from live DOM
      const root = rootRef.current || findEffectiveVisualEditRoot();
      const extracted = carrySessionIds(root ? extractBlocksFromDOM(root) : []);
      blocksRef.current = extracted;
      setBlocks(extracted);
      setSavedBody(serializeBlocks(extracted));
      loadSettled = true;
      setDocumentLoadState('degraded');
    } finally {
      // A rowless region waiting for its container keeps the timeout armed: if
      // the region never renders, the editor must fail recoverably rather than
      // claim an empty document is ready.
      if (!waitingForRegion) {
        loadSettled = true;
        window.clearTimeout(loadTimeout);
      }
    }
  }, [
    activeRegion,
    activeRegionId,
    documentSlug,
    findEffectiveVisualEditRoot,
    pageRegions,
    pathname,
    requestComposerClose,
    target,
  ]);

  return {
    load,
    allowDirtyRouteLoad,
    allowSameDocumentReload,
    clearSameDocumentReload,
    clearRouteLoadBypasses,
    resetPendingRouteChange,
    isWaitingForRegion,
    loadedRouteRef,
    documentEpochRef,
  };
}
