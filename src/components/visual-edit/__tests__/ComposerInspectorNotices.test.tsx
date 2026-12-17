// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComposerInspectorNotices } from '@/components/visual-edit/ComposerInspectorNotices';
import type { StoredDraft } from '@/lib/draft-recovery';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const RECOVERED: StoredDraft = { snapshot: 'draft', savedAt: 1_760_000_000_000 };

describe('ComposerInspectorNotices', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const baseProps = {
    recovered: null,
    onAcceptRecovery: vi.fn(),
    onDiscardRecovery: vi.fn(),
    designDirty: false,
    previewContentHtml: null,
    showLivePreviewStatus: true,
    removedTargetCount: 0,
    isBatchMode: false,
    selectedBlockIndexes: [],
    selectedBlockTargets: [],
  } as const;

  it('shows the live preview status when a preview is painted or the design is dirty', async () => {
    await act(async () => {
      root.render(<ComposerInspectorNotices {...baseProps} />);
    });
    expect(container.textContent).toBe('');

    await act(async () => {
      root.render(
        <ComposerInspectorNotices {...baseProps} designDirty={true} previewContentHtml={null} />
      );
    });
    expect(
      container.querySelector('[data-testid="composer-live-preview-status"]')?.textContent
    ).toContain('Previewing on the page — nothing is saved until you apply.');

    await act(async () => {
      root.render(
        <ComposerInspectorNotices
          {...baseProps}
          designDirty={false}
          previewContentHtml="<p>Draft</p>"
        />
      );
    });
    expect(container.querySelector('[data-testid="composer-live-preview-status"]')).not.toBeNull();

    await act(async () => {
      root.render(
        <ComposerInspectorNotices {...baseProps} designDirty={true} showLivePreviewStatus={false} />
      );
    });
    expect(container.querySelector('[data-testid="composer-live-preview-status"]')).toBeNull();
  });

  it('passes recovery actions through and reports shortened batches', async () => {
    const onAcceptRecovery = vi.fn();
    const onDiscardRecovery = vi.fn();

    await act(async () => {
      root.render(
        <ComposerInspectorNotices
          {...baseProps}
          recovered={RECOVERED}
          onAcceptRecovery={onAcceptRecovery}
          onDiscardRecovery={onDiscardRecovery}
          removedTargetCount={1}
        />
      );
    });

    expect(container.querySelector('[data-testid="draft-recovery-notice"]')).not.toBeNull();
    expect(container.textContent).toContain('1 of the blocks you chose is');
    const buttons = Array.from(container.querySelectorAll('button'));
    await act(async () => buttons.find((b) => b.textContent === 'Restore them')?.click());
    await act(async () => buttons.find((b) => b.textContent === 'Discard')?.click());
    expect(onAcceptRecovery).toHaveBeenCalledTimes(1);
    expect(onDiscardRecovery).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.render(<ComposerInspectorNotices {...baseProps} removedTargetCount={3} />);
    });
    expect(container.textContent).toContain('3 of the blocks you chose are');
  });

  it('shows the batch scope with at most four target chips and a remainder', async () => {
    const targets = [
      { index: 0, id: 'a', label: 'One', type: 'heading' },
      { index: 1, id: 'b', label: 'Two', type: 'paragraph' },
      { index: 2, id: 'c', label: 'Three', type: 'quote' },
      { index: 3, id: 'd', label: 'Four', type: 'callout' },
      { index: 4, id: 'e', label: 'Five', type: 'paragraph' },
    ];
    await act(async () => {
      root.render(
        <ComposerInspectorNotices
          {...baseProps}
          isBatchMode={true}
          selectedBlockIndexes={[0, 1, 2, 3, 4]}
          selectedBlockTargets={targets}
        />
      );
    });

    expect(container.textContent).toContain(
      'Batch styling applies design controls to all 5 blocks.'
    );
    expect(container.querySelectorAll('[data-testid="batch-target"]')).toHaveLength(4);
    expect(container.textContent).toContain('+1 more');
    expect(container.querySelector('ul[aria-label="Blocks this batch will style"]')).not.toBeNull();
  });
});
