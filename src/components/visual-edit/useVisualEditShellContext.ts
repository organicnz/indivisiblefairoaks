'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useThemeMode } from '@/components/layout/theme-store';
import { useEditContext } from '@/components/layout/useEditContext';
import { useVisualEditMode } from '@/components/layout/visual-edit-store';
import { useVisualEditPageRegions } from './useVisualEditPageRegions';

export function useVisualEditShellContext() {
  const router = useRouter();
  const rawPathname = usePathname();
  const pathname = rawPathname ?? '/';
  const isComposerWorkspace = pathname.startsWith('/compose/');
  const { enabled, toggle } = useVisualEditMode(pathname);
  const { isAdmin, target } = useEditContext(pathname);
  const { mode: themeMode, effective: effectiveTheme, cycle: cycleTheme } = useThemeMode();

  const {
    activeRegionId,
    setActiveRegionId,
    pageRegions,
    documentSlug,
    activeRegion,
    renderedPageRegions,
    activateRegion,
  } = useVisualEditPageRegions({ pathname, enabled, isAdmin });
  return {
    router,
    rawPathname,
    pathname,
    isComposerWorkspace,
    enabled,
    toggle,
    isAdmin,
    target,
    themeMode,
    effectiveTheme,
    cycleTheme,
    activeRegionId,
    setActiveRegionId,
    pageRegions,
    documentSlug,
    activeRegion,
    renderedPageRegions,
    activateRegion,
  };
}

export type Shell1 = ReturnType<typeof useVisualEditShellContext>;
