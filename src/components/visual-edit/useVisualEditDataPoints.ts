'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ModifiedDataPointItem } from './VisualDiffModal';

export interface VisualEditDataPointsApi {
  modifiedDataPoints: ModifiedDataPointItem[];
  getModifiedDataPoints: () => ModifiedDataPointItem[];
  refreshModifiedDataPoints: () => void;
  revertDataPoint: (key: string) => void;
}

/**
 * Track live DataPoint values against their published baseline.
 *
 * Values stream in after the route shell, so the baseline is captured by a
 * MutationObserver and only moves when the rendered text equals the new stored
 * value. Capturing on mount alone made hydrated values look like edits.
 */
export function useVisualEditDataPoints(
  enabled: boolean,
  isAdmin: boolean,
  pathname: string,
  isDiffModalOpen: boolean
): VisualEditDataPointsApi {
  const initialDataPointsRef = useRef<Map<string, string>>(new Map());
  const [modifiedDataPoints, setModifiedDataPoints] = useState<ModifiedDataPointItem[]>([]);

  const getModifiedDataPoints = useCallback((): ModifiedDataPointItem[] => {
    if (typeof document === 'undefined') return [];
    const items: ModifiedDataPointItem[] = [];
    const seen = new Set<string>();
    for (const element of document.querySelectorAll<HTMLElement>('[data-data-point]')) {
      const key = element.getAttribute('data-data-point')?.trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const initial = initialDataPointsRef.current.get(key) ?? '';
      const current = element.textContent?.trim() || '';
      if (initial !== current) items.push({ key, initialValue: initial, currentValue: current });
    }
    return items;
  }, []);

  const refreshModifiedDataPoints = useCallback(() => {
    setModifiedDataPoints(getModifiedDataPoints());
  }, [getModifiedDataPoints]);

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    const handleSaved = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail;
      if (!detail?.key || typeof detail.value !== 'string') return;
      initialDataPointsRef.current.set(detail.key, detail.value);
      refreshModifiedDataPoints();
    };
    window.addEventListener('data-point-saved', handleSaved);
    return () => window.removeEventListener('data-point-saved', handleSaved);
  }, [enabled, isAdmin, refreshModifiedDataPoints]);

  useEffect(() => {
    if (!enabled || !isAdmin || typeof document === 'undefined') return;
    initialDataPointsRef.current.clear();
    const captureBaseline = () => {
      let changed = false;
      for (const element of document.querySelectorAll<HTMLElement>('[data-data-point]')) {
        const key = element.getAttribute('data-data-point')?.trim();
        if (!key) continue;
        const text = element.textContent?.trim() ?? '';
        const stored = element.getAttribute('data-data-point-baseline');
        const existing = initialDataPointsRef.current.get(key);
        if (existing === undefined) {
          initialDataPointsRef.current.set(key, stored ?? text);
          changed = true;
        } else if (stored !== null && existing !== stored && text === stored) {
          initialDataPointsRef.current.set(key, stored);
          changed = true;
        }
      }
      if (changed) refreshModifiedDataPoints();
    };
    captureBaseline();
    const observer = new MutationObserver(captureBaseline);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-data-point-baseline'],
    });
    return () => observer.disconnect();
  }, [enabled, isAdmin, pathname, refreshModifiedDataPoints]);

  useEffect(() => {
    if (isDiffModalOpen) refreshModifiedDataPoints();
  }, [isDiffModalOpen, refreshModifiedDataPoints]);

  const revertDataPoint = useCallback(
    (key: string) => {
      if (typeof document === 'undefined') return;
      const initial = initialDataPointsRef.current.get(key);
      if (initial === undefined) return;
      for (const element of document.querySelectorAll<HTMLElement>(`[data-data-point="${key}"]`)) {
        element.textContent = initial;
      }
      toast.info(`Reverted "${key}" to published baseline`);
      refreshModifiedDataPoints();
    },
    [refreshModifiedDataPoints]
  );

  return { modifiedDataPoints, getModifiedDataPoints, refreshModifiedDataPoints, revertDataPoint };
}
