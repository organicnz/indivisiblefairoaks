'use client';

import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Block } from '@/lib/blocks';

import type { BackendStatus, BackendSummary } from '@/types/unified';
import {
  useInitializeVisualPage,
  useVisualEditBackendHealth,
  type useVisualEditContentWriter,
} from './useVisualEditBackend';
import type { VisualEditDocumentLoadApi } from './useVisualEditDocumentLoad';
import { routeForPathname } from './visual-edit-overlay-helpers';

export interface VisualEditLoadLifecycleScope {
  route: {
    pathname: string;
    enabled: boolean;
    isAdmin: boolean;
    pageRegions: ReadonlyArray<{ id: string; label?: string }>;
    activeRegionId: string | null;
    activeRegionLabel: string | null;
    documentSlug: string | null;
    targetLabel: string | null;
  };
  load: VisualEditDocumentLoadApi;
  document: {
    blocks: Block[];
    rootRef: { current: HTMLElement | null };
    findRoot: () => HTMLElement | null;
    describeUnsaveable: () => string | null;
  };
  guards: {
    dirtyRef: { current: boolean };
    refuseOpenDraftReplacement: () => boolean;
    pathnameRef: { current: string };
  };
  deferred: {
    reloadAfterComposerClose: boolean;
    composerOpen: boolean;
    setReloadAfterComposerClose: (reload: boolean) => void;
    setPendingRegionSwitch: (
      update: (
        pending: { stage: 'page-confirm' | 'composer-close'; regionId: string | null } | null
      ) => {
        stage: 'page-confirm' | 'composer-close';
        regionId: string | null;
      } | null
    ) => void;
  };
  backend: {
    setSaving: (saving: boolean) => void;
    save: ReturnType<typeof useVisualEditContentWriter>;
    setStatusLoading: (loading: boolean) => void;
    setBackendStatus: Dispatch<SetStateAction<BackendStatus | null>>;
    setBackendSummary: Dispatch<SetStateAction<BackendSummary | null>>;
    refresh: () => void;
    replace: (path: string) => void;
  };
}

export function useVisualEditLoadLifecycle(scope: VisualEditLoadLifecycleScope) {
  const { route, load, document: doc, guards, deferred, backend } = scope;
  const _loadDocument = load.load;
  const loadRef = useRef(load);
  loadRef.current = load;

  const retryDocumentLoad = useCallback(() => {
    if (guards.dirtyRef.current) {
      toast.error('Save or discard the current changes before reloading the saved document.');
      return;
    }
    if (guards.refuseOpenDraftReplacement()) return;
    void load.load();
  }, [guards, load]);

  useEffect(() => {
    if (!deferred.reloadAfterComposerClose || deferred.composerOpen) return;
    deferred.setReloadAfterComposerClose(false);
    void loadRef.current.load();
  }, [deferred]);

  const cancelDeferredDocumentChange = useCallback(() => {
    deferred.setPendingRegionSwitch((pending) =>
      pending?.stage === 'composer-close' ? null : pending
    );
    const loadedRoute = load.loadedRouteRef.current;
    if (!loadedRoute) return;
    if (routeForPathname(guards.pathnameRef.current) === loadedRoute) return;
    deferred.setReloadAfterComposerClose(false);
    backend.replace(loadedRoute);
  }, [backend, deferred, guards.pathnameRef, load.loadedRouteRef]);

  const handleInitializeCMSPage = useInitializeVisualPage({
    documentSlug: route.documentSlug,
    activeRegionId: route.activeRegionId,
    activeRegionLabel: route.activeRegionLabel,
    targetLabel: route.targetLabel,
    blocks: doc.blocks,
    rootRef: doc.rootRef,
    findRoot: doc.findRoot,
    describeUnsaveable: doc.describeUnsaveable,
    refuseOpenDraftReplacement: guards.refuseOpenDraftReplacement,
    setSaving: backend.setSaving,
    save: backend.save,
    load,
    refresh: backend.refresh,
  });

  const probeBackendHealth = useVisualEditBackendHealth({
    pathname: route.pathname,
    setStatusLoading: backend.setStatusLoading,
    setBackendStatus: backend.setBackendStatus,
    setBackendSummary: backend.setBackendSummary,
  });

  useEffect(() => {
    if (!route.enabled || !route.isAdmin) return;
    doc.rootRef.current = doc.findRoot();
    load.load();
    probeBackendHealth();
  }, [doc.rootRef, doc.findRoot, probeBackendHealth, route.enabled, route.isAdmin, load.load]);

  return {
    retryDocumentLoad,
    cancelDeferredDocumentChange,
    handleInitializeCMSPage,
    probeBackendHealth,
  };
}
