'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { copyRegionSlug, getPageCopyRegions } from '@/lib/copy-regions';
import { cmsSlugForPath } from '@/lib/edit-target';
import { highlightPageSection } from '@/lib/visual-edit-mode';
import { syncRegionParamInUrl } from '@/lib/visual-edit-url';

export function useVisualEditPageRegions(scope: {
  pathname: string;
  enabled: boolean;
  isAdmin: boolean;
}) {
  const { pathname, enabled, isAdmin } = scope;
  const [activeRegionId, setActiveRegionId] = useState<string | null>(null);
  const pageRegions = useMemo(() => getPageCopyRegions(pathname), [pathname]);
  const documentSlug = useMemo(
    () => (activeRegionId ? copyRegionSlug(activeRegionId) : cmsSlugForPath(pathname)),
    [activeRegionId, pathname]
  );
  const activeRegion = useMemo(
    () => pageRegions.find((region) => region.id === activeRegionId) ?? null,
    [pageRegions, activeRegionId]
  );
  const [renderedRegionIds, setRenderedRegionIds] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    const syncRenderedRegions = () => {
      const next = new Set<string>();
      for (const region of pageRegions) {
        if (document.querySelector(`[data-copy-region="${region.id}"]`)) next.add(region.id);
      }
      setRenderedRegionIds((previous) =>
        previous.size === next.size && [...next].every((id) => previous.has(id)) ? previous : next
      );
    };
    syncRenderedRegions();
    const observer = new MutationObserver(syncRenderedRegions);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-copy-region'],
    });
    return () => observer.disconnect();
  }, [enabled, isAdmin, pageRegions]);

  const renderedPageRegions = useMemo(
    () => pageRegions.filter((region) => renderedRegionIds.has(region.id)),
    [pageRegions, renderedRegionIds]
  );

  const activateRegion = useCallback((regionId: string | null) => {
    setActiveRegionId((current) => (current === regionId ? current : regionId));
    syncRegionParamInUrl(regionId);
    if (regionId) {
      highlightPageSection(document.querySelector<HTMLElement>(`[data-copy-region="${regionId}"]`));
    }
  }, []);

  return {
    activeRegionId,
    setActiveRegionId,
    pageRegions,
    documentSlug,
    activeRegion,
    renderedPageRegions,
    activateRegion,
  };
}
