'use client';

import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from 'react';
import type { ThemeMode } from '@/lib/theme';
import type { VisualComposerDevice, VisualComposerMode, VisualComposerTab } from '@/types/unified';
import { getStylesClipboard, INSPECTOR_TABS } from './composer';
import {
  batchFallbackTab,
  excludedInspectorTabs,
  visibleInspectorTabs,
} from './composer-inspector-model';

export interface ComposerInspectorUiOptions {
  initialMode: VisualComposerMode;
  keepOpenOnApplyInitial: boolean;
  isBatchMode: boolean;
}

export interface ComposerInspectorUiState {
  inspectorMode: VisualComposerMode;
  setInspectorMode: Dispatch<SetStateAction<VisualComposerMode>>;
  activeTab: VisualComposerTab;
  setActiveTab: Dispatch<SetStateAction<VisualComposerTab>>;
  hasCopiedStyles: boolean;
  setHasCopiedStyles: Dispatch<SetStateAction<boolean>>;
  isSidesLinked: boolean;
  setIsSidesLinked: Dispatch<SetStateAction<boolean>>;
  previewDevice: VisualComposerDevice;
  setPreviewDevice: Dispatch<SetStateAction<VisualComposerDevice>>;
  previewTheme: ThemeMode;
  setPreviewTheme: Dispatch<SetStateAction<ThemeMode>>;
  jsonConfigDraft: string;
  setJsonConfigDraft: Dispatch<SetStateAction<string>>;
  keepOpenOnApply: boolean;
  setKeepOpenOnApply: Dispatch<SetStateAction<boolean>>;
  excludedTabs: VisualComposerTab[];
  visibleTabs: readonly { id: string }[];
}

/**
 * The inspector's local UI state: mode, active tab, device/theme preview,
 * copied-style badge, keep-open toggle and code draft.
 *
 * Also keeps the tab strip coherent when the editor switches mode or enters
 * batch styling, where the Content and Code tabs do not exist.
 */
export function useComposerInspectorUi({
  initialMode,
  keepOpenOnApplyInitial,
  isBatchMode,
}: ComposerInspectorUiOptions): ComposerInspectorUiState {
  const [inspectorMode, setInspectorMode] = useState<VisualComposerMode>(initialMode);
  const [activeTab, setActiveTab] = useState<VisualComposerTab>('content');
  const [hasCopiedStyles, setHasCopiedStyles] = useState<boolean>(Boolean(getStylesClipboard()));
  const [isSidesLinked, setIsSidesLinked] = useState<boolean>(true);
  const [previewDevice, setPreviewDevice] = useState<VisualComposerDevice>('desktop');
  const [previewTheme, setPreviewTheme] = useState<ThemeMode>('system');
  const [jsonConfigDraft, setJsonConfigDraft] = useState<string>('');
  const [keepOpenOnApply, setKeepOpenOnApply] = useState(keepOpenOnApplyInitial);

  /** Batch styling is design-only; body copy and code stay per block. */
  const excludedTabs = useMemo<VisualComposerTab[]>(
    () => excludedInspectorTabs(isBatchMode),
    [isBatchMode]
  );
  const visibleTabs = useMemo(
    () => visibleInspectorTabs(INSPECTOR_TABS, excludedTabs),
    [excludedTabs]
  );

  // Sync mode if initialMode prop updates.
  useEffect(() => {
    setInspectorMode(initialMode);
  }, [initialMode]);

  // Batch mode has no Content or Code tab. If one was active when the operator
  // added a second block to the selection, land on a tab that still exists.
  useEffect(() => {
    if (isBatchMode && excludedTabs.includes(activeTab)) {
      setActiveTab(batchFallbackTab(excludedTabs));
    }
  }, [isBatchMode, excludedTabs, activeTab]);

  return {
    inspectorMode,
    setInspectorMode,
    activeTab,
    setActiveTab,
    hasCopiedStyles,
    setHasCopiedStyles,
    isSidesLinked,
    setIsSidesLinked,
    previewDevice,
    setPreviewDevice,
    previewTheme,
    setPreviewTheme,
    jsonConfigDraft,
    setJsonConfigDraft,
    keepOpenOnApply,
    setKeepOpenOnApply,
    excludedTabs,
    visibleTabs,
  };
}
