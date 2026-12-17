// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VC_STYLES,
  getStylesClipboard,
  setStylesClipboard,
} from '@/components/visual-edit/composer/constants';
import {
  copyComposerStyles,
  pasteComposerStyles,
  resetComposerStyles,
} from '@/components/visual-edit/composer-style-transfer';
import type { VisualComposerStyles } from '@/types/unified';

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({
  toast: { success: toastSuccess, error: toastError },
}));

function makeStyles(overrides: Partial<VisualComposerStyles> = {}): VisualComposerStyles {
  return { ...structuredClone(DEFAULT_VC_STYLES), ...overrides };
}

describe('composer style transfer', () => {
  beforeEach(() => {
    toastSuccess.mockReset();
    toastError.mockReset();
  });

  it('reports an empty clipboard without updating styles', async () => {
    vi.resetModules();
    const fresh = await import('@/components/visual-edit/composer-style-transfer');
    const updateStyles = vi.fn();

    fresh.pasteComposerStyles(updateStyles);

    expect(updateStyles).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith('Clipboard is empty. Copy styles from a block first.');
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('snapshots styles into the shared clipboard, marks copied, then reports success', () => {
    const styles = makeStyles({
      anchorId: 'rally',
      customClasses: 'keep-me',
      shadow: 'shadow-md',
    });
    const expected = structuredClone(styles);
    const onCopiedChange = vi.fn(() => {
      expect(getStylesClipboard()).toEqual(expected);
      expect(getStylesClipboard()).not.toBe(styles);
    });

    copyComposerStyles(styles, onCopiedChange);

    styles.anchorId = 'changed-after-copy';
    expect(onCopiedChange).toHaveBeenCalledTimes(1);
    expect(onCopiedChange).toHaveBeenCalledWith(true);
    expect(onCopiedChange.mock.invocationCallOrder[0]).toBeLessThan(
      toastSuccess.mock.invocationCallOrder[0]
    );
    expect(getStylesClipboard()).toEqual(expected);
    expect(getStylesClipboard()?.anchorId).toBe('rally');
    expect(getStylesClipboard()?.customClasses).toBe('keep-me');
    expect(getStylesClipboard()?.shadow).toBe('shadow-md');
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Block styles copied to clipboard');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('pastes a fresh top-level copy of the clipboard styles into the draft', () => {
    const copied = makeStyles({
      anchorId: 'copied-anchor',
      customClasses: 'pasted-class',
      customStyle: 'color: red;',
      shadow: 'shadow-lg',
    });
    setStylesClipboard(copied);
    const updateStyles = vi.fn();

    pasteComposerStyles(updateStyles);

    expect(updateStyles).toHaveBeenCalledTimes(1);
    const pasted = updateStyles.mock.calls[0]?.[0] as VisualComposerStyles;
    expect(pasted).toEqual(copied);
    expect(pasted).not.toBe(copied);
    expect(pasted).not.toBe(getStylesClipboard());
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Styles pasted to active block');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('resets to defaults while preserving the anchor id and clearing custom code fields', () => {
    const updateStyles = vi.fn();
    const previous = makeStyles({
      anchorId: 'rally-info',
      customClasses: 'remove-me',
      customStyle: 'color: red;',
      shadow: 'shadow-xl',
    });

    resetComposerStyles(updateStyles);

    expect(updateStyles).toHaveBeenCalledTimes(1);
    const updater = updateStyles.mock.calls[0]?.[0] as (
      current: VisualComposerStyles
    ) => VisualComposerStyles;
    expect(typeof updater).toBe('function');

    const next = updater(previous);
    expect(next).toEqual({ ...DEFAULT_VC_STYLES, anchorId: 'rally-info' });
    expect(next).not.toBe(previous);
    expect(next.anchorId).toBe('rally-info');
    expect(next.customClasses).toBe(DEFAULT_VC_STYLES.customClasses);
    expect(next.customStyle).toBe(DEFAULT_VC_STYLES.customStyle);
    expect(next.shadow).toBe(DEFAULT_VC_STYLES.shadow);
    expect(previous.shadow).toBe('shadow-xl');

    expect(updater({ ...previous, anchorId: '' }).anchorId).toBe('');
    expect(updateStyles.mock.invocationCallOrder[0]).toBeLessThan(
      toastSuccess.mock.invocationCallOrder[0]
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design reset — anchor id kept');
    expect(toastError).not.toHaveBeenCalled();
  });
});
