// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileClassNames, DEFAULT_VC_STYLES } from '@/components/visual-edit/composer';
import {
  type ComposerInspectorDraftOptions,
  type ComposerInspectorDraftState,
  useComposerInspectorDraft,
} from '@/components/visual-edit/useComposerInspectorDraft';
import type { Block } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BLOCK: Block = { id: 'b1', type: 'paragraph', html: 'Hello' };

describe('useComposerInspectorDraft', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: ComposerInspectorDraftState;

  function Harness({ options }: { options: ComposerInspectorDraftOptions }) {
    latest = useComposerInspectorDraft(options);
    return null;
  }

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.localStorage.clear();
  });

  const baseOptions = (): ComposerInspectorDraftOptions => ({
    block: BLOCK,
    open: true,
    blockIndex: 0,
    inspectorMode: 'block',
    isBatchMode: false,
    selectedBlockIndexes: [0],
    expectedSelectedCount: 0,
    takenAnchorIds: [],
    onPreviewChange: vi.fn(),
  });

  async function render(options: ComposerInspectorDraftOptions) {
    await act(async () => {
      root.render(<Harness options={options} />);
    });
  }

  it('derives readiness, compiled classes and header label from a clean single block', async () => {
    await render(baseOptions());

    expect(latest.currentBlock?.id).toBe('b1');
    expect(latest.isBatchMode).toBe(false);
    expect(latest.dirty).toBe(false);
    expect(latest.applyDisabled).toBe(true);
    expect(latest.writesBlocked).toBe(false);
    expect(latest.anchorConflict).toBe(false);
    expect(latest.removedTargetCount).toBe(0);
    expect(latest.compiledClassNames).toBe(compileClassNames('block', DEFAULT_VC_STYLES));
    expect(latest.previewClassNames).toBe(latest.compiledClassNames);
    expect(latest.currentBlockLabel.length).toBeGreaterThan(0);
  });

  it('enables apply on edits, blocks writes when the page is unavailable and flags anchor conflicts', async () => {
    await render(baseOptions());

    await act(async () => {
      latest.updateStyles((previous) => ({
        ...previous,
        customClasses: 'custom-one',
        anchorId: ' hero ',
      }));
    });
    expect(latest.designDirty).toBe(true);
    expect(latest.applyDisabled).toBe(false);
    expect(latest.anchorConflict).toBe(false);
    expect(latest.compiledClassNames).toContain('custom-one');

    await render({ ...baseOptions(), takenAnchorIds: ['HERO'] });
    expect(latest.anchorIdValue).toBe('hero');
    expect(latest.anchorConflict).toBe(true);

    await render({
      ...baseOptions(),
      takenAnchorIds: ['HERO'],
      applyBlockedReason: 'Loading page',
    });
    expect(latest.writesBlocked).toBe(true);
    expect(latest.applyDisabled).toBe(true);
  });

  it('treats batch mode as writable while clean and counts missing targets', async () => {
    await render({
      ...baseOptions(),
      isBatchMode: true,
      selectedBlockIndexes: [0, 1],
      expectedSelectedCount: 4,
    });

    expect(latest.isBatchMode).toBe(true);
    expect(latest.applyDisabled).toBe(false);
    expect(latest.removedTargetCount).toBe(2);
    expect(latest.previewClassNames).toBe(latest.batchClassNames);
  });
});
