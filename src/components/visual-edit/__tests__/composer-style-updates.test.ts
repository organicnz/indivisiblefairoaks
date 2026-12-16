// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_VC_STYLES } from '@/components/visual-edit/composer/constants';
import {
  COMPOSER_STYLE_GROUPS,
  type ComposerStyleGroupKey,
  type ComposerStyleMergePatch,
  mergeComposerStyleGroups,
  patchComposerStyleGroup,
  patchComposerStyles,
} from '@/components/visual-edit/composer/style-updates';
import type { VisualComposerStyles } from '@/types/unified';

function makeStyles(): VisualComposerStyles {
  return structuredClone(DEFAULT_VC_STYLES);
}

const GROUP_PATCHES: Record<ComposerStyleGroupKey, Record<string, unknown>> = {
  margin: { top: 'my-12' },
  padding: { left: 'pl-10' },
  section: { sticky: true },
  typography: { fontSize: 'text-4xl' },
  border: { width: 'border-4' },
  background: { gradient: 'bg-gradient-to-r' },
  layout: { width: 'w-1/2' },
  effects: { backdropBlur: 'backdrop-blur-lg' },
  motion: { duration: 'duration-700' },
  transform: { rotate: 'rotate-3' },
  responsive: { hideMobile: true },
};

const applyGroup = patchComposerStyleGroup as (
  styles: VisualComposerStyles,
  group: ComposerStyleGroupKey,
  patch: Record<string, unknown>
) => VisualComposerStyles;

describe('composer style updates', () => {
  it('pins the canonical nested style groups in their public order', () => {
    expect(COMPOSER_STYLE_GROUPS).toEqual([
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
    ]);
  });

  it('shallowly patches top-level fields and whole groups without mutating the draft', () => {
    const styles = makeStyles();
    const before = structuredClone(styles);
    const beforeTypography = styles.typography;

    const next = patchComposerStyles(styles, {
      anchorId: 'section-cta',
      shadow: 'shadow-xl',
      customClasses: '',
      badgeText: undefined,
      border: { ...styles.border, width: 'border-2' },
    });

    expect(next).not.toBe(styles);
    expect(next.anchorId).toBe('section-cta');
    expect(next.shadow).toBe('shadow-xl');
    expect(next.customClasses).toBe('');
    expect(next.badgeText).toBeUndefined();
    expect(next.border).not.toBe(styles.border);
    expect(next.border.width).toBe('border-2');
    expect(next.border.radius).toBe(styles.border.radius);
    expect(next.margin).toBe(styles.margin);
    expect(next.typography).toBe(beforeTypography);
    expect(styles).toEqual(before);
    expect('badgeText' in next).toBe(true);
  });

  it('replaces a whole top-level group with the supplied group object', () => {
    const styles = makeStyles();
    const replacementBorder: VisualComposerStyles['border'] = {
      ...styles.border,
      width: 'border-0',
      style: 'none',
      radius: 'rounded-none',
    };
    const next = patchComposerStyles(styles, { border: replacementBorder });

    expect(next.border).toEqual(replacementBorder);
    expect(next.border).not.toBe(styles.border);
    expect(next.border).toBe(replacementBorder);
    expect(next.margin).toBe(styles.margin);
    expect(next.typography).toBe(styles.typography);
  });

  it('keeps a partial top-level group replacement semantics for unlisted groups', () => {
    const styles = makeStyles();
    styles.margin = { top: 'my-2', bottom: 'mb-2', left: 'ml-2', right: 'mr-2' };
    styles.anchorId = 'keep-anchor';
    const before = structuredClone(styles);

    const next = mergeComposerStyleGroups(styles, { margin: { top: 'my-12' } }, ['section']);

    expect(next.margin).toEqual({ top: 'my-12' });
    expect(next.section).toEqual(styles.section);
    expect(next.anchorId).toBe('keep-anchor');
    expect(styles).toEqual(before);
  });

  it('keeps an explicit undefined scalar and group field with object-spread semantics', () => {
    const styles = makeStyles();
    styles.anchorId = 'kept-anchor';
    const typographySibling = styles.typography.fontFamily;

    const nextScalar = patchComposerStyles(styles, { anchorId: undefined });
    expect(nextScalar.anchorId).toBeUndefined();
    expect(styles.anchorId).toBe('kept-anchor');

    const nextField = patchComposerStyleGroup(styles, 'typography', {
      fontSize: undefined,
    });
    expect(nextField.typography.fontSize).toBeUndefined();
    expect(nextField.typography.fontFamily).toBe(typographySibling);
    expect(styles.typography.fontSize).toBe('text-base');
  });

  for (const group of COMPOSER_STYLE_GROUPS) {
    it(`merges only the ${group} group and preserves its siblings and every other draft field`, () => {
      const styles = makeStyles();
      styles.anchorId = 'keep-anchor';
      const before = structuredClone(styles);
      const patch = GROUP_PATCHES[group];
      const originalGroup = styles[group] as Record<string, unknown>;
      const siblingKey = Object.keys(originalGroup).find((key) => !(key in patch));
      expect(siblingKey).toBeDefined();
      const otherGroup: ComposerStyleGroupKey = group === 'typography' ? 'layout' : 'typography';

      const next = applyGroup(styles, group, patch);

      expect(next).not.toBe(styles);
      expect(next[group]).not.toBe(originalGroup);
      expect(next[group]).toMatchObject(patch);
      expect((next[group] as Record<string, unknown>)[siblingKey!]).toEqual(
        originalGroup[siblingKey!]
      );
      expect(next[otherGroup]).toBe(styles[otherGroup]);
      expect(next.anchorId).toBe('keep-anchor');
      expect(styles).toEqual(before);
      expect(patch).toEqual(GROUP_PATCHES[group]);
    });
  }

  it('treats an absent optional transform group as an empty object', () => {
    const styles = makeStyles();
    delete styles.transform;
    const next = patchComposerStyleGroup(styles, 'transform', {
      rotate: 'rotate-6',
      scale: 'scale-105',
    });

    expect(next.transform).toEqual({ rotate: 'rotate-6', scale: 'scale-105' });
    expect(styles.transform).toBeUndefined();
    expect(next.typography).toBe(styles.typography);

    const untouched = patchComposerStyleGroup(styles, 'transform', {});
    expect(untouched.transform).toEqual({});
  });

  it('keeps the same group reference untouched when an empty group patch is applied to an existing group', () => {
    const styles = makeStyles();
    const next = patchComposerStyleGroup(styles, 'section', {});

    expect(next.section).toEqual(styles.section);
    expect(next.section).not.toBe(styles.section);
  });

  it('merges every canonical group when the caller names them all, preserving each group sibling', () => {
    const styles = makeStyles();
    styles.anchorId = 'keep-anchor';
    const before = structuredClone(styles);
    const patch = Object.fromEntries(
      COMPOSER_STYLE_GROUPS.map((group) => [group, GROUP_PATCHES[group]])
    ) as Record<ComposerStyleGroupKey, Record<string, unknown>>;

    const next = mergeComposerStyleGroups(
      styles,
      patch as ComposerStyleMergePatch,
      COMPOSER_STYLE_GROUPS
    );

    for (const group of COMPOSER_STYLE_GROUPS) {
      expect(next[group]).not.toBe(styles[group]);
      expect(next[group]).toMatchObject(GROUP_PATCHES[group]);
    }
    expect(next.typography.fontFamily).toBe(styles.typography.fontFamily);
    expect(next.section.background).toBe(styles.section.background);
    expect(next.anchorId).toBe('keep-anchor');
    expect(styles).toEqual(before);
  });

  it('merges only the named groups and applies other patch keys as top-level replacement', () => {
    const styles = makeStyles();
    styles.anchorId = 'keep-anchor';
    const before = structuredClone(styles);
    const patch = {
      typography: { fontSize: 'text-5xl' },
      section: { sticky: true },
      anchorId: 'from-patch',
      shadow: 'shadow-2xl',
    };

    const next = mergeComposerStyleGroups(styles, patch, ['section']);

    expect(next.section.sticky).toBe(true);
    expect(next.section.background).toBe(styles.section.background);
    expect(next.typography).toEqual({ fontSize: 'text-5xl' });
    expect(next.typography.fontFamily).toBeUndefined();
    expect(next.anchorId).toBe('from-patch');
    expect(next.shadow).toBe('shadow-2xl');
    expect(next.layout).toBe(styles.layout);
    expect(styles).toEqual(before);
    expect(patch).toEqual({
      typography: { fontSize: 'text-5xl' },
      section: { sticky: true },
      anchorId: 'from-patch',
      shadow: 'shadow-2xl',
    });
  });

  it('preserves an existing listed group when the patch omits that group', () => {
    const styles = makeStyles();
    const next = mergeComposerStyleGroups(styles, { anchorId: 'only-scalar' }, [
      'typography',
      'section',
      'transform',
    ]);

    expect(next.typography).toEqual(styles.typography);
    expect(next.section).toEqual(styles.section);
    expect(next.transform).toEqual(styles.transform);
    expect(next.typography).not.toBe(styles.typography);
    expect(next.anchorId).toBe('only-scalar');
    expect(next.margin).toBe(styles.margin);
  });

  it('treats an absent listed transform group as empty when merging', () => {
    const styles = makeStyles();
    delete styles.transform;

    const next = mergeComposerStyleGroups(styles, { transform: { rotate: 'rotate-2' } }, [
      'transform',
    ]);

    expect(next.transform).toEqual({ rotate: 'rotate-2' });
    expect(styles.transform).toBeUndefined();
  });
});
