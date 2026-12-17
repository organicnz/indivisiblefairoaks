// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_VC_STYLES, INSPECTOR_TABS } from '@/components/visual-edit/composer';
import {
  type ComposerInspectorUiOptions,
  type ComposerInspectorUiState,
  useComposerInspectorUi,
} from '@/components/visual-edit/useComposerInspectorUi';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useComposerInspectorUi', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: ComposerInspectorUiState;

  function Harness({ options }: { options: ComposerInspectorUiOptions }) {
    latest = useComposerInspectorUi(options);
    return null;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function render(options: ComposerInspectorUiOptions) {
    await act(async () => {
      root.render(<Harness options={options} />);
    });
  }

  it('starts with the provided mode and keep-open value and exposes local setters', async () => {
    await render({ initialMode: 'section', keepOpenOnApplyInitial: true, isBatchMode: false });

    expect(latest.inspectorMode).toBe('section');
    expect(latest.activeTab).toBe('content');
    expect(latest.keepOpenOnApply).toBe(true);
    expect(latest.previewDevice).toBe('desktop');
    expect(latest.previewTheme).toBe('system');
    expect(latest.excludedTabs).toEqual([]);
    expect(latest.visibleTabs.map((tab) => tab.id)).toEqual(INSPECTOR_TABS.map((tab) => tab.id));

    await act(async () => {
      latest.setPreviewDevice('mobile');
      latest.setPreviewTheme('dark');
      latest.setIsSidesLinked(false);
      latest.setJsonConfigDraft('{}');
    });
    expect(latest.previewDevice).toBe('mobile');
    expect(latest.previewTheme).toBe('dark');
    expect(latest.isSidesLinked).toBe(false);
    expect(latest.jsonConfigDraft).toBe('{}');
  });

  it('syncs initialMode changes and keeps the active tab valid in batch mode', async () => {
    await render({ initialMode: 'section', keepOpenOnApplyInitial: false, isBatchMode: false });

    await render({ initialMode: 'block', keepOpenOnApplyInitial: false, isBatchMode: false });
    expect(latest.inspectorMode).toBe('block');

    await act(async () => {
      latest.setActiveTab('content');
    });
    await render({ initialMode: 'block', keepOpenOnApplyInitial: false, isBatchMode: true });
    expect(latest.excludedTabs).toEqual(['content', 'code']);
    expect(latest.visibleTabs.some((tab) => tab.id === 'content')).toBe(false);
    expect(latest.visibleTabs.some((tab) => tab.id === 'code')).toBe(false);
    expect(latest.activeTab).toBe('presets');

    await act(async () => {
      latest.setActiveTab('design');
    });
    await render({ initialMode: 'block', keepOpenOnApplyInitial: false, isBatchMode: true });
    expect(latest.activeTab).toBe('design');
  });

  it('detects copied styles from the shared clipboard at mount', async () => {
    const { setStylesClipboard } = await import('@/components/visual-edit/composer/constants');
    setStylesClipboard({ ...DEFAULT_VC_STYLES });
    await render({ initialMode: 'block', keepOpenOnApplyInitial: false, isBatchMode: false });
    expect(latest.hasCopiedStyles).toBe(true);
    await act(async () => latest.setHasCopiedStyles(false));
    expect(latest.hasCopiedStyles).toBe(false);
  });
});
