'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { dataPointGroup } from '@/lib/data-point-groups';
import { getDataPoints, saveDataPoint } from '@/lib/queries/civic-client';
import type { ScannedDataPoint } from './DataPointCard';

export function useDataPointDrawer(
  isOpen: boolean,
  onClose: () => void,
  onHighlightElement?: (key: string) => void
) {
  const [dataPoints, setDataPoints] = useState<ScannedDataPoint[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [savingKeys, setSavingKeys] = useState<Set<string>>(new Set());
  const [isSavingAll, setIsSavingAll] = useState(false);
  const [closePrompt, setClosePrompt] = useState(false);
  const [labels, setLabels] = useState<Record<string, string>>({});

  // Scan live DOM for all [data-data-point] elements
  const scanDataPoints = useCallback((preserveEdits = false) => {
    if (typeof document === 'undefined') return;
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-data-point]'));
    const scanned: ScannedDataPoint[] = [];
    const byKey = new Map<string, { text: string; elements: HTMLElement[] }>();

    for (const el of elements) {
      const key = el.getAttribute('data-data-point')?.trim();
      if (!key) continue;
      const text = el.textContent?.trim() || '';
      const entry = byKey.get(key);
      if (entry) {
        entry.elements.push(el);
        continue;
      }
      byKey.set(key, { text, elements: [el] });
    }

    for (const [key, entry] of byKey) {
      scanned.push({
        key,
        group: dataPointGroup(key),
        initialValue: entry.text,
        currentValue: entry.text,
        isDirty: false,
        element: entry.elements[0] ?? null,
        elements: entry.elements,
      });
    }

    setDataPoints((previous) => {
      if (!preserveEdits) return scanned;
      const previousByKey = new Map(previous.map((dp) => [dp.key, dp]));
      return scanned.map((dp) => {
        const existing = previousByKey.get(dp.key);
        return existing
          ? {
              ...dp,
              initialValue: existing.initialValue,
              currentValue: existing.currentValue,
              isDirty: existing.isDirty,
            }
          : dp;
      });
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      scanDataPoints();
    }
  }, [isOpen, scanDataPoints]);

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const dp of dataPoints) {
      set.add(dp.group);
    }
    return ['all', ...Array.from(set).sort()];
  }, [dataPoints]);

  const groupSignature = useMemo(
    () =>
      groups
        .filter((group) => group !== 'all')
        .sort()
        .join('|'),
    [groups]
  );

  /** Map each key to the label editors see in the CMS, not just its raw key. */
  useEffect(() => {
    if (!isOpen || !groupSignature) return;
    let cancelled = false;
    void Promise.all(
      groupSignature.split('|').map((group) => getDataPoints(group).catch(() => null))
    )
      .then((results) => {
        if (cancelled) return;
        const next: Record<string, string> = {};
        for (const result of results) {
          for (const row of result?.rows ?? []) {
            if (row.key && row.label) next[row.key] = row.label;
          }
        }
        setLabels(next);
      })
      .catch(() => {
        if (!cancelled) setLabels({});
      });
    return () => {
      cancelled = true;
    };
  }, [groupSignature, isOpen]);

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return dataPoints.filter((dp) => {
      const matchesGroup = selectedGroup === 'all' || dp.group === selectedGroup;
      if (!matchesGroup) return false;
      if (!q) return true;
      return dp.key.toLowerCase().includes(q) || dp.currentValue.toLowerCase().includes(q);
    });
  }, [dataPoints, searchQuery, selectedGroup]);

  const dirtyCount = useMemo(() => dataPoints.filter((dp) => dp.isDirty).length, [dataPoints]);

  useEffect(() => {
    if (dirtyCount === 0) setClosePrompt(false);
  }, [dirtyCount]);

  const requestClose = useCallback(() => {
    if (dirtyCount > 0) {
      setClosePrompt(true);
      return;
    }
    onClose();
  }, [dirtyCount, onClose]);

  const discardUnsavedAndClose = useCallback(() => {
    for (const dp of dataPoints) {
      if (!dp.isDirty) continue;
      for (const element of dp.elements) element.textContent = dp.initialValue;
    }
    setDataPoints((prev) =>
      prev.map((dp) => (dp.isDirty ? { ...dp, currentValue: dp.initialValue, isDirty: false } : dp))
    );
    setClosePrompt(false);
    onClose();
  }, [dataPoints, onClose]);

  const handleValueChange = (key: string, newValue: string) => {
    setDataPoints((prev) =>
      prev.map((dp) => {
        if (dp.key !== key) return dp;
        const isDirty = newValue !== dp.initialValue;

        // Two-way DOM sync so the user sees live edits immediately on the page
        for (const element of dp.elements) element.textContent = newValue;

        return {
          ...dp,
          currentValue: newValue,
          isDirty,
        };
      })
    );
  };

  const handleSpotlight = (dp: ScannedDataPoint) => {
    if (!dp.element) {
      const liveEl = document.querySelector<HTMLElement>(`[data-data-point="${dp.key}"]`);
      if (liveEl) {
        dp.element = liveEl;
        dp.elements = [liveEl];
      }
    }

    if (dp.element) {
      dp.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dp.element.classList.add(
        'ring-4',
        'ring-accent-gold',
        'ring-offset-2',
        'ring-offset-black',
        'transition-all',
        'duration-300'
      );
      setTimeout(() => {
        dp.element?.classList.remove(
          'ring-4',
          'ring-accent-gold',
          'ring-offset-2',
          'ring-offset-black'
        );
      }, 2500);
      onHighlightElement?.(dp.key);
      toast.success(`Spotlight focused on "${dp.key}"`);
    } else {
      toast.error(`Element for "${dp.key}" not found in current DOM view`);
    }
  };

  const handleSaveOne = async (dp: ScannedDataPoint) => {
    setSavingKeys((prev) => new Set(prev).add(dp.key));
    try {
      const groupName = dataPointGroup(dp.key);
      const res = await saveDataPoint({
        key: dp.key,
        value: dp.currentValue,
        group_name: groupName,
        label: dp.key,
      });

      if (res.success) {
        toast.success(`Saved "${dp.key}"`);
        setDataPoints((prev) =>
          prev.map((item) =>
            item.key === dp.key && item.currentValue === dp.currentValue
              ? { ...item, initialValue: dp.currentValue, isDirty: false }
              : item
          )
        );
        window.dispatchEvent(
          new CustomEvent('data-point-saved', {
            detail: { key: dp.key, value: dp.currentValue },
          })
        );
      } else {
        toast.error(res.error || `Failed to save "${dp.key}"`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to save "${dp.key}"`);
    } finally {
      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.delete(dp.key);
        return next;
      });
    }
  };

  const handleSaveAllModified = async () => {
    const dirtyItems = dataPoints
      .filter((dp) => dp.isDirty)
      .map((dp) => ({ key: dp.key, value: dp.currentValue }));
    if (dirtyItems.length === 0) return;
    const savedValues = new Map(dirtyItems.map((dp) => [dp.key, dp.value]));

    setIsSavingAll(true);
    const savedKeys = new Set<string>();
    const failedKeys: string[] = [];

    for (const dp of dirtyItems) {
      try {
        const groupName = dataPointGroup(dp.key);
        const res = await saveDataPoint({
          key: dp.key,
          value: dp.value,
          group_name: groupName,
          label: dp.key,
        });
        if (res.success) {
          savedKeys.add(dp.key);
          window.dispatchEvent(
            new CustomEvent('data-point-saved', {
              detail: { key: dp.key, value: dp.value },
            })
          );
        } else {
          failedKeys.push(dp.key);
        }
      } catch {
        failedKeys.push(dp.key);
      }
    }

    setDataPoints((prev) =>
      prev.map((item) =>
        savedKeys.has(item.key) && item.currentValue === savedValues.get(item.key)
          ? { ...item, initialValue: item.currentValue, isDirty: false }
          : item
      )
    );
    setIsSavingAll(false);
    if (failedKeys.length === 0) {
      toast.success(
        `Saved ${savedKeys.size} data point${savedKeys.size === 1 ? '' : 's'} to database`
      );
      return;
    }
    if (savedKeys.size > 0) {
      toast.error(
        `Saved ${savedKeys.size}; ${failedKeys.length} failed. Still modified: ${failedKeys.join(', ')}`
      );
      return;
    }
    toast.error(
      `Could not save ${failedKeys.length} data point${
        failedKeys.length === 1 ? '' : 's'
      }. Nothing was marked saved.`
    );
  };

  const handleResetOne = (dp: ScannedDataPoint) => {
    handleValueChange(dp.key, dp.initialValue);
    toast.info(`Reset "${dp.key}" to initial value`);
  };

  const handleCopyKey = (key: string) => {
    void navigator.clipboard?.writeText(key);
    toast.success(`Copied "${key}"`);
  };

  return {
    dataPoints,
    searchQuery,
    setSearchQuery,
    selectedGroup,
    setSelectedGroup,
    savingKeys,
    isSavingAll,
    closePrompt,
    setClosePrompt,
    labels,
    groups,
    filtered,
    dirtyCount,
    scanDataPoints,
    requestClose,
    discardUnsavedAndClose,
    handleValueChange,
    handleSpotlight,
    handleSaveOne,
    handleSaveAllModified,
    handleResetOne,
    handleCopyKey,
  };
}
