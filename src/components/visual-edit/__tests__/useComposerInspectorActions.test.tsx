// @vitest-environment jsdom-same-realm
import { act, type Dispatch, type SetStateAction } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VC_STYLES } from '@/components/visual-edit/composer';
import {
  type ComposerInspectorActions,
  type ComposerInspectorActionsOptions,
  useComposerInspectorActions,
} from '@/components/visual-edit/useComposerInspectorActions';
import type { Block } from '@/lib/blocks';
import type { StylePreset, VisualComposerStyles } from '@/types/unified';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }));

const BLOCK: Block = { id: 'b1', type: 'paragraph', html: 'Hello' };

describe('useComposerInspectorActions', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: ComposerInspectorActions;

  function Harness({ options }: { options: ComposerInspectorActionsOptions }) {
    latest = useComposerInspectorActions(options);
    return null;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function baseOptions(
    overrides: Partial<ComposerInspectorActionsOptions> = {}
  ): ComposerInspectorActionsOptions {
    return {
      currentBlock: BLOCK,
      styles: { ...DEFAULT_VC_STYLES, anchorId: ' hero ', customStyle: 'color:red' },
      inspectorMode: 'block',
      applyDisabled: false,
      isBatchMode: false,
      selectedBlockIndexes: [0],
      selectedBlockTargets: [{ index: 0, id: 'b1', label: 'Hello', type: 'paragraph' }],
      shortcutsActive: true,
      compiledClassNames: 'compiled',
      batchClassNames: 'batch',
      keepOpenOnApply: false,
      onSaveBlock: vi.fn(() => undefined),
      onClose: vi.fn(),
      clearPreview: vi.fn(),
      adoptAppliedDraft: vi.fn(),
      updateStyles: vi.fn() as unknown as Dispatch<SetStateAction<VisualComposerStyles>>,
      setHasCopiedStyles: vi.fn(),
      setJsonConfigDraft: vi.fn(),
      jsonConfigDraft: '',
      undo: vi.fn(),
      redo: vi.fn(),
      blockIndex: 0,
      ...overrides,
    };
  }

  async function render(options: ComposerInspectorActionsOptions) {
    await act(async () => {
      root.render(<Harness options={options} />);
    });
  }

  it('applies a single block, adopts the written draft and closes unless keep-open is set', async () => {
    const options = baseOptions();
    await render(options);

    await act(async () => latest.handleApply());

    expect(options.onSaveBlock).toHaveBeenCalledWith(BLOCK, 'compiled', 'hero', 'color:red');
    expect(options.adoptAppliedDraft).toHaveBeenCalledWith(
      BLOCK,
      expect.objectContaining({
        mode: 'block',
        styles: expect.objectContaining({ anchorId: ' hero ' }),
      }),
      ['b1']
    );
    expect(options.onClose).toHaveBeenCalledTimes(1);
    expect(latest.applyShortcutRef.current).toBe(latest.handleApply);
    expect(latest.undoShortcutRef.current).toBe(options.undo);
    expect(latest.redoShortcutRef.current).toBe(options.redo);
  });

  it('does not adopt or close when the page refuses the write', async () => {
    const options = baseOptions({ onSaveBlock: vi.fn(() => false) });
    await render(options);

    await act(async () => latest.handleApply());
    expect(options.adoptAppliedDraft).not.toHaveBeenCalled();
    expect(options.onClose).not.toHaveBeenCalled();
  });

  it('keeps the panel open after a successful apply when keep-open is on', async () => {
    const options = baseOptions({ keepOpenOnApply: true });
    await render(options);

    await act(async () => latest.handleApply());
    expect(options.adoptAppliedDraft).toHaveBeenCalledTimes(1);
    expect(options.onClose).not.toHaveBeenCalled();
  });

  it('writes batch changes through onSaveBlocks without anchor or custom style', async () => {
    const onSaveBlocks = vi.fn(() => undefined);
    const options = baseOptions({
      isBatchMode: true,
      selectedBlockIndexes: [0, 1],
      selectedBlockTargets: [
        { index: 0, id: 'b0', label: 'One', type: 'paragraph' },
        { index: 1, id: 'b1', label: 'Two', type: 'paragraph' },
      ],
      onSaveBlocks,
    });
    await render(options);

    await act(async () => latest.handleApply());
    expect(onSaveBlocks).toHaveBeenCalledWith(BLOCK, [0, 1], 'batch', undefined, undefined);
    expect(options.onSaveBlock).not.toHaveBeenCalled();
    expect(options.adoptAppliedDraft).toHaveBeenCalledWith(
      BLOCK,
      expect.objectContaining({ mode: 'block' }),
      ['b0', 'b1']
    );
  });

  it('leaves shortcut refs untouched while hidden and publishes them when active', async () => {
    const hidden = baseOptions({ shortcutsActive: false });
    await render(hidden);
    expect(latest.applyShortcutRef.current).not.toBe(latest.handleApply);
    latest.applyShortcutRef.current();
    latest.undoShortcutRef.current();
    expect(hidden.onSaveBlock).not.toHaveBeenCalled();
    expect(hidden.undo).not.toHaveBeenCalled();

    const active = baseOptions({ shortcutsActive: true });
    await render(active);
    expect(latest.applyShortcutRef.current).toBe(latest.handleApply);
    expect(latest.undoShortcutRef.current).toBe(active.undo);
  });

  it('routes style transfer and design JSON handlers through their shared modules', async () => {
    const updateStyles = vi.fn() as unknown as Dispatch<SetStateAction<VisualComposerStyles>>;
    const setHasCopiedStyles = vi.fn();
    const setJsonConfigDraft = vi.fn();
    const styles = { ...DEFAULT_VC_STYLES, customClasses: 'copied-class' };
    const options = baseOptions({
      styles,
      updateStyles,
      setHasCopiedStyles,
      setJsonConfigDraft,
    });
    await render(options);

    await act(async () => latest.handleCopyStyles());
    expect(setHasCopiedStyles).toHaveBeenCalledWith(true);
    expect(toastSuccess).toHaveBeenCalledWith('Block styles copied to clipboard');

    await act(async () => latest.handlePasteStyles());
    expect(updateStyles).toHaveBeenCalledWith(
      expect.objectContaining({ customClasses: 'copied-class' })
    );
    expect(toastSuccess).toHaveBeenCalledWith('Styles pasted to active block');

    await act(async () => latest.handleExportJson());
    expect(setJsonConfigDraft).toHaveBeenCalledWith(JSON.stringify(styles, null, 2));

    vi.mocked(updateStyles).mockClear();
    await act(async () => latest.handleImportJson('{"typography":{"fontSize":"text-lg"}}'));
    expect(updateStyles).toHaveBeenCalledWith(expect.any(Function));
    const merge = vi.mocked(updateStyles).mock.calls.at(-1)?.[0] as (
      previous: VisualComposerStyles
    ) => VisualComposerStyles;
    expect(merge(DEFAULT_VC_STYLES).typography.fontSize).toBe('text-lg');
    expect(toastError).not.toHaveBeenCalled();

    await act(async () => latest.handleImportJson('{'));
    expect(toastError).toHaveBeenCalledWith('Invalid JSON design format');
  });

  it('deletes single or batch targets, applies presets and resets the design', async () => {
    const onDeleteBlock = vi.fn();
    const onDeleteBlocks = vi.fn();
    const updateStyles = vi.fn() as unknown as Dispatch<SetStateAction<VisualComposerStyles>>;
    const single = baseOptions({
      onDeleteBlock,
      onDeleteBlocks,
      updateStyles,
    });
    await render(single);

    await act(async () => latest.handleDeleteFromInspector());
    expect(single.clearPreview).toHaveBeenCalledTimes(1);
    expect(onDeleteBlock).toHaveBeenCalledWith(0);
    expect(onDeleteBlocks).not.toHaveBeenCalled();

    await render(
      baseOptions({
        isBatchMode: true,
        selectedBlockIndexes: [0, 1],
        onDeleteBlock,
        onDeleteBlocks,
        updateStyles,
      })
    );
    await act(async () => latest.handleDeleteFromInspector());
    expect(onDeleteBlocks).toHaveBeenCalledWith([0, 1]);
    expect(onDeleteBlock).toHaveBeenCalledTimes(1);

    const preset: StylePreset = {
      id: 'civic',
      name: 'Civic',
      description: '',
      badge: '',
      apply: () => ({ customClasses: 'preset-class' }),
    };
    await render(baseOptions({ updateStyles }));
    await act(async () => latest.handleApplyPreset(preset));
    expect(updateStyles).toHaveBeenCalledWith(expect.any(Function));
    const merge = vi.mocked(updateStyles).mock.calls.at(-1)?.[0] as (
      previous: VisualComposerStyles
    ) => VisualComposerStyles;
    expect(merge(DEFAULT_VC_STYLES).customClasses).toContain('preset-class');
    expect(toastSuccess).toHaveBeenCalledWith('Applied Civic preset');

    await act(async () => latest.handleResetStyles());
    const reset = vi.mocked(updateStyles).mock.calls.at(-1)?.[0] as (
      previous: VisualComposerStyles
    ) => VisualComposerStyles;
    const resetStyles = reset({ ...DEFAULT_VC_STYLES, anchorId: 'hero', customClasses: 'x' });
    expect(resetStyles.anchorId).toBe('hero');
    expect(resetStyles.customClasses).toBe('');
    expect(toastSuccess).toHaveBeenCalledWith('Design reset — anchor id kept');
  });
});
