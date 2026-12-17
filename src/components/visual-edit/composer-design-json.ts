import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import type { VisualComposerStyles } from '@/types/unified';
import { type ComposerStyleGroupKey, mergeComposerStyleGroups } from './composer/style-updates';

/** The nine nested groups design JSON merges; margin and padding replace wholesale. */
const COMPOSER_DESIGN_IMPORT_GROUPS = [
  'section',
  'typography',
  'border',
  'background',
  'layout',
  'effects',
  'motion',
  'transform',
  'responsive',
] as const satisfies readonly ComposerStyleGroupKey[];

/**
 * Design JSON exchange for the visual composer inspector.
 *
 * Owns exporting the active draft as pretty-printed JSON into the Code tab
 * draft (and trying the browser clipboard, with its success and fallback
 * toasts), and importing a JSON draft into the style object. Import selects a
 * string argument over the current draft, rejects missing/blank input with
 * `Please paste valid JSON configuration first`, rejects malformed JSON with
 * `Invalid JSON design format`, silently ignores valid non-object JSON, and on
 * a non-null object merges the nine named groups through
 * `mergeComposerStyleGroups` while leaving margin/padding and scalar fields to
 * top-level replacement.
 *
 * Does not own `jsonConfigDraft` React state, the textarea/studio markup, the
 * JSON formatting/copy-draft helpers in `CodeJsonExchangeStudio`, the merge
 * implementations (`composer/style-updates.ts`), defaults or style shape,
 * clipboard storage for block styles (`composer-style-transfer.ts`), apply/save,
 * persistence, authorization, routes or navigation.
 */
export function exportComposerDesignJson(
  styles: VisualComposerStyles,
  setJsonConfigDraft: (draft: string) => void
): void {
  const jsonStr = JSON.stringify(styles, null, 2);
  setJsonConfigDraft(jsonStr);
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard
      .writeText(jsonStr)
      .then(() => {
        toast.success('Design configuration copied to clipboard as JSON');
      })
      .catch(() => {
        toast.success('Design configuration generated in Code tab');
      });
  } else {
    toast.success('Design configuration generated in Code tab');
  }
}

export function importComposerDesignJson(
  rawJson: unknown,
  jsonConfigDraft: string,
  updateStyles: Dispatch<SetStateAction<VisualComposerStyles>>
): void {
  const toParse = typeof rawJson === 'string' ? rawJson : jsonConfigDraft;
  if (!toParse || typeof toParse !== 'string' || !toParse.trim()) {
    toast.error('Please paste valid JSON configuration first');
    return;
  }
  try {
    const parsed = JSON.parse(toParse);
    if (typeof parsed === 'object' && parsed !== null) {
      updateStyles((previous) =>
        mergeComposerStyleGroups(previous, parsed, COMPOSER_DESIGN_IMPORT_GROUPS)
      );
      toast.success('Design configuration imported successfully');
    }
  } catch {
    toast.error('Invalid JSON design format');
  }
}
