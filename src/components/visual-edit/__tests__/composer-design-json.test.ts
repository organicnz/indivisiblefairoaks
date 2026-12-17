// @vitest-environment jsdom-same-realm
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VC_STYLES } from '@/components/visual-edit/composer/constants';
import {
  exportComposerDesignJson,
  importComposerDesignJson,
} from '@/components/visual-edit/composer-design-json';
import type { VisualComposerStyles } from '@/types/unified';

const toastSuccess = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('sonner', () => ({
  toast: { success: toastSuccess, error: toastError },
}));

function makeStyles(overrides: Partial<VisualComposerStyles> = {}): VisualComposerStyles {
  return { ...structuredClone(DEFAULT_VC_STYLES), ...overrides };
}

function stubClipboard(writeText?: (text: string) => Promise<void>): void {
  vi.stubGlobal('navigator', { clipboard: writeText ? { writeText } : undefined });
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('composer design JSON', () => {
  beforeEach(() => {
    toastSuccess.mockReset();
    toastError.mockReset();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('writes pretty JSON into the draft and falls back when navigator is unavailable', () => {
    const styles = makeStyles({
      anchorId: 'exported',
      customClasses: 'export-class',
      shadow: 'shadow-lg',
    });
    const setDraft = vi.fn();
    vi.stubGlobal('navigator', undefined);

    exportComposerDesignJson(styles, setDraft);

    const expected = JSON.stringify(styles, null, 2);
    expect(setDraft).toHaveBeenCalledTimes(1);
    expect(setDraft).toHaveBeenCalledWith(expected);
    expect(setDraft.mock.invocationCallOrder[0]).toBeLessThan(
      toastSuccess.mock.invocationCallOrder[0]
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration generated in Code tab');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('falls back when the browser clipboard is missing', () => {
    const setDraft = vi.fn();
    stubClipboard(undefined);

    exportComposerDesignJson(makeStyles({ anchorId: 'no-clipboard' }), setDraft);

    expect(setDraft).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration generated in Code tab');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('falls back when the browser clipboard has no writeText method', () => {
    vi.stubGlobal('navigator', { clipboard: {} });
    const setDraft = vi.fn();

    exportComposerDesignJson(makeStyles({ anchorId: 'no-write-text' }), setDraft);

    expect(setDraft).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration generated in Code tab');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('copies pretty JSON to the browser clipboard and reports copy success after resolution', async () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    stubClipboard(writeText);
    const styles = makeStyles({ anchorId: 'clipboard-export' });
    const setDraft = vi.fn();

    exportComposerDesignJson(styles, setDraft);

    const expected = JSON.stringify(styles, null, 2);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(expected);
    expect(setDraft).toHaveBeenCalledWith(expected);
    expect(toastSuccess).not.toHaveBeenCalled();

    await flushPromises();

    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration copied to clipboard as JSON');
    expect(toastSuccess).not.toHaveBeenCalledWith('Design configuration generated in Code tab');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('falls back with success copy when browser clipboard writing rejects', async () => {
    const writeText = vi.fn((_text: string) => Promise.reject(new Error('denied')));
    stubClipboard(writeText);
    const setDraft = vi.fn();

    exportComposerDesignJson(makeStyles({ anchorId: 'rejected-export' }), setDraft);

    await flushPromises();

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(setDraft).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration generated in Code tab');
    expect(toastSuccess).not.toHaveBeenCalledWith(
      'Design configuration copied to clipboard as JSON'
    );
    expect(toastError).not.toHaveBeenCalled();
  });

  it('rejects blank, whitespace-only and missing JSON drafts without updating styles', () => {
    const updateStyles = vi.fn();
    const validDraft = JSON.stringify({ anchorId: 'draft' });

    for (const [rawJson, draft] of [
      [undefined, ''],
      [undefined, '  \n\t '],
      ['', validDraft],
      ['   ', validDraft],
      [{ type: 'click' }, ''],
    ] as Array<[unknown, string]>) {
      toastSuccess.mockClear();
      toastError.mockClear();

      importComposerDesignJson(rawJson, draft, updateStyles);

      expect(updateStyles).not.toHaveBeenCalled();
      expect(toastError).toHaveBeenCalledTimes(1);
      expect(toastError).toHaveBeenCalledWith('Please paste valid JSON configuration first');
      expect(toastSuccess).not.toHaveBeenCalled();
    }
  });

  it('rejects malformed JSON with the invalid-format error and leaves styles untouched', () => {
    const updateStyles = vi.fn();

    importComposerDesignJson(undefined, '{invalid', updateStyles);

    expect(updateStyles).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith('Invalid JSON design format');
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('silently ignores valid non-object JSON values', () => {
    const updateStyles = vi.fn();

    for (const raw of ['null', '42', '"text"', 'true']) {
      toastSuccess.mockClear();
      toastError.mockClear();

      importComposerDesignJson(raw, 'ignored draft', updateStyles);

      expect(updateStyles).not.toHaveBeenCalled();
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();
    }
  });

  it('prefers a string argument over the draft and falls back to the draft for non-strings', () => {
    const updateStyles = vi.fn();

    importComposerDesignJson('{"anchorId":"from-raw"}', '{invalid draft', updateStyles);

    expect(updateStyles).toHaveBeenCalledTimes(1);
    const updater = updateStyles.mock.calls[0]?.[0] as (
      previous: VisualComposerStyles
    ) => VisualComposerStyles;
    expect(updater(makeStyles()).anchorId).toBe('from-raw');
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration imported successfully');

    toastSuccess.mockClear();
    toastError.mockClear();
    const secondUpdate = vi.fn();
    importComposerDesignJson({ type: 'click' }, '  {"anchorId":"from-draft"}  ', secondUpdate);
    expect(secondUpdate).toHaveBeenCalledTimes(1);
    const secondUpdater = secondUpdate.mock.calls[0]?.[0] as (
      previous: VisualComposerStyles
    ) => VisualComposerStyles;
    expect(secondUpdater(makeStyles()).anchorId).toBe('from-draft');
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration imported successfully');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('merges the nine named groups, replaces margin/padding, and keeps untouched siblings', () => {
    const previous = makeStyles({
      anchorId: 'prev-anchor',
      customClasses: 'prev-class',
      customStyle: 'color: blue;',
      margin: { top: 'my-2', bottom: 'mb-2', left: 'ml-2', right: 'mr-2' },
      padding: { top: 'p-2', bottom: 'pb-2', left: 'pl-2', right: 'pr-2' },
      section: { ...DEFAULT_VC_STYLES.section, background: 'bg-slate-900' },
      typography: { ...DEFAULT_VC_STYLES.typography, fontWeight: 'font-bold' },
      layout: { ...DEFAULT_VC_STYLES.layout, maxWidth: 'max-w-2xl' },
    });
    const patch = {
      anchorId: 'imported-anchor',
      margin: { top: 'my-12' },
      padding: { top: 'p-10' },
      section: { background: 'bg-navy-950 text-white' },
      typography: { fontSize: 'text-5xl' },
      border: { radius: 'rounded-3xl' },
      background: { preset: 'bg-slate-900/60' },
      layout: { display: 'flex' },
      effects: { opacity: 'opacity-80' },
      motion: { duration: 'duration-300' },
      transform: { rotate: 'rotate-6' },
      responsive: { hideMobile: true },
      customStyle: 'color: inherit;',
    };
    const updateStyles = vi.fn();

    importComposerDesignJson(undefined, JSON.stringify(patch), updateStyles);

    expect(updateStyles).toHaveBeenCalledTimes(1);
    const updater = updateStyles.mock.calls[0]?.[0] as (
      current: VisualComposerStyles
    ) => VisualComposerStyles;
    const next = updater(previous);

    expect(next.anchorId).toBe('imported-anchor');
    expect(next.margin).toEqual({ top: 'my-12' });
    expect(next.padding).toEqual({ top: 'p-10' });
    expect(next.section.background).toBe('bg-navy-950 text-white');
    expect(next.section.containerWidth).toBe(previous.section.containerWidth);
    expect(next.typography.fontSize).toBe('text-5xl');
    expect(next.typography.fontWeight).toBe('font-bold');
    expect(next.border.radius).toBe('rounded-3xl');
    expect(next.border.width).toBe(DEFAULT_VC_STYLES.border.width);
    expect(next.background.preset).toBe('bg-slate-900/60');
    expect(next.background.blur).toBe(DEFAULT_VC_STYLES.background.blur);
    expect(next.layout.display).toBe('flex');
    expect(next.layout.maxWidth).toBe('max-w-2xl');
    expect(next.effects.opacity).toBe('opacity-80');
    expect(next.effects.backdropBlur).toBe(DEFAULT_VC_STYLES.effects.backdropBlur);
    expect(next.motion.duration).toBe('duration-300');
    expect(next.motion.entrance).toBe(DEFAULT_VC_STYLES.motion.entrance);
    expect(next.transform?.rotate).toBe('rotate-6');
    expect(next.transform?.scale).toBe(DEFAULT_VC_STYLES.transform?.scale);
    expect(next.responsive.hideMobile).toBe(true);
    expect(next.responsive.hideTablet).toBe(DEFAULT_VC_STYLES.responsive.hideTablet);
    expect(next.customStyle).toBe('color: inherit;');
    expect(next.customClasses).toBe('prev-class');

    expect(previous.anchorId).toBe('prev-anchor');
    expect(previous.margin).toEqual({
      top: 'my-2',
      bottom: 'mb-2',
      left: 'ml-2',
      right: 'mr-2',
    });
    expect(updateStyles.mock.invocationCallOrder[0]).toBeLessThan(
      toastSuccess.mock.invocationCallOrder[0]
    );
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration imported successfully');
    expect(toastError).not.toHaveBeenCalled();
  });

  it('treats a JSON array as object input without changing styles', () => {
    const updateStyles = vi.fn();
    const previous = makeStyles();

    importComposerDesignJson('[]', '', updateStyles);

    expect(updateStyles).toHaveBeenCalledTimes(1);
    const updater = updateStyles.mock.calls[0]?.[0] as (
      current: VisualComposerStyles
    ) => VisualComposerStyles;
    const next = updater(previous);
    expect(next).toEqual(previous);
    expect(next).not.toBe(previous);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration imported successfully');
    expect(toastError).not.toHaveBeenCalled();
  });
});
