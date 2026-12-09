'use client';

import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { registerVisualEditExitGuard } from '@/components/layout/visual-edit-store';
import type { Block } from '@/lib/blocks';
import { clearDraft } from '@/lib/draft-recovery';
import { highlightPageSection } from '@/lib/visual-edit-mode';
import type { VisualEditDocumentLoadApi } from './useVisualEditDocumentLoad';

export interface VisualEditNavigationActionsScope {
  route: {
    pathname: string;
    enabled: boolean;
    isAdmin: boolean;
    replace: (path: string) => void;
    pages: ReadonlyArray<{ id: string }>;
  };
  document: {
    body: string;
    savedBody: string;
    dirty: boolean;
    regionId: string | null;
    draftScope: string;
    setSavedBody: (body: string) => void;
    setRecoveredDraft: (blocks: Block[] | null) => void;
    setAutosaveFailure: (failure: { scope: string; snapshot: string } | null) => void;
  };
  composer: { isOpen: () => boolean; requestClose: () => void };
  sessions: {
    inlineOpen: () => boolean;
    imageOpen: () => boolean;
    dirtyRef: { current: boolean };
  };
  pending: {
    region: { regionId: string | null; stage: 'page-confirm' | 'composer-close' } | null;
    route: { restoreRoute: string } | null;
    setRegion: (
      next: { regionId: string | null; stage: 'page-confirm' | 'composer-close' } | null
    ) => void;
    setRoute: (next: { restoreRoute: string } | null) => void;
    setReload: (reload: boolean) => void;
    activate: (regionId: string | null) => void;
    syncUrl: (regionId: string | null) => void;
  };
  load: VisualEditDocumentLoadApi;
}

export function useVisualEditNavigationActions(scope: VisualEditNavigationActionsScope) {
  const { route, document: doc, composer, sessions, pending, load } = scope;

  const canExitVisualEditing = useCallback((): boolean => {
    if (sessions.inlineOpen()) {
      toast.info('Save or cancel the inline text edit before turning off visual editing.');
      return false;
    }
    if (sessions.imageOpen()) {
      toast.info('Save or cancel the image edit before turning off visual editing.');
      return false;
    }
    if (composer.isOpen()) {
      toast.info('Close the composer before turning off visual editing.');
      return false;
    }
    if (sessions.dirtyRef.current) {
      toast.info('Save or undo the page changes before turning off visual editing.');
      return false;
    }
    return true;
  }, [composer, sessions]);

  useEffect(() => {
    if (!route.enabled || !route.isAdmin) return;
    registerVisualEditExitGuard(canExitVisualEditing);
    return () => registerVisualEditExitGuard(null);
  }, [canExitVisualEditing, route.enabled, route.isAdmin]);

  const stayOnPendingRoute = useCallback(() => {
    if (!pending.route) return;
    load.resetPendingRouteChange();
    load.clearRouteLoadBypasses();
    pending.setRoute(null);
    pending.setReload(false);
    route.replace(pending.route.restoreRoute);
  }, [load, pending, route]);

  const discardPendingRoute = useCallback(() => {
    if (!pending.route) return;
    load.resetPendingRouteChange();
    load.clearRouteLoadBypasses();
    load.allowDirtyRouteLoad(route.pathname);
    pending.setRoute(null);
    pending.setReload(false);
    doc.setSavedBody(doc.body);
    doc.setAutosaveFailure(null);
    doc.setRecoveredDraft(null);
    clearDraft(doc.draftScope);
    void load.load();
  }, [doc, load, pending, route.pathname]);

  const confirmRegionSwitch = useCallback(() => {
    if (pending.region?.stage !== 'page-confirm') return;
    const { regionId } = pending.region;
    if (regionId && !route.pages.some((region) => region.id === regionId)) {
      pending.setRegion(null);
      return;
    }
    pending.setRegion(null);
    if (!composer.isOpen()) {
      doc.setSavedBody(doc.body);
      doc.setAutosaveFailure(null);
      doc.setRecoveredDraft(null);
      clearDraft(doc.draftScope);
    }
    pending.activate(regionId);
  }, [composer, doc, pending, route.pages.some]);

  useEffect(() => {
    if (composer.isOpen()) return;
    if (pending.region?.stage !== 'composer-close') return;
    if (doc.dirty) {
      pending.setRegion({ regionId: pending.region.regionId, stage: 'page-confirm' });
      return;
    }
    pending.setRegion(null);
    pending.activate(pending.region.regionId);
  }, [composer, doc.dirty, pending]);

  const selectRegion = useCallback(
    (regionId: string | null) => {
      if (regionId && !route.pages.some((region) => region.id === regionId)) return;
      if (regionId === doc.regionId) {
        pending.setRegion(null);
        pending.activate(regionId);
        return;
      }
      if (sessions.inlineOpen()) {
        toast.info('Save or cancel the inline text edit before switching regions.');
        return;
      }
      if (sessions.imageOpen()) {
        toast.info('Save or cancel the image edit before switching regions.');
        return;
      }
      if (composer.isOpen()) {
        pending.setRegion({ regionId, stage: 'composer-close' });
        composer.requestClose();
        return;
      }
      if (sessions.dirtyRef.current) {
        pending.setRegion({ regionId, stage: 'page-confirm' });
        return;
      }
      pending.activate(regionId);
    },
    [composer, doc.regionId, pending, route.pages, sessions]
  );

  return {
    canExitVisualEditing,
    stayOnPendingRoute,
    discardPendingRoute,
    confirmRegionSwitch,
    selectRegion,
  };
}

export function activateVisualRegion(regionId: string | null) {
  if (regionId) {
    highlightPageSection(document.querySelector<HTMLElement>(`[data-copy-region="${regionId}"]`));
  }
}
