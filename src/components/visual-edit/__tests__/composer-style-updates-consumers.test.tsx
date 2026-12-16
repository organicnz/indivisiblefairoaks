// @vitest-environment jsdom-same-realm
import { act, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MotionAdvancedStudio,
  MotionEntranceStudio,
  MotionHoverStudio,
  MotionTimingStudio,
} from '@/components/visual-edit/composer/AdvancedMotionStudio';
import { BlockBackgroundStudio } from '@/components/visual-edit/composer/BlockBackgroundStudio';
import { BordersStudio } from '@/components/visual-edit/composer/BordersStudio';
import {
  BoxModelSpacingStudio,
  MultiColumnLayoutStudio,
  ResponsiveVisibilityStudio,
} from '@/components/visual-edit/composer/box-model';
import { CSSFiltersStudio } from '@/components/visual-edit/composer/CSSFiltersStudio';
import { CodeCustomStylesStudio } from '@/components/visual-edit/composer/code/CodeCustomStylesStudio';
import { DEFAULT_VC_STYLES } from '@/components/visual-edit/composer/constants';
import {
  DimensionsBehaviorStudio,
  DimensionsFlexStudio,
  DimensionsPositioningStudio,
  DimensionsSizingStudio,
} from '@/components/visual-edit/composer/dimensions';
import { PresetStudio } from '@/components/visual-edit/composer/PresetStudio';
import {
  SectionAdvancedStudio,
  SectionAtmosphereStudio,
  SectionDividersStudio,
  SectionLayoutStudio,
  SectionPresetsStudio,
} from '@/components/visual-edit/composer/section';
import { TransformsStudio } from '@/components/visual-edit/composer/TransformsStudio';
import {
  TypographyEditorialStudio,
  TypographyEffectsStudio,
  TypographyPaletteStudio,
  TypographyScaleStudio,
} from '@/components/visual-edit/composer/TypographyStudio';
import { BoxModelDiagram } from '@/components/visual-edit/composer/ui/BoxModelDiagram';
import { VisualComposerInspector } from '@/components/visual-edit/VisualComposerInspector';
import { applyBlockShell, type Block } from '@/lib/blocks';
import type { VisualComposerStyles } from '@/types/unified';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const toastSuccess = vi.hoisted(() => vi.fn());
const toastInfo = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({
  toast: { success: toastSuccess, info: toastInfo, error: toastError },
}));

type SetStyles = Dispatch<SetStateAction<VisualComposerStyles>>;
type Trigger = (container: HTMLDivElement) => Promise<void> | void;

type Scenario = {
  name: string;
  setup?: (styles: VisualComposerStyles) => void;
  render: (styles: VisualComposerStyles, setStyles: SetStyles) => ReactNode;
  trigger: Trigger;
  assert: (next: VisualComposerStyles, previous: VisualComposerStyles) => void;
};

function makeStyles(): VisualComposerStyles {
  return structuredClone(DEFAULT_VC_STYLES);
}

function setSelectValue(container: HTMLDivElement, id: string, value: string) {
  const select = container.querySelector<HTMLSelectElement>(`#${id}`);
  if (!select) throw new Error(`Missing select #${id}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function setInputValue(container: HTMLDivElement, id: string, value: string) {
  const input = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  if (!input) throw new Error(`Missing input #${id}`);
  const prototype =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function findButton(container: HTMLDivElement, text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
    (candidate) => candidate.textContent?.includes(text)
  );
  if (!button) throw new Error(`Missing button containing "${text}"`);
  return button;
}

const mockBlock: Block = {
  id: 'style-update-block',
  type: 'paragraph',
  html: '<p>Style update consumer</p>',
};

const SCENARIOS: Scenario[] = [
  {
    name: 'BlockBackgroundStudio',
    render: (styles, setStyles) => (
      <BlockBackgroundStudio styles={styles} setStyles={setStyles} bgGradientSelectId="bg-grad" />
    ),
    trigger: async (container) => {
      await act(async () =>
        setSelectValue(
          container,
          'bg-grad',
          'bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-transparent'
        )
      );
    },
    assert: (next, previous) => {
      expect(next.background.gradient).toBe(
        'bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-transparent'
      );
      expect(next.background.preset).toBe(previous.background.preset);
      expect(next.margin).toBe(previous.margin);
    },
  },
  {
    name: 'BordersStudio',
    render: (styles, setStyles) => <BordersStudio styles={styles} setStyles={setStyles} />,
    trigger: async (container) => {
      const toggle = container.querySelector<HTMLButtonElement>(
        '[data-testid="corner-radius-link-toggle"]'
      );
      if (!toggle) throw new Error('Missing radius link toggle');
      await act(async () => toggle.click());
    },
    assert: (next, previous) => {
      expect(next.border.radiusLinked).toBe(false);
      expect(next.border.color).toBe(previous.border.color);
      expect(next.typography).toBe(previous.typography);
    },
  },
  {
    name: 'CSSFiltersStudio',
    render: (styles, setStyles) => (
      <CSSFiltersStudio
        styles={styles}
        setStyles={setStyles}
        effectBackdropBlurSelectId="fx-blur"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'fx-blur', 'backdrop-blur-md'));
    },
    assert: (next, previous) => {
      expect(next.effects.backdropBlur).toBe('backdrop-blur-md');
      expect(next.effects.clipPath).toBe(previous.effects.clipPath);
      expect(next.background).toBe(previous.background);
    },
  },
  {
    name: 'TransformsStudio',
    render: (styles, setStyles) => (
      <TransformsStudio
        styles={styles}
        setStyles={setStyles}
        transformRotateSelectId="transform-rotate"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'transform-rotate', 'rotate-2'));
    },
    assert: (next, previous) => {
      expect(next.transform?.rotate).toBe('rotate-2');
      expect(next.transform?.scale).toBe(previous.transform?.scale);
      expect(next.layout).toBe(previous.layout);
    },
  },
  {
    name: 'BoxModelSpacingStudio (unlinked sides)',
    setup: (styles) => {
      styles.margin = { top: 'my-2', bottom: 'mb-3', left: 'ml-4', right: 'mr-5' };
    },
    render: (styles, setStyles) => (
      <BoxModelSpacingStudio
        styles={styles}
        setStyles={setStyles}
        currentBlock={mockBlock}
        isSidesLinked={false}
        setIsSidesLinked={vi.fn()}
        cycleMarginValue={(current) => current}
        cyclePaddingValue={(current) => current}
        marginSelectId="spacing-margin"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'spacing-margin', 'my-6'));
    },
    assert: (next, previous) => {
      expect(next.margin).toEqual({
        top: 'my-6',
        bottom: 'mb-3',
        left: 'ml-4',
        right: 'mr-5',
      });
      expect(next.padding).toBe(previous.padding);
    },
  },
  {
    name: 'BoxModelSpacingStudio (linked sides)',
    setup: (styles) => {
      styles.margin = { top: 'my-2', bottom: 'mb-3', left: 'ml-4', right: 'mr-5' };
    },
    render: (styles, setStyles) => (
      <BoxModelSpacingStudio
        styles={styles}
        setStyles={setStyles}
        currentBlock={mockBlock}
        isSidesLinked
        setIsSidesLinked={vi.fn()}
        cycleMarginValue={(current) => current}
        cyclePaddingValue={(current) => current}
        marginSelectId="spacing-margin"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'spacing-margin', 'my-6'));
    },
    assert: (next, previous) => {
      expect(next.margin).toEqual({ top: 'my-6', bottom: 'my-6', left: 'my-6', right: 'my-6' });
      expect(next.padding).toBe(previous.padding);
    },
  },
  {
    name: 'BoxModelSpacingStudio (padding unlinked sides)',
    setup: (styles) => {
      styles.padding = { top: 'p-2', bottom: 'pb-3', left: 'pl-4', right: 'pr-5' };
    },
    render: (styles, setStyles) => (
      <BoxModelSpacingStudio
        styles={styles}
        setStyles={setStyles}
        currentBlock={mockBlock}
        isSidesLinked={false}
        setIsSidesLinked={vi.fn()}
        cycleMarginValue={(current) => current}
        cyclePaddingValue={(current) => current}
        paddingSelectId="spacing-padding"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'spacing-padding', 'p-8'));
    },
    assert: (next, previous) => {
      expect(next.padding).toEqual({
        top: 'p-8',
        bottom: 'pb-3',
        left: 'pl-4',
        right: 'pr-5',
      });
      expect(next.margin).toBe(previous.margin);
    },
  },
  {
    name: 'BoxModelSpacingStudio (padding linked sides)',
    setup: (styles) => {
      styles.padding = { top: 'p-2', bottom: 'pb-3', left: 'pl-4', right: 'pr-5' };
    },
    render: (styles, setStyles) => (
      <BoxModelSpacingStudio
        styles={styles}
        setStyles={setStyles}
        currentBlock={mockBlock}
        isSidesLinked
        setIsSidesLinked={vi.fn()}
        cycleMarginValue={(current) => current}
        cyclePaddingValue={(current) => current}
        paddingSelectId="spacing-padding"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'spacing-padding', 'p-8'));
    },
    assert: (next, previous) => {
      expect(next.padding).toEqual({
        top: 'p-8',
        bottom: 'p-8',
        left: 'p-8',
        right: 'p-8',
      });
      expect(next.margin).toBe(previous.margin);
    },
  },
  {
    name: 'MultiColumnLayoutStudio',
    setup: (styles) => {
      styles.layout.maxWidth = 'max-w-2xl';
    },
    render: (styles, setStyles) => (
      <MultiColumnLayoutStudio styles={styles} setStyles={setStyles} />
    ),
    trigger: async (container) => {
      await act(async () => findButton(container, '50 / 50').click());
    },
    assert: (next, previous) => {
      expect(next.layout.columns).toBe('grid grid-cols-1 md:grid-cols-2 gap-6');
      expect(next.layout.maxWidth).toBe('max-w-2xl');
      expect(next.section).toBe(previous.section);
    },
  },
  {
    name: 'ResponsiveVisibilityStudio',
    render: (styles, setStyles) => (
      <ResponsiveVisibilityStudio styles={styles} setStyles={setStyles} />
    ),
    trigger: async (container) => {
      await act(async () => findButton(container, 'Hide Mobile').click());
    },
    assert: (next, previous) => {
      expect(next.responsive.hideMobile).toBe(true);
      expect(next.responsive.hideTablet).toBe(previous.responsive.hideTablet);
      expect(next.section).toBe(previous.section);
    },
  },
  {
    name: 'CodeCustomStylesStudio',
    setup: (styles) => {
      styles.customClasses = 'keep-class';
    },
    render: (styles, setStyles) => (
      <CodeCustomStylesStudio
        styles={styles}
        setStyles={setStyles}
        customStyleInputId="custom-style"
      />
    ),
    trigger: async (container) => {
      await act(async () => setInputValue(container, 'custom-style', 'color: red;'));
    },
    assert: (next, previous) => {
      expect(next.customStyle).toBe('color: red;');
      expect(next.customClasses).toBe('keep-class');
      expect(next.typography).toBe(previous.typography);
    },
  },
  {
    name: 'DimensionsBehaviorStudio',
    setup: (styles) => {
      styles.layout.width = 'w-1/2';
    },
    render: (styles, setStyles) => (
      <DimensionsBehaviorStudio
        styles={styles}
        setStyles={setStyles}
        layoutCursorSelectId="cursor"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'cursor', 'cursor-pointer'));
    },
    assert: (next, previous) => {
      expect(next.layout.cursor).toBe('cursor-pointer');
      expect(next.layout.width).toBe(previous.layout.width);
      expect(next.motion).toBe(previous.motion);
    },
  },
  {
    name: 'DimensionsFlexStudio',
    setup: (styles) => {
      styles.layout.display = 'flex';
      styles.layout.justifyContent = 'justify-between';
    },
    render: (styles, setStyles) => (
      <DimensionsFlexStudio
        styles={styles}
        setStyles={setStyles}
        layoutFlexDirSelectId="flex-dir"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'flex-dir', 'flex-col'));
    },
    assert: (next, previous) => {
      expect(next.layout.flexDirection).toBe('flex-col');
      expect(next.layout.display).toBe(previous.layout.display);
      expect(next.layout.justifyContent).toBe(previous.layout.justifyContent);
    },
  },
  {
    name: 'DimensionsPositioningStudio',
    setup: (styles) => {
      styles.layout.zIndex = 'z-30';
    },
    render: (styles, setStyles) => (
      <DimensionsPositioningStudio
        styles={styles}
        setStyles={setStyles}
        layoutPositionSelectId="position"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'position', 'sticky top-0'));
    },
    assert: (next, previous) => {
      expect(next.layout.position).toBe('sticky top-0');
      expect(next.layout.zIndex).toBe(previous.layout.zIndex);
      expect(next.border).toBe(previous.border);
    },
  },
  {
    name: 'DimensionsSizingStudio',
    setup: (styles) => {
      styles.layout.maxWidth = 'max-w-2xl';
    },
    render: (styles, setStyles) => (
      <DimensionsSizingStudio styles={styles} setStyles={setStyles} layoutWidthSelectId="width" />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'width', 'w-1/2'));
    },
    assert: (next, previous) => {
      expect(next.layout.width).toBe('w-1/2');
      expect(next.layout.maxWidth).toBe(previous.layout.maxWidth);
      expect(next.background).toBe(previous.background);
    },
  },
  {
    name: 'MotionAdvancedStudio',
    setup: (styles) => {
      styles.motion.duration = 'transition-all duration-300';
    },
    render: (styles, setStyles) => (
      <MotionAdvancedStudio styles={styles} setStyles={setStyles} anchorIdInputId="motion-anchor" />
    ),
    trigger: async (container) => {
      await act(async () => findButton(container, '#rally-info').click());
    },
    assert: (next, previous) => {
      expect(next.anchorId).toBe('rally-info');
      expect(next.motion).toBe(previous.motion);
      expect(next.responsive).toBe(previous.responsive);
    },
  },
  {
    name: 'MotionEntranceStudio',
    setup: (styles) => {
      styles.motion.delay = 'delay-100';
    },
    render: (styles, setStyles) => (
      <MotionEntranceStudio
        styles={styles}
        setStyles={setStyles}
        motionEntranceSelectId="entrance"
      />
    ),
    trigger: async (container) => {
      await act(async () =>
        setSelectValue(container, 'entrance', 'animate-in fade-in duration-300')
      );
    },
    assert: (next, previous) => {
      expect(next.motion.entrance).toBe('animate-in fade-in duration-300');
      expect(next.motion.delay).toBe(previous.motion.delay);
      expect(next.transform).toEqual(previous.transform);
    },
  },
  {
    name: 'MotionHoverStudio',
    setup: (styles) => {
      styles.motion.hoverLift = 'hover:-translate-y-1';
    },
    render: (styles, setStyles) => (
      <MotionHoverStudio
        styles={styles}
        setStyles={setStyles}
        motionHoverScaleSelectId="hover-scale"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'hover-scale', 'hover:scale-105'));
    },
    assert: (next, previous) => {
      expect(next.motion.hoverScale).toBe('hover:scale-105');
      expect(next.motion.hoverLift).toBe(previous.motion.hoverLift);
      expect(next.layout).toBe(previous.layout);
    },
  },
  {
    name: 'MotionTimingStudio',
    setup: (styles) => {
      styles.motion.timing = 'ease-out';
    },
    render: (styles, setStyles) => (
      <MotionTimingStudio
        styles={styles}
        setStyles={setStyles}
        motionDurationSelectId="motion-duration"
      />
    ),
    trigger: async (container) => {
      await act(async () =>
        setSelectValue(container, 'motion-duration', 'transition-all duration-300')
      );
    },
    assert: (next, previous) => {
      expect(next.motion.duration).toBe('transition-all duration-300');
      expect(next.motion.timing).toBe(previous.motion.timing);
      expect(next.effects).toBe(previous.effects);
    },
  },
  {
    name: 'SectionAdvancedStudio',
    setup: (styles) => {
      styles.section.background = 'bg-slate-900/40';
    },
    render: (styles, setStyles) => (
      <SectionAdvancedStudio
        styles={styles}
        setStyles={setStyles}
        sectionAnchorIdInputId="section-anchor"
      />
    ),
    trigger: async (container) => {
      const chip = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
        (button) => button.textContent?.trim() === '#mission'
      );
      if (!chip) throw new Error('Missing #mission anchor chip');
      await act(async () => chip.click());
    },
    assert: (next, previous) => {
      expect(next.anchorId).toBe('mission');
      expect(next.section).toBe(previous.section);
      expect(next.responsive).toBe(previous.responsive);
    },
  },
  {
    name: 'SectionAtmosphereStudio',
    setup: (styles) => {
      styles.section.pattern = 'bg-pattern';
    },
    render: (styles, setStyles) => (
      <SectionAtmosphereStudio
        styles={styles}
        setStyles={setStyles}
        sectionBgSelectId="section-bg"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'section-bg', 'bg-card text-foreground'));
    },
    assert: (next, previous) => {
      expect(next.section.background).toBe('bg-card text-foreground');
      expect(next.section.pattern).toBe('');
      expect(next.section.containerWidth).toBe(previous.section.containerWidth);
      expect(next.typography).toBe(previous.typography);
    },
  },
  {
    name: 'SectionDividersStudio',
    setup: (styles) => {
      styles.section.border = 'border-2';
      styles.section.topDivider = 'border-t-4';
    },
    render: (styles, setStyles) => (
      <SectionDividersStudio
        styles={styles}
        setStyles={setStyles}
        sectionRadiusSelectId="section-radius"
      />
    ),
    trigger: async (container) => {
      await act(async () => findButton(container, 'Reset Boundaries').click());
    },
    assert: (next, previous) => {
      expect(next.section).toMatchObject({
        divider: '',
        topDivider: '',
        bottomDivider: '',
        dividerColor: '',
        radius: 'rounded-none',
        border: '',
        shadow: 'shadow-none',
      });
      expect(next.section.containerWidth).toBe(previous.section.containerWidth);
      expect(next.effects).toBe(previous.effects);
    },
  },
  {
    name: 'SectionLayoutStudio',
    setup: (styles) => {
      styles.section.sticky = true;
    },
    render: (styles, setStyles) => (
      <SectionLayoutStudio
        styles={styles}
        setStyles={setStyles}
        sectionRowLayoutSelectId="section-row-layout"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'section-row-layout', 'full-width-bg'));
    },
    assert: (next, previous) => {
      expect(next.section.rowLayout).toBe('full-width-bg');
      expect(next.section.containerWidth).toBe(previous.section.containerWidth);
      expect(next.section.sticky).toBe(previous.section.sticky);
      expect(next.margin).toBe(previous.margin);
    },
  },
  {
    name: 'SectionPresetsStudio',
    setup: (styles) => {
      styles.anchorId = 'keep-anchor';
    },
    render: (styles, setStyles) => <SectionPresetsStudio styles={styles} setStyles={setStyles} />,
    trigger: async (container) => {
      await act(async () => findButton(container, 'Civic Hero Spotlight').click());
    },
    assert: (next, previous) => {
      expect(next.section.themeMode).toBe('dark');
      expect(next.section.background).toBe('bg-blue-950/80');
      expect(next.section.rowLayout).toBe('full-width-bg');
      expect(next.anchorId).toBe('keep-anchor');
      expect(next.margin).toBe(previous.margin);
      expect(toastSuccess).toHaveBeenCalledWith('Applied Civic Hero Spotlight');
    },
  },
  {
    name: 'TypographyEditorialStudio',
    setup: (styles) => {
      styles.typography.fontSize = 'text-2xl';
    },
    render: (styles, setStyles) => (
      <TypographyEditorialStudio
        styles={styles}
        setStyles={setStyles}
        fontStyleSelectId="font-style"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'font-style', 'italic'));
    },
    assert: (next, previous) => {
      expect(next.typography.fontStyle).toBe('italic');
      expect(next.typography.fontSize).toBe(previous.typography.fontSize);
      expect(next.layout).toBe(previous.layout);
    },
  },
  {
    name: 'TypographyEffectsStudio',
    setup: (styles) => {
      styles.typography.fontSize = 'text-2xl';
    },
    render: (styles, setStyles) => (
      <TypographyEffectsStudio
        styles={styles}
        setStyles={setStyles}
        textShadowSelectId="text-shadow"
      />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'text-shadow', 'drop-shadow-md'));
    },
    assert: (next, previous) => {
      expect(next.typography.textShadow).toBe('drop-shadow-md');
      expect(next.typography.fontSize).toBe(previous.typography.fontSize);
      expect(next.effects).toBe(previous.effects);
    },
  },
  {
    name: 'TypographyPaletteStudio',
    setup: (styles) => {
      styles.typography.fontSize = 'text-2xl';
    },
    render: (styles, setStyles) => (
      <TypographyPaletteStudio styles={styles} setStyles={setStyles} />
    ),
    trigger: async (container) => {
      const alignCenter = container.querySelector<HTMLButtonElement>(
        'button svg.lucide-align-center'
      );
      if (!alignCenter?.closest('button')) throw new Error('Missing center alignment button');
      await act(async () => alignCenter.closest<HTMLButtonElement>('button')?.click());
    },
    assert: (next, previous) => {
      expect(next.typography.textAlign).toBe('center');
      expect(next.typography.fontSize).toBe(previous.typography.fontSize);
      expect(next.section).toBe(previous.section);
    },
  },
  {
    name: 'TypographyScaleStudio',
    setup: (styles) => {
      styles.typography.fontFamily = 'font-serif';
    },
    render: (styles, setStyles) => (
      <TypographyScaleStudio styles={styles} setStyles={setStyles} fontSizeSelectId="font-size" />
    ),
    trigger: async (container) => {
      await act(async () => setSelectValue(container, 'font-size', 'text-3xl'));
    },
    assert: (next, previous) => {
      expect(next.typography.fontSize).toBe('text-3xl');
      expect(next.typography.fontFamily).toBe(previous.typography.fontFamily);
      expect(next.border).toBe(previous.border);
    },
  },
];

type BoxSide = 'top' | 'bottom' | 'left' | 'right';
type BoxUpdateGroup = 'margin' | 'padding';

const BOX_DIRECTION_CASES: {
  group: BoxUpdateGroup;
  side: BoxSide;
  title: string;
  pairedSides: readonly BoxSide[];
  axis: 'vertical' | 'horizontal';
  nextValue: string;
  currentValue: (styles: VisualComposerStyles) => string;
}[] = [
  {
    group: 'margin',
    side: 'top',
    title: 'Click to cycle top margin',
    pairedSides: ['bottom'],
    axis: 'vertical',
    nextValue: 'my-6',
    currentValue: (styles) => styles.margin.top,
  },
  {
    group: 'margin',
    side: 'left',
    title: 'Click to cycle left margin',
    pairedSides: ['right'],
    axis: 'horizontal',
    nextValue: 'my-6',
    currentValue: (styles) => styles.margin.left,
  },
  {
    group: 'padding',
    side: 'top',
    title: 'Click to cycle top padding',
    pairedSides: ['bottom', 'left', 'right'],
    axis: 'vertical',
    nextValue: 'p-8',
    currentValue: (styles) => styles.padding.top,
  },
  {
    group: 'padding',
    side: 'left',
    title: 'Click to cycle left padding',
    pairedSides: ['right', 'top', 'bottom'],
    axis: 'horizontal',
    nextValue: 'p-8',
    currentValue: (styles) => styles.padding.left,
  },
  {
    group: 'padding',
    side: 'right',
    title: 'Click to cycle right padding',
    pairedSides: ['left', 'top', 'bottom'],
    axis: 'horizontal',
    nextValue: 'p-8',
    currentValue: (styles) => styles.padding.right,
  },
  {
    group: 'padding',
    side: 'bottom',
    title: 'Click to cycle bottom padding',
    pairedSides: ['top', 'left', 'right'],
    axis: 'vertical',
    nextValue: 'p-8',
    currentValue: (styles) => styles.padding.bottom,
  },
  {
    group: 'margin',
    side: 'right',
    title: 'Click to cycle right margin',
    pairedSides: ['left'],
    axis: 'horizontal',
    nextValue: 'my-6',
    currentValue: (styles) => styles.margin.right,
  },
  {
    group: 'margin',
    side: 'bottom',
    title: 'Click to cycle bottom margin',
    pairedSides: ['top'],
    axis: 'vertical',
    nextValue: 'my-6',
    currentValue: (styles) => styles.margin.bottom,
  },
];

describe('composer style update consumers', () => {
  let container: HTMLDivElement;
  let root: Root;
  let currentStyles: VisualComposerStyles;
  let previousStyles: VisualComposerStyles;
  let setStyles: SetStyles;
  let setStylesMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    currentStyles = makeStyles();
    previousStyles = currentStyles;
    setStylesMock = vi.fn((update: SetStateAction<VisualComposerStyles>) => {
      previousStyles = currentStyles;
      currentStyles = typeof update === 'function' ? update(currentStyles) : update;
    });
    setStyles = setStylesMock as unknown as SetStyles;
    toastSuccess.mockReset();
    toastInfo.mockReset();
    toastError.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const render = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  for (const scenario of SCENARIOS) {
    it(`${scenario.name} wires one immutable draft update and preserves untouched fields`, async () => {
      scenario.setup?.(currentStyles);
      await render(scenario.render(currentStyles, setStyles));

      await scenario.trigger(container);

      expect(setStylesMock).toHaveBeenCalledTimes(1);
      expect(currentStyles).not.toBe(previousStyles);
      scenario.assert(currentStyles, previousStyles);
    });
  }

  it('PresetStudio section templates merge via setStyles when no callback is supplied', async () => {
    const onApplyPreset = vi.fn();
    await render(
      <PresetStudio onApplyPreset={onApplyPreset} styles={currentStyles} setStyles={setStyles} />
    );

    await act(async () => findButton(container, 'Section Templates').click());
    await act(async () => findButton(container, 'Civic Hero Spotlight').click());

    expect(onApplyPreset).not.toHaveBeenCalled();
    expect(setStylesMock).toHaveBeenCalledTimes(1);
    expect(currentStyles.section).toMatchObject({
      containerWidth: 'w-full',
      rowLayout: 'full-width-bg',
      background: 'bg-blue-950/80',
      themeMode: 'dark',
    });
    expect(currentStyles.background).toBe(previousStyles.background);
    expect(toastSuccess).toHaveBeenCalledWith('Applied Civic Hero Spotlight section template');
  });

  it('PresetStudio section templates call the callback instead of merging when supplied', async () => {
    const onApplyPreset = vi.fn();
    const onApplySectionPreset = vi.fn();
    await render(
      <PresetStudio
        onApplyPreset={onApplyPreset}
        onApplySectionPreset={onApplySectionPreset}
        styles={currentStyles}
        setStyles={setStyles}
      />
    );

    await act(async () => findButton(container, 'Section Templates').click());
    await act(async () => findButton(container, 'Civic Hero Spotlight').click());

    expect(onApplySectionPreset).toHaveBeenCalledTimes(1);
    expect(onApplySectionPreset.mock.calls[0]?.[0]?.id).toBe('civic-hero-section');
    expect(setStylesMock).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledWith('Applied Civic Hero Spotlight section template');
  });

  it('PresetStudio section templates fall back to the selection toast when no writer exists', async () => {
    const onApplyPreset = vi.fn();
    await render(<PresetStudio onApplyPreset={onApplyPreset} />);

    await act(async () => findButton(container, 'Section Templates').click());
    await act(async () => findButton(container, 'Civic Hero Spotlight').click());

    expect(onApplyPreset).not.toHaveBeenCalled();
    expect(setStylesMock).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastInfo).toHaveBeenCalledTimes(1);
    expect(toastInfo).toHaveBeenCalledWith('Section template "Civic Hero Spotlight" selected');
  });

  it('SectionAdvancedStudio visibility presets merge both responsive and section without clobbering siblings', async () => {
    currentStyles.section.sticky = true;
    currentStyles.section.background = 'bg-slate-900/40';
    currentStyles.responsive.hideMobile = true;
    await render(
      <SectionAdvancedStudio styles={currentStyles} setStyles={setStyles} compiledClassNames="" />
    );

    const universal = container.querySelector<HTMLButtonElement>(
      '[data-testid="section-vis-preset-universal-all"]'
    );
    const stickyHeader = container.querySelector<HTMLButtonElement>(
      '[data-testid="section-vis-preset-sticky-header-banner"]'
    );
    if (!universal || !stickyHeader) throw new Error('Missing section visibility presets');

    await act(async () => universal.click());
    expect(currentStyles.section.sticky).toBe(false);
    expect(currentStyles.section.background).toBe('bg-slate-900/40');
    expect(currentStyles.responsive).toMatchObject({
      hideMobile: false,
      hideTablet: false,
      hideDesktop: false,
      hidePrint: false,
    });
    expect(currentStyles.margin).toBe(previousStyles.margin);

    await act(async () => stickyHeader.click());
    expect(currentStyles.section.sticky).toBe(true);
    expect(currentStyles.section.background).toBe('bg-slate-900/40');
    expect(currentStyles.responsive.hidePrint).toBe(true);
    expect(currentStyles.layout).toBe(previousStyles.layout);
  });

  it('SectionAdvancedStudio toggles compiledClassNames undefined, empty and present independently', async () => {
    await render(<SectionAdvancedStudio styles={currentStyles} setStyles={setStyles} />);
    expect(container.querySelector('[data-testid="section-advanced-preview-card"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Compiled Classnames Preview');

    await render(
      <SectionAdvancedStudio styles={currentStyles} setStyles={setStyles} compiledClassNames="" />
    );
    expect(container.textContent).toContain('Compiled Classnames Preview');
    expect(container.textContent).toContain('(default section styles)');

    await render(
      <SectionAdvancedStudio
        styles={currentStyles}
        setStyles={setStyles}
        compiledClassNames="max-w-4xl mx-auto"
      />
    );
    expect(container.textContent).toContain('Compiled Classnames Preview');
    expect(container.textContent).toContain('max-w-4xl mx-auto');
  });

  it('MotionAdvancedStudio toggles compiledClassNames undefined, empty and present independently', async () => {
    await render(<MotionAdvancedStudio styles={currentStyles} setStyles={setStyles} />);
    expect(container.textContent).not.toContain('Generated CSS Class Output');
    expect(container.textContent).not.toContain('Compiled Classnames Preview');

    await render(
      <MotionAdvancedStudio styles={currentStyles} setStyles={setStyles} compiledClassNames="" />
    );
    expect(container.textContent).toContain('Generated CSS Class Output');
    expect(container.textContent).toContain('Compiled Classnames Preview');
    expect(container.textContent).toContain('(default block styles)');

    await render(
      <MotionAdvancedStudio
        styles={currentStyles}
        setStyles={setStyles}
        compiledClassNames="flex items-center"
      />
    );
    expect(container.textContent).toContain('Compiled Classnames Preview');
    expect(container.textContent).toContain('flex items-center');
    expect(container.textContent).not.toContain('(default block styles)');
  });

  it('SectionLayoutStudio toggles each section block independently', async () => {
    const markers = [
      { prop: 'showStructure', text: 'Canvas & Container Structure' },
      { prop: 'showSpacing', text: 'Spacing & Geometry' },
      { prop: 'showColumns', text: 'Row Multi-Column Layout' },
    ] as const;

    await render(<SectionLayoutStudio styles={currentStyles} setStyles={setStyles} />);
    for (const marker of markers) {
      expect(container.textContent).toContain(marker.text);
    }

    for (const hidden of markers) {
      const props: Record<string, boolean> = {};
      for (const marker of markers) props[marker.prop] = marker.prop !== hidden.prop;
      await render(
        <SectionLayoutStudio
          styles={currentStyles}
          setStyles={setStyles}
          showStructure={props.showStructure}
          showSpacing={props.showSpacing}
          showColumns={props.showColumns}
        />
      );
      for (const marker of markers) {
        if (marker.prop === hidden.prop) {
          expect(container.textContent).not.toContain(marker.text);
        } else {
          expect(container.textContent).toContain(marker.text);
        }
      }
    }
  });

  it('SectionDividersStudio toggles each section block independently', async () => {
    const markers = [
      { prop: 'showBorders', text: 'Borders, Radius & Glassmorphism' },
      { prop: 'showDividers', text: 'Shape Dividers & Cutouts' },
      { prop: 'showClipping', text: 'Clipping & Stacking Elevation' },
    ] as const;

    await render(<SectionDividersStudio styles={currentStyles} setStyles={setStyles} />);
    for (const marker of markers) {
      expect(container.textContent).toContain(marker.text);
    }

    for (const hidden of markers) {
      const props: Record<string, boolean> = {};
      for (const marker of markers) props[marker.prop] = marker.prop !== hidden.prop;
      await render(
        <SectionDividersStudio
          styles={currentStyles}
          setStyles={setStyles}
          showBorders={props.showBorders}
          showDividers={props.showDividers}
          showClipping={props.showClipping}
        />
      );
      for (const marker of markers) {
        if (marker.prop === hidden.prop) {
          expect(container.textContent).not.toContain(marker.text);
        } else {
          expect(container.textContent).toContain(marker.text);
        }
      }
    }
  });

  it('BoxModelDiagram quick presets replace margin and padding while preserving other groups', async () => {
    currentStyles.margin = { top: 'my-2', bottom: 'mb-2', left: 'ml-2', right: 'mr-2' };
    currentStyles.padding = { top: 'p-2', bottom: 'pb-2', left: 'pl-2', right: 'pr-2' };
    await render(
      <BoxModelDiagram
        styles={currentStyles}
        setStyles={setStyles}
        isSidesLinked={false}
        setIsSidesLinked={vi.fn()}
        cycleMarginValue={(value) => value}
        cyclePaddingValue={(value) => value}
      />
    );

    await act(async () => findButton(container, 'Card').click());

    expect(currentStyles.margin).toEqual({ top: 'my-4', bottom: '', left: '', right: '' });
    expect(currentStyles.padding).toEqual({ top: 'p-6', bottom: '', left: '', right: '' });
    expect(currentStyles.typography).toBe(previousStyles.typography);
  });

  for (const linked of [false, true]) {
    for (const direction of BOX_DIRECTION_CASES) {
      it(`BoxModelDiagram ${direction.title} with ${linked ? 'linked' : 'unlinked'} sides`, async () => {
        currentStyles.margin = { top: 'my-2', bottom: 'mb-3', left: 'ml-4', right: 'mr-5' };
        currentStyles.padding = { top: 'p-2', bottom: 'pb-3', left: 'pl-4', right: 'pr-5' };
        const beforeStyles = structuredClone(currentStyles);
        const beforeMargin = currentStyles.margin;
        const beforePadding = currentStyles.padding;
        const beforeLayout = currentStyles.layout;
        const cycleMarginValue = vi.fn(() => 'my-6');
        const cyclePaddingValue = vi.fn(() => 'p-8');

        await render(
          <BoxModelDiagram
            styles={currentStyles}
            setStyles={setStyles}
            isSidesLinked={linked}
            setIsSidesLinked={vi.fn()}
            cycleMarginValue={cycleMarginValue}
            cyclePaddingValue={cyclePaddingValue}
            currentBlock={linked ? mockBlock : undefined}
          />
        );

        const button = container.querySelector<HTMLButtonElement>(
          `button[title="${direction.title}"]`
        );
        if (!button) throw new Error(`Missing ${direction.title} button`);
        await act(async () => button.click());

        expect(setStylesMock).toHaveBeenCalledTimes(1);
        expect(currentStyles).not.toBe(previousStyles);
        const beforeGroup = beforeStyles[direction.group];
        const expected: Record<BoxSide, string> = {
          top: beforeGroup.top,
          bottom: beforeGroup.bottom,
          left: beforeGroup.left,
          right: beforeGroup.right,
        };
        expected[direction.side] = direction.nextValue;
        if (linked) {
          for (const side of direction.pairedSides) expected[side] = direction.nextValue;
        }
        expect(currentStyles[direction.group]).toEqual(expected);

        const expectedCurrent = direction.currentValue(beforeStyles);
        if (direction.group === 'margin') {
          expect(cycleMarginValue).toHaveBeenCalledTimes(1);
          expect(cycleMarginValue).toHaveBeenCalledWith(expectedCurrent, direction.axis);
          expect(cyclePaddingValue).not.toHaveBeenCalled();
          expect(currentStyles.padding).toBe(beforePadding);
        } else {
          expect(cyclePaddingValue).toHaveBeenCalledTimes(1);
          expect(cyclePaddingValue).toHaveBeenCalledWith(expectedCurrent, direction.axis);
          expect(cycleMarginValue).not.toHaveBeenCalled();
          expect(currentStyles.margin).toBe(beforeMargin);
        }
        expect(currentStyles.layout).toBe(beforeLayout);
      });
    }
  }

  it('VisualComposerInspector applies presets over the existing draft with shallow top-level replacement', async () => {
    const block = applyBlockShell(
      { id: 'preset-block', type: 'heading', level: 2, html: 'Preset' },
      { customClasses: 'keep-class', anchorId: 'keep-anchor', customStyle: 'color: inherit;' }
    );
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={block}
        blockIndex={0}
        onSaveBlock={vi.fn()}
      />
    );

    await act(async () => findButton(container, 'Presets').click());
    await act(async () => findButton(container, 'Civic Gold Callout').click());
    expect(toastSuccess).toHaveBeenCalledWith('Applied Civic Gold Callout preset');

    await act(async () => findButton(container, 'Code').click());
    const anchorInput = container.querySelector<HTMLInputElement>('#block-anchor-id-input');
    const classesInput = container.querySelector<HTMLInputElement>('#block-custom-classes-input');
    const styleInput = container.querySelector<HTMLInputElement>('#block-custom-style-input');
    expect(anchorInput?.value).toBe('keep-anchor');
    expect(classesInput?.value).toBe('keep-class');
    expect(styleInput?.value).toBe('color: inherit;');

    await act(async () => findButton(container, 'Export JSON').click());
    const exported = JSON.parse(
      container.querySelector<HTMLTextAreaElement>('#design-json-config-input')?.value ?? '{}'
    ) as VisualComposerStyles;
    expect(exported.anchorId).toBe('keep-anchor');
    expect(exported.customClasses).toBe('keep-class');
    expect(exported.customStyle).toBe('color: inherit;');
    expect(exported.border).toEqual({
      side: 'all',
      width: 'border-2',
      style: 'solid',
      color: 'border-amber-500/50',
      radius: 'rounded-2xl',
    });
    expect(exported.shadow).toBe('shadow-sm');
  });

  it('VisualComposerInspector imports JSON by merging the nine design groups and keeping margin/padding replacement', async () => {
    currentStyles.margin = { top: 'my-2', bottom: 'mb-2', left: 'ml-2', right: 'mr-2' };
    const block = applyBlockShell(
      { id: 'import-block', type: 'paragraph', html: 'Import' },
      { anchorId: 'original-anchor' }
    );
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={block}
        blockIndex={0}
        onSaveBlock={vi.fn()}
      />
    );

    await act(async () => findButton(container, 'Code').click());
    const textarea = container.querySelector<HTMLTextAreaElement>('#design-json-config-input');
    if (!textarea) throw new Error('Missing JSON textarea');
    const imported = JSON.stringify({
      anchorId: 'imported-anchor',
      margin: { top: 'my-12' },
      section: { background: 'bg-navy-950 text-white' },
      typography: { fontSize: 'text-5xl' },
      transform: { rotate: 'rotate-6' },
    });
    await act(async () => setInputValue(container, 'design-json-config-input', imported));
    await act(async () => findButton(container, 'Import JSON').click());
    expect(toastSuccess).toHaveBeenCalledWith('Design configuration imported successfully');

    await act(async () => findButton(container, 'Export JSON').click());
    const exported = JSON.parse(
      container.querySelector<HTMLTextAreaElement>('#design-json-config-input')?.value ?? '{}'
    ) as VisualComposerStyles;

    expect(exported.anchorId).toBe('imported-anchor');
    expect(exported.margin).toEqual({ top: 'my-12' });
    expect(exported.section.background).toBe('bg-navy-950 text-white');
    expect(exported.section.containerWidth).toBe(DEFAULT_VC_STYLES.section.containerWidth);
    expect(exported.typography.fontSize).toBe('text-5xl');
    expect(exported.typography.fontWeight).toBe(DEFAULT_VC_STYLES.typography.fontWeight);
    expect(exported.transform?.rotate).toBe('rotate-6');
    expect(exported.transform?.scale).toBe(DEFAULT_VC_STYLES.transform?.scale);
    expect(exported.border).toEqual(DEFAULT_VC_STYLES.border);
  });

  it('VisualComposerInspector reports invalid JSON without changing styles', async () => {
    const onSaveBlock = vi.fn();
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={{ id: 'invalid-json-block', type: 'paragraph', html: 'Invalid JSON' }}
        blockIndex={0}
        onSaveBlock={onSaveBlock}
      />
    );

    await act(async () => findButton(container, 'Code').click());
    await act(async () => setInputValue(container, 'design-json-config-input', '{invalid'));
    await act(async () => findButton(container, 'Import JSON').click());

    expect(toastError).toHaveBeenCalledWith('Invalid JSON design format');
    await act(async () => findButton(container, 'Export JSON').click());
    const exported = JSON.parse(
      container.querySelector<HTMLTextAreaElement>('#design-json-config-input')?.value ?? '{}'
    ) as VisualComposerStyles;
    expect(exported.anchorId).toBe(DEFAULT_VC_STYLES.anchorId);
  });

  it('VisualComposerInspector refuses a blank JSON draft without changing styles', async () => {
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={{ id: 'blank-json-block', type: 'paragraph', html: 'Blank JSON' }}
        blockIndex={0}
        onSaveBlock={vi.fn()}
      />
    );

    await act(async () => findButton(container, 'Code').click());
    await act(async () => setInputValue(container, 'design-json-config-input', '   '));
    await act(async () => findButton(container, 'Import JSON').click());

    expect(toastError).toHaveBeenCalledWith('Please paste valid JSON configuration first');
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('VisualComposerInspector ignores valid non-object JSON without changing styles', async () => {
    await render(
      <VisualComposerInspector
        open
        onClose={vi.fn()}
        block={{ id: 'non-object-json-block', type: 'paragraph', html: 'Non-object JSON' }}
        blockIndex={0}
        onSaveBlock={vi.fn()}
      />
    );

    await act(async () => findButton(container, 'Code').click());
    for (const raw of ['null', '42', '"text"', 'true']) {
      toastSuccess.mockClear();
      toastError.mockClear();
      await act(async () => setInputValue(container, 'design-json-config-input', raw));
      await act(async () => findButton(container, 'Import JSON').click());
      expect(toastSuccess).not.toHaveBeenCalled();
      expect(toastError).not.toHaveBeenCalled();
    }

    await act(async () => findButton(container, 'Export JSON').click());
    const exported = JSON.parse(
      container.querySelector<HTMLTextAreaElement>('#design-json-config-input')?.value ?? '{}'
    ) as VisualComposerStyles;
    expect(exported.anchorId).toBe(DEFAULT_VC_STYLES.anchorId);
    expect(exported.typography.fontSize).toBe(DEFAULT_VC_STYLES.typography.fontSize);
    expect(exported.margin).toEqual(DEFAULT_VC_STYLES.margin);
  });
});
