import type { VisualComposerStyles } from '@/types/unified';

/**
 * The canonical list of nested style groups in a composer draft.
 *
 * These are the only keys whose values are objects that callers merge field by
 * field. Scalar design fields (`shadow`, `anchorId`, `customClasses`, ...) are
 * patched directly on the top-level styles object.
 */
export const COMPOSER_STYLE_GROUPS = [
  'margin',
  'padding',
  'section',
  'typography',
  'border',
  'background',
  'layout',
  'effects',
  'motion',
  'transform',
  'responsive',
] as const;

export type ComposerStyleGroupKey = (typeof COMPOSER_STYLE_GROUPS)[number];

export type ComposerStylePatch = Partial<VisualComposerStyles>;

export type ComposerStyleMergePatch = Omit<ComposerStylePatch, ComposerStyleGroupKey> & {
  [K in ComposerStyleGroupKey]?: Partial<NonNullable<VisualComposerStyles[K]>>;
};

export type ComposerStyleGroupPatch<K extends ComposerStyleGroupKey> = Partial<
  NonNullable<VisualComposerStyles[K]>
>;

/**
 * The shared immutable style-update rules for the visual composer studios.
 *
 * Studio controls previously repeated the same nested object-spread shape in
 * every onChange handler: `{ ...styles, typography: { ...styles.typography,
 * fontSize: val } }`. This module owns the draft merge rules those controls
 * share:
 *
 * - `patchComposerStyles` shallowly merges a top-level patch into the draft,
 *   matching the existing object-spread semantics for scalar fields and whole
 *   group replacements;
 * - `patchComposerStyleGroup` merges a partial patch into one nested group
 *   while preserving that group's sibling fields and every other draft field;
 * - `mergeComposerStyleGroups` shallowly applies a top-level patch and then
 *   merges only the caller-named groups from the patch over the existing
 *   group, for callers whose update deliberately combines both behaviors (the
 *   section preset overlays name `['section']`, or `['responsive', 'section']`;
 *   the JSON design import names its nine groups while `margin` and `padding`
 *   keep top-level replacement);
 * - `COMPOSER_STYLE_GROUPS` enumerates the eleven nested groups for callers
 *   that intentionally merge all of them.
 *
 * The helpers are pure: they return a new top-level object and never mutate
 * the draft or the patch. Missing patch fields and keys explicitly set to
 * `undefined` keep ordinary object-spread behavior. The group-merge helpers
 * treat an absent optional group such as `transform` as an empty object.
 *
 * Does not own:
 * - the `VisualComposerStyles` shape, defaults, presets or option data
 *   (`src/types/visual-composer.ts`, `src/components/visual-edit/composer/constants.ts`);
 * - React state ownership, functional versus value updater timing or the
 *   `setStyles`/`updateStyles` dispatch itself (each studio and
 *   `VisualComposerInspector` call the helper and pass its result to their
 *   existing setter);
 * - class-name compilation, block serialization, clipboard storage and its
 *   shallow snapshot (`getStylesClipboard`/`setStylesClipboard` in
 *   `composer/constants.ts`), undo history or whole-style transfer/reset
 *   (`compiler.ts`, `composer-style-model.ts`, `useComposerDraftSession.ts` and
 *   `composer-style-transfer.ts` own those actions); design JSON export/import
 *   and its validation (`composer-design-json.ts`);
 * - studio controls, labels, markup, previews, preset side effects/toasts,
 *   persistence, saving, authorization, routes or navigation.
 */
export function patchComposerStyles(
  styles: VisualComposerStyles,
  patch: ComposerStylePatch
): VisualComposerStyles {
  return { ...styles, ...patch };
}

export function patchComposerStyleGroup<K extends ComposerStyleGroupKey>(
  styles: VisualComposerStyles,
  group: K,
  patch: ComposerStyleGroupPatch<K>
): VisualComposerStyles {
  const next = { ...styles };
  Object.assign(next, {
    [group]: {
      ...styles[group],
      ...patch,
    },
  });
  return next;
}

export function mergeComposerStyleGroups(
  styles: VisualComposerStyles,
  patch: ComposerStyleMergePatch,
  groups: readonly ComposerStyleGroupKey[]
): VisualComposerStyles {
  // A partial group is valid input only when that group is named in `groups`;
  // the loop below replaces every named group with the full merged object.
  const next = { ...styles, ...patch } as VisualComposerStyles;
  for (const group of groups) {
    Object.assign(next, {
      [group]: {
        ...styles[group],
        ...patch[group],
      },
    });
  }
  return next;
}
